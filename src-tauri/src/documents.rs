//! Local document persistence. All SQL is fixed and inputs are parameterized.
use rusqlite::{params, Connection, OptionalExtension, Row, TransactionBehavior};
use serde::{Deserialize, Serialize};
use std::{path::{Path, PathBuf}, time::Duration};

type Result<T> = std::result::Result<T, String>;
const DB_ERROR: &str = "Local storage could not complete this operation. Your edits have not been discarded.";
const MAX_BODY_BYTES: usize = 4 * 1024 * 1024;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DocumentSummary {
    id: i64,
    title: String,
    updated_at: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Document {
    id: i64,
    title: String,
    body: String,
    revision: i64,
    updated_at: String,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SaveDocument {
    id: Option<i64>,
    expected_revision: Option<i64>,
    title: String,
    body: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DraftState {
    generation: i64,
    draft: Option<SaveDocument>,
}

#[derive(Clone)]
pub struct Store {
    path: PathBuf,
}

fn db_error(_: rusqlite::Error) -> String { DB_ERROR.into() }

fn connect(path: &Path) -> Result<Connection> {
    let connection = Connection::open(path).map_err(db_error)?;
    connection.busy_timeout(Duration::from_secs(3)).map_err(db_error)?;
    // Retain SQLite's durable rollback-journal semantics for explicit saves.
    connection.execute_batch("PRAGMA synchronous = FULL;").map_err(db_error)?;
    Ok(connection)
}

fn initialize(connection: &mut Connection) -> Result<()> {
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate).map_err(db_error)?;
    let version: i64 = tx.query_row("PRAGMA user_version", [], |r| r.get(0)).map_err(db_error)?;
    match version {
        0 => {
            tx.execute_batch(include_str!("documents_schema.sql")).map_err(db_error)?;
            tx.execute_batch(include_str!("draft_schema.sql")).map_err(db_error)?;
        }
        1 => tx.execute_batch(include_str!("draft_schema.sql")).map_err(db_error)?,
        2 => {},
        _ => return Err("This database belongs to a newer Atlas version. No data was changed.".into()),
    }
    tx.commit().map_err(db_error)
}

fn read_row(row: &Row<'_>) -> rusqlite::Result<Document> {
    Ok(Document { id: row.get(0)?, title: row.get(1)?, body: row.get(2)?,
        revision: row.get(3)?, updated_at: row.get(4)? })
}

fn read_document(connection: &Connection, id: i64) -> Result<Document> {
    if id <= 0 { return Err("Invalid document identifier.".into()); }
    connection.query_row(
        "SELECT id, title, body, revision, updated_at FROM documents WHERE id = ?1",
        [id], read_row,
    ).optional().map_err(db_error)?.ok_or_else(|| "Document no longer exists.".into())
}

fn list_documents(connection: &Connection) -> Result<Vec<DocumentSummary>> {
    let mut statement = connection.prepare(
        "SELECT id, title, updated_at FROM documents ORDER BY updated_at DESC, id DESC"
    ).map_err(db_error)?;
    let rows = statement.query_map([], |r| Ok(DocumentSummary {
        id: r.get(0)?, title: r.get(1)?, updated_at: r.get(2)?,
    })).map_err(db_error)?;
    rows.collect::<rusqlite::Result<Vec<_>>>().map_err(db_error)
}

fn read_draft(connection: &Connection) -> Result<DraftState> {
    connection.query_row(
        "SELECT generation, document_id, expected_revision, title, body FROM draft_recovery WHERE slot = 1",
        [], |row| {
            let title: Option<String> = row.get(3)?;
            let body: Option<String> = row.get(4)?;
            let draft = match (title, body) {
                (Some(title), Some(body)) => Some(SaveDocument {
                    id: row.get(1)?, expected_revision: row.get(2)?, title, body,
                }),
                _ => None,
            };
            Ok(DraftState { generation: row.get(0)?, draft })
        },
    ).map_err(db_error)
}

fn replace_draft(connection: &Connection, generation: i64, draft: Option<&SaveDocument>) -> Result<i64> {
    if generation < 0 || generation == i64::MAX { return Err("Invalid recovery generation.".into()); }
    if let Some(draft) = draft {
        if draft.title.chars().count() > 200 || draft.body.len() > MAX_BODY_BYTES {
            return Err("Draft exceeds the local editor safety limit.".into());
        }
        match (draft.id, draft.expected_revision) {
            (None, None) => {},
            (Some(id), Some(revision)) if id > 0 && revision > 0 => {},
            _ => return Err("Invalid draft revision.".into()),
        }
    }
    let changed = connection.execute(
        "UPDATE draft_recovery SET generation = generation + 1,
         document_id = ?1, expected_revision = ?2, title = ?3, body = ?4
         WHERE slot = 1 AND generation = ?5",
        params![draft.and_then(|d| d.id), draft.and_then(|d| d.expected_revision),
            draft.map(|d| d.title.as_str()), draft.map(|d| d.body.as_str()), generation],
    ).map_err(db_error)?;
    if changed != 1 {
        return Err("Recovery conflict: another Atlas session changed the draft. Copy your edits before restarting.".into());
    }
    Ok(generation + 1)
}

fn save_document(connection: &mut Connection, request: SaveDocument, generation: Option<i64>) -> Result<Document> {
    let title = request.title.trim();
    if title.is_empty() || title.chars().count() > 200 {
        return Err("Enter a title of 1–200 characters.".into());
    }
    if request.body.len() > MAX_BODY_BYTES {
        return Err("This document exceeds the 4 MiB local editor safety limit.".into());
    }
    // The revision check and write occur in the same transaction. A stale editor
    // can never overwrite a document saved by another window or process.
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate).map_err(db_error)?;
    let id = match (request.id, request.expected_revision) {
        (None, None) => {
            tx.execute(
                "INSERT INTO documents (title, body) VALUES (?1, ?2)",
                params![title, request.body],
            ).map_err(db_error)?;
            tx.last_insert_rowid()
        }
        (Some(id), Some(revision)) if id > 0 && revision > 0 => {
            let changed = tx.execute(
                "UPDATE documents SET title = ?1, body = ?2, revision = revision + 1,
                 updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
                 WHERE id = ?3 AND revision = ?4",
                params![title, request.body, id, revision],
            ).map_err(db_error)?;
            if changed != 1 {
                return Err("Save conflict: the document changed elsewhere. Your draft is intact. Copy your edits before reopening.".into());
            }
            id
        }
        _ => return Err("Invalid document revision.".into()),
    };
    let document = read_document(&tx, id)?;
    // Clearing the recovery slot is part of the document transaction. If the
    // generation changed, the document write also rolls back.
    if let Some(generation) = generation {
        replace_draft(&tx, generation, None)?;
    }
    tx.commit().map_err(db_error)?;
    Ok(document)
}

impl Store {
    /// Initializes a private application database; clients cannot choose a path.
    pub fn open(path: PathBuf) -> Result<Self> {
        let mut connection = connect(&path)?;
        initialize(&mut connection)?;
        Ok(Self { path })
    }

    pub fn list(&self) -> Result<Vec<DocumentSummary>> {
        list_documents(&connect(&self.path)?)
    }

    pub fn get(&self, id: i64) -> Result<Document> {
        read_document(&connect(&self.path)?, id)
    }

    pub fn save(&self, request: SaveDocument, generation: Option<i64>) -> Result<Document> {
        save_document(&mut connect(&self.path)?, request, generation)
    }

    pub fn draft(&self) -> Result<DraftState> {
        read_draft(&connect(&self.path)?)
    }

    pub fn recover(&self, generation: i64, draft: Option<SaveDocument>) -> Result<i64> {
        replace_draft(&connect(&self.path)?, generation, draft.as_ref())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn memory() -> Connection {
        let mut db = Connection::open_in_memory().unwrap();
        initialize(&mut db).unwrap();
        db
    }
    fn draft(title: &str, body: &str) -> SaveDocument {
        SaveDocument { id: None, expected_revision: None, title: title.into(), body: body.into() }
    }

    #[test]
    fn creates_and_lists_markdown_without_alteration() {
        let mut db = memory();
        let body = "# Test\n\nUnicode: 🌍\n<script>text</script>\n";
        let saved = save_document(&mut db, draft("  Hello  ", body), None).unwrap();
        assert_eq!(saved.title, "Hello");
        assert_eq!(saved.revision, 1);
        assert_eq!(read_document(&db, saved.id).unwrap().body, body);
        assert_eq!(list_documents(&db).unwrap().len(), 1);
    }

    #[test]
    fn stale_revision_is_rejected_without_overwrite() {
        let mut db = memory();
        let first = save_document(&mut db, draft("One", "original"), None).unwrap();
        let edit = |body: &str| SaveDocument {
            id: Some(first.id), expected_revision: Some(first.revision),
            title: "One".into(), body: body.into(),
        };
        assert_eq!(save_document(&mut db, edit("new"), None).unwrap().revision, 2);
        assert!(save_document(&mut db, edit("stale"), None).is_err());
        assert_eq!(read_document(&db, first.id).unwrap().body, "new");
    }

    #[test]
    fn invalid_inputs_do_not_create_documents() {
        let mut db = memory();
        assert!(save_document(&mut db, draft(" ", "x"), None).is_err());
        assert!(save_document(&mut db, draft("X", &"x".repeat(MAX_BODY_BYTES + 1)), None).is_err());
        assert!(save_document(&mut db, SaveDocument {
            id: Some(2), expected_revision: None, title: "X".into(), body: "x".into(),
        }, None).is_err());
        assert!(list_documents(&db).unwrap().is_empty());
    }

    #[test]
    fn sql_metacharacters_are_plain_text() {
        let mut db = memory();
        let title = "'); DROP TABLE documents; --";
        let saved = save_document(&mut db, draft(title, title), None).unwrap();
        assert_eq!(read_document(&db, saved.id).unwrap().title, title);
        assert_eq!(list_documents(&db).unwrap().len(), 1);
    }

    #[test]
    fn persists_through_reopen() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("atlas.sqlite3");
        let store = Store::open(path.clone()).unwrap();
        let saved = store.save(draft("Persistent", "# Markdown"), None).unwrap();
        drop(store);
        let reopened = Store::open(path).unwrap();
        assert_eq!(reopened.get(saved.id).unwrap().body, "# Markdown");
        assert_eq!(reopened.list().unwrap().len(), 1);
    }

    #[test]
    fn refuses_unknown_schema_version() {
        let mut db = memory();
        db.execute_batch("PRAGMA user_version = 99;").unwrap();
        assert!(initialize(&mut db).is_err());
    }
    #[test]
    fn migrates_existing_database_without_changing_saved_pages() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("atlas.sqlite3");
        let db = connect(&path).unwrap();
        db.execute_batch(include_str!("documents_schema.sql")).unwrap();
        db.execute("INSERT INTO documents (title, body) VALUES (?1, ?2)", ["Existing", "# Original"]).unwrap();
        drop(db);
        let store = Store::open(path).unwrap();
        assert_eq!(store.get(1).unwrap().body, "# Original");
        assert_eq!(store.draft().unwrap().generation, 0);
        assert!(store.draft().unwrap().draft.is_none());
    }

    #[test]
    fn unsaved_draft_survives_database_reopen() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("atlas.sqlite3");
        let store = Store::open(path.clone()).unwrap();
        assert_eq!(store.recover(0, Some(draft("", "# Unsaved"))).unwrap(), 1);
        drop(store);
        let recovered = Store::open(path).unwrap().draft().unwrap();
        assert_eq!(recovered.generation, 1);
        assert_eq!(recovered.draft.unwrap().body, "# Unsaved");
    }

    #[test]
    fn explicit_save_clears_recovery_atomically() {
        let mut db = memory();
        let page = draft("Page", "body");
        assert_eq!(replace_draft(&db, 0, Some(&page)).unwrap(), 1);
        assert!(save_document(&mut db, page.clone(), Some(0)).is_err());
        assert!(list_documents(&db).unwrap().is_empty());
        assert!(read_draft(&db).unwrap().draft.is_some());
        let saved = save_document(&mut db, page, Some(1)).unwrap();
        assert_eq!(saved.body, "body");
        let recovered = read_draft(&db).unwrap();
        assert_eq!(recovered.generation, 2);
        assert!(recovered.draft.is_none());
    }

    #[test]
    fn stale_recovery_writer_cannot_overwrite_or_clear_newer_draft() {
        let db = memory();
        replace_draft(&db, 0, Some(&draft("A", "newer"))).unwrap();
        assert!(replace_draft(&db, 0, Some(&draft("A", "older"))).is_err());
        assert!(replace_draft(&db, 0, None).is_err());
        assert_eq!(read_draft(&db).unwrap().draft.unwrap().body, "newer");
        replace_draft(&db, 1, None).unwrap();
        assert!(read_draft(&db).unwrap().draft.is_none());
    }

    #[test]
    fn stale_document_save_preserves_recovery_draft() {
        let mut db = memory();
        let original = save_document(&mut db, draft("Page", "old"), None).unwrap();
        let recovered = SaveDocument {
            id: Some(original.id), expected_revision: Some(original.revision),
            title: "Page".into(), body: "unsaved".into(),
        };
        replace_draft(&db, 0, Some(&recovered)).unwrap();
        let fresh = SaveDocument { body: "updated".into(), ..recovered.clone() };
        save_document(&mut db, fresh, None).unwrap();
        assert!(save_document(&mut db, recovered, Some(1)).is_err());
        assert_eq!(read_document(&db, original.id).unwrap().body, "updated");
        assert_eq!(read_draft(&db).unwrap().draft.unwrap().body, "unsaved");
    }

}
