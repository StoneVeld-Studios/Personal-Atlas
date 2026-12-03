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

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SaveDocument {
    id: Option<i64>,
    expected_revision: Option<i64>,
    title: String,
    body: String,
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
        0 => tx.execute_batch(include_str!("documents_schema.sql")).map_err(db_error)?,
        1 => {},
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

fn save_document(connection: &mut Connection, request: SaveDocument) -> Result<Document> {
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

    pub fn save(&self, request: SaveDocument) -> Result<Document> {
        save_document(&mut connect(&self.path)?, request)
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
        let saved = save_document(&mut db, draft("  Hello  ", body)).unwrap();
        assert_eq!(saved.title, "Hello");
        assert_eq!(saved.revision, 1);
        assert_eq!(read_document(&db, saved.id).unwrap().body, body);
        assert_eq!(list_documents(&db).unwrap().len(), 1);
    }

    #[test]
    fn stale_revision_is_rejected_without_overwrite() {
        let mut db = memory();
        let first = save_document(&mut db, draft("One", "original")).unwrap();
        let edit = |body: &str| SaveDocument {
            id: Some(first.id), expected_revision: Some(first.revision),
            title: "One".into(), body: body.into(),
        };
        assert_eq!(save_document(&mut db, edit("new")).unwrap().revision, 2);
        assert!(save_document(&mut db, edit("stale")).is_err());
        assert_eq!(read_document(&db, first.id).unwrap().body, "new");
    }

    #[test]
    fn invalid_inputs_do_not_create_documents() {
        let mut db = memory();
        assert!(save_document(&mut db, draft(" ", "x")).is_err());
        assert!(save_document(&mut db, draft("X", &"x".repeat(MAX_BODY_BYTES + 1))).is_err());
        assert!(save_document(&mut db, SaveDocument {
            id: Some(2), expected_revision: None, title: "X".into(), body: "x".into(),
        }).is_err());
        assert!(list_documents(&db).unwrap().is_empty());
    }

    #[test]
    fn sql_metacharacters_are_plain_text() {
        let mut db = memory();
        let title = "'); DROP TABLE documents; --";
        let saved = save_document(&mut db, draft(title, title)).unwrap();
        assert_eq!(read_document(&db, saved.id).unwrap().title, title);
        assert_eq!(list_documents(&db).unwrap().len(), 1);
    }

    #[test]
    fn persists_through_reopen() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("atlas.sqlite3");
        let store = Store::open(path.clone()).unwrap();
        let saved = store.save(draft("Persistent", "# Markdown")).unwrap();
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
}
