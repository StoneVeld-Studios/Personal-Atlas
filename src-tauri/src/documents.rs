//! Local document persistence. All SQL is fixed and inputs are parameterized.
use rusqlite::{params, Connection, OptionalExtension, Row, TransactionBehavior};
use serde::{Deserialize, Serialize};
use std::{path::{Path, PathBuf}, time::Duration};
use crate::protection;

type Result<T> = std::result::Result<T, String>;
const DB_ERROR: &str = "Local storage could not complete this operation. Your edits have not been discarded.";
pub(crate) const SCHEMA_VERSION: i64 = 5;
const MAX_BODY_BYTES: usize = 4 * 1024 * 1024;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DocumentSummary {
    id: i64,
    notebook_id: Option<i64>,
    title: String,
    updated_at: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Document {
    id: i64,
    notebook_id: Option<i64>,
    title: String,
    body: String,
    revision: i64,
    updated_at: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RevisionSummary {
    revision: i64,
    title: String,
    updated_at: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Notebook {
    id: i64,
    name: String,
    page_count: i64,
    region_id: Option<i64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Region {
    id: i64,
    name: String,
    notebook_count: i64,
}

#[derive(Debug, Clone, Deserialize, Serialize, PartialEq, Eq)]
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
    connection.execute_batch("PRAGMA synchronous = FULL; PRAGMA foreign_keys = ON;").map_err(db_error)?;
    Ok(connection)
}

fn initialize(connection: &mut Connection) -> Result<()> {
    connection.execute_batch("PRAGMA foreign_keys = ON;").map_err(db_error)?;
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate).map_err(db_error)?;
    let version: i64 = tx.query_row("PRAGMA user_version", [], |r| r.get(0)).map_err(db_error)?;
    match version {
        0 => {
            tx.execute_batch(include_str!("documents_schema.sql")).map_err(db_error)?;
            tx.execute_batch(include_str!("draft_schema.sql")).map_err(db_error)?;
            tx.execute_batch(include_str!("history_schema.sql")).map_err(db_error)?;
            tx.execute_batch(include_str!("notebooks_schema.sql")).map_err(db_error)?;
        }
        1 => {
            tx.execute_batch(include_str!("draft_schema.sql")).map_err(db_error)?;
            tx.execute_batch(include_str!("history_schema.sql")).map_err(db_error)?;
            tx.execute_batch(include_str!("notebooks_schema.sql")).map_err(db_error)?;
        }
        2 => {
            tx.execute_batch(include_str!("history_schema.sql")).map_err(db_error)?;
            tx.execute_batch(include_str!("notebooks_schema.sql")).map_err(db_error)?;
        }
        3 => tx.execute_batch(include_str!("notebooks_schema.sql")).map_err(db_error)?,
        4 | SCHEMA_VERSION => {},
        _ => return Err("This database belongs to a newer Atlas version. No data was changed.".into()),
    }
    if version < 5 {
        tx.execute_batch(include_str!("regions_schema.sql")).map_err(db_error)?;
    }
    tx.commit().map_err(db_error)
}

fn read_row(row: &Row<'_>) -> rusqlite::Result<Document> {
    Ok(Document { id: row.get(0)?, title: row.get(1)?, body: row.get(2)?,
        revision: row.get(3)?, updated_at: row.get(4)?, notebook_id: row.get(5)? })
}

fn read_document(connection: &Connection, id: i64) -> Result<Document> {
    if id <= 0 { return Err("Invalid document identifier.".into()); }
    connection.query_row(
        "SELECT d.id, d.title, d.body, d.revision, d.updated_at, m.notebook_id
         FROM documents d LEFT JOIN document_notebooks m ON m.document_id = d.id WHERE d.id = ?1",
        [id], read_row,
    ).optional().map_err(db_error)?.ok_or_else(|| "Document no longer exists.".into())
}

fn list_revisions(connection: &Connection, id: i64) -> Result<Vec<RevisionSummary>> {
    if id <= 0 { return Err("Invalid document identifier.".into()); }
    let mut statement = connection.prepare(
        "SELECT revision, title, updated_at FROM document_revisions WHERE document_id = ?1 ORDER BY revision DESC"
    ).map_err(db_error)?;
    let rows = statement.query_map([id], |r| Ok(RevisionSummary {
        revision: r.get(0)?, title: r.get(1)?, updated_at: r.get(2)?,
    })).map_err(db_error)?;
    rows.collect::<rusqlite::Result<Vec<_>>>().map_err(db_error)
}

fn read_revision(connection: &Connection, id: i64, revision: i64) -> Result<Document> {
    if id <= 0 || revision <= 0 { return Err("Invalid document revision.".into()); }
    connection.query_row(
        "SELECT r.document_id, r.title, r.body, r.revision, r.updated_at, m.notebook_id
         FROM document_revisions r LEFT JOIN document_notebooks m ON m.document_id = r.document_id
         WHERE r.document_id = ?1 AND r.revision = ?2",
        params![id, revision], read_row,
    ).optional().map_err(db_error)?.ok_or_else(|| "This revision is unavailable.".into())
}

fn list_documents(connection: &Connection) -> Result<Vec<DocumentSummary>> {
    let mut statement = connection.prepare(
        "SELECT d.id, d.title, d.updated_at, m.notebook_id
         FROM documents d LEFT JOIN document_notebooks m ON m.document_id = d.id
         ORDER BY d.updated_at DESC, d.id DESC"
    ).map_err(db_error)?;
    let rows = statement.query_map([], |r| Ok(DocumentSummary {
        id: r.get(0)?, title: r.get(1)?, updated_at: r.get(2)?, notebook_id: r.get(3)?,
    })).map_err(db_error)?;
    rows.collect::<rusqlite::Result<Vec<_>>>().map_err(db_error)
}

/// Literal, bounded search over saved pages only. No user-supplied SQL or schema changes.
fn search_documents(connection: &Connection, query: &str, notebook_id: Option<i64>, loose_only: bool) -> Result<Vec<DocumentSummary>> {
    let query = query.trim();
    if query.chars().count() > 200 || notebook_id.is_some_and(|id| id <= 0) {
        return Err("Invalid search filter.".into());
    }
    let mut statement = connection.prepare(
        "SELECT d.id, d.title, d.updated_at, m.notebook_id
         FROM documents d LEFT JOIN document_notebooks m ON m.document_id = d.id
         WHERE (?2 IS NULL OR m.notebook_id = ?2)
           AND (NOT ?3 OR m.notebook_id IS NULL)
           AND (instr(lower(d.title), lower(?1)) > 0 OR instr(lower(d.body), lower(?1)) > 0 OR ?1 = '')
         ORDER BY (instr(lower(d.title), lower(?1)) > 0) DESC, d.updated_at DESC, d.id DESC LIMIT 100"
    ).map_err(db_error)?;
    let rows = statement.query_map(params![query, notebook_id, loose_only], |r| Ok(DocumentSummary {
        id: r.get(0)?, title: r.get(1)?, updated_at: r.get(2)?, notebook_id: r.get(3)?,
    })).map_err(db_error)?;
    rows.collect::<rusqlite::Result<Vec<_>>>().map_err(db_error)
}

fn list_notebooks(connection: &Connection) -> Result<Vec<Notebook>> {
    let mut statement = connection.prepare(
        "SELECT n.id, n.name, COUNT(m.document_id), nr.region_id
         FROM notebooks n LEFT JOIN document_notebooks m ON m.notebook_id = n.id
         LEFT JOIN notebook_regions nr ON nr.notebook_id = n.id
         GROUP BY n.id, n.name, nr.region_id ORDER BY n.name COLLATE NOCASE, n.id"
    ).map_err(db_error)?;
    let rows = statement.query_map([], |r| Ok(Notebook {
        id: r.get(0)?, name: r.get(1)?, page_count: r.get(2)?, region_id: r.get(3)?,
    })).map_err(db_error)?;
    rows.collect::<rusqlite::Result<Vec<_>>>().map_err(db_error)
}

fn create_notebook(connection: &Connection, name: &str) -> Result<Notebook> {
    let name = name.trim();
    if name.is_empty() || name.chars().count() > 80 || name.chars().any(char::is_control) {
        return Err("Enter a notebook name of 1–80 characters without control characters.".into());
    }
    let inserted = connection.execute(
        "INSERT INTO notebooks(name) VALUES (?1) ON CONFLICT(name) DO NOTHING", [name]
    ).map_err(db_error)?;
    if inserted != 1 { return Err("A notebook with that name already exists.".into()); }
    Ok(Notebook { id: connection.last_insert_rowid(), name: name.to_owned(), page_count: 0, region_id: None })
}

fn list_regions(connection: &Connection) -> Result<Vec<Region>> {
    let mut statement = connection.prepare(
        "SELECT r.id, r.name, COUNT(nr.notebook_id) FROM regions r
         LEFT JOIN notebook_regions nr ON nr.region_id = r.id
         GROUP BY r.id, r.name ORDER BY r.name COLLATE NOCASE, r.id"
    ).map_err(db_error)?;
    let rows = statement.query_map([], |r| Ok(Region {
        id: r.get(0)?, name: r.get(1)?, notebook_count: r.get(2)?,
    })).map_err(db_error)?;
    rows.collect::<rusqlite::Result<Vec<_>>>().map_err(db_error)
}

fn create_region(connection: &Connection, name: &str) -> Result<Region> {
    let name = name.trim();
    if name.is_empty() || name.chars().count() > 80 || name.chars().any(char::is_control) {
        return Err("Enter a region name of 1–80 characters without control characters.".into());
    }
    let inserted = connection.execute(
        "INSERT INTO regions(name) VALUES (?1) ON CONFLICT(name) DO NOTHING", [name]
    ).map_err(db_error)?;
    if inserted != 1 { return Err("A region with that name already exists.".into()); }
    Ok(Region { id: connection.last_insert_rowid(), name: name.to_owned(), notebook_count: 0 })
}

/// Rename in place, preserving all memberships and document revisions.
fn rename_region(connection: &mut Connection, id: i64, expected: &str, name: &str) -> Result<Region> {
    let name = name.trim();
    if id <= 0 || name.is_empty() || name.chars().count() > 80 || name.chars().any(char::is_control) {
        return Err("Enter a valid region identifier and name of 1–80 characters.".into());
    }
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate).map_err(db_error)?;
    let current: String = tx.query_row("SELECT name FROM regions WHERE id = ?1", [id], |r| r.get(0))
        .optional().map_err(db_error)?.ok_or("Region no longer exists.")?;
    if current != expected { return Err("Region name changed. Refresh and try again.".into()); }
    let conflict: bool = tx.query_row("SELECT EXISTS(SELECT 1 FROM regions WHERE name = ?1 COLLATE NOCASE AND id != ?2)",
        params![name,id], |r| r.get(0)).map_err(db_error)?;
    if conflict { return Err("A region with that name already exists.".into()); }
    tx.execute("UPDATE regions SET name = ?1 WHERE id = ?2", params![name,id]).map_err(db_error)?;
    let notebook_count = tx.query_row("SELECT COUNT(*) FROM notebook_regions WHERE region_id = ?1", [id], |r| r.get(0)).map_err(db_error)?;
    tx.commit().map_err(db_error)?;
    Ok(Region {id, name: name.to_owned(), notebook_count})
}

/// Reassign only the notebook-region relationship; reject stale or unknown IDs.
fn move_notebook(connection: &mut Connection, id: i64, expected: Option<i64>, target: Option<i64>) -> Result<()> {
    if id <= 0 || expected.is_some_and(|n| n <= 0) || target.is_some_and(|n| n <= 0) {
        return Err("Invalid notebook or region identifier.".into());
    }
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate).map_err(db_error)?;
    let current: Option<i64> = tx.query_row(
        "SELECT nr.region_id FROM notebooks n LEFT JOIN notebook_regions nr ON nr.notebook_id = n.id WHERE n.id = ?1",
        [id], |r| r.get(0)
    ).optional().map_err(db_error)?.ok_or("Notebook no longer exists.")?;
    if current != expected { return Err("This notebook has moved elsewhere. Refresh and try again.".into()); }
    if let Some(region_id) = target {
        let exists: bool = tx.query_row("SELECT EXISTS(SELECT 1 FROM regions WHERE id = ?1)", [region_id], |r| r.get(0)).map_err(db_error)?;
        if !exists { return Err("That region no longer exists.".into()); }
        tx.execute("INSERT INTO notebook_regions(notebook_id, region_id) VALUES (?1, ?2)
                    ON CONFLICT(notebook_id) DO UPDATE SET region_id = excluded.region_id",
            params![id, region_id]).map_err(db_error)?;
    } else {
        tx.execute("DELETE FROM notebook_regions WHERE notebook_id = ?1", [id]).map_err(db_error)?;
    }
    tx.commit().map_err(db_error)
}

/// Membership is independent of revision history. Compare the previously
/// observed notebook in the same transaction to reject stale moves.
fn move_document(connection: &mut Connection, id: i64, expected: Option<i64>, target: Option<i64>) -> Result<()> {
    if id <= 0 || expected.is_some_and(|n| n <= 0) || target.is_some_and(|n| n <= 0) {
        return Err("Invalid page or notebook identifier.".into());
    }
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate).map_err(db_error)?;
    let current = read_document(&tx, id)?;
    if current.notebook_id != expected {
        return Err("This page has moved elsewhere. Refresh and try again.".into());
    }
    if let Some(notebook_id) = target {
        let exists: bool = tx.query_row("SELECT EXISTS(SELECT 1 FROM notebooks WHERE id = ?1)",
            [notebook_id], |r| r.get(0)).map_err(db_error)?;
        if !exists { return Err("That notebook no longer exists.".into()); }
        tx.execute("INSERT INTO document_notebooks(document_id, notebook_id) VALUES (?1, ?2)
                    ON CONFLICT(document_id) DO UPDATE SET notebook_id = excluded.notebook_id",
            params![id, notebook_id]).map_err(db_error)?;
    } else {
        // Unfiling removes only the relationship, never the document.
        tx.execute("DELETE FROM document_notebooks WHERE document_id = ?1", [id]).map_err(db_error)?;
    }
    tx.commit().map_err(db_error)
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
    // A generation alone is not proof that this save represents the protected
    // draft. Compare the full request under the same write transaction before
    // modifying any document or revision, then clear only that recovery slot.
    if let Some(expected) = generation {
        let recovery = read_draft(&tx)?;
        if recovery.generation != expected || recovery.draft.as_ref() != Some(&request) {
            return Err("Save does not match the protected draft. Your recovery copy is unchanged. Retry saving.".into());
        }
    }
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
    // The saved revision and recovery-slot update share the same transaction.
    tx.execute(
        "INSERT INTO document_revisions (document_id, revision, title, body, updated_at)
         SELECT id, revision, title, body, updated_at FROM documents WHERE id = ?1",
        [id],
    ).map_err(db_error)?;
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

    pub fn search(&self, query: &str, notebook_id: Option<i64>, loose_only: bool) -> Result<Vec<DocumentSummary>> {
        search_documents(&connect(&self.path)?, query, notebook_id, loose_only)
    }

    pub fn get(&self, id: i64) -> Result<Document> {
        read_document(&connect(&self.path)?, id)
    }

    pub fn save(&self, request: SaveDocument, generation: Option<i64>) -> Result<Document> {
        save_document(&mut connect(&self.path)?, request, generation)
    }

    pub fn history(&self, id: i64) -> Result<Vec<RevisionSummary>> {
        list_revisions(&connect(&self.path)?, id)
    }

    pub fn revision(&self, id: i64, revision: i64) -> Result<Document> {
        read_revision(&connect(&self.path)?, id, revision)
    }

    pub fn backup(&self) -> Result<String> {
        protection::backup(&connect(&self.path)?, &self.path)
    }

    pub fn export(&self, id: i64, revision: i64) -> Result<String> {
        let page = read_revision(&connect(&self.path)?, id, revision)?;
        protection::export(&self.path, id, revision, &page.body)
    }

    pub fn notebooks(&self) -> Result<Vec<Notebook>> {
        list_notebooks(&connect(&self.path)?)
    }

    pub fn create_notebook(&self, name: &str) -> Result<Notebook> {
        create_notebook(&connect(&self.path)?, name)
    }

    pub fn regions(&self) -> Result<Vec<Region>> {
        list_regions(&connect(&self.path)?)
    }

    pub fn rename_region(&self, id: i64, expected: &str, name: &str) -> Result<Region> {
        rename_region(&mut connect(&self.path)?, id, expected, name)
    }

    pub fn create_region(&self, name: &str) -> Result<Region> {
        create_region(&connect(&self.path)?, name)
    }

    pub fn move_notebook(&self, id: i64, expected: Option<i64>, target: Option<i64>) -> Result<()> {
        move_notebook(&mut connect(&self.path)?, id, expected, target)
    }

    pub fn move_document(&self, id: i64, expected: Option<i64>, target: Option<i64>) -> Result<()> {
        move_document(&mut connect(&self.path)?, id, expected, target)
    }

    pub fn confirm_recovery_generation(&self, expected: i64) -> Result<()> {
        if self.draft()?.generation != expected {
            return Err("Recovery changed before close. Try closing again.".into());
        }
        Ok(())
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
    fn search_matches_saved_titles_and_bodies_literally_and_filters_notebooks() {
        let mut db = memory();
        let first = save_document(&mut db, draft("Engine", "Part 123"), None).unwrap();
        let second = save_document(&mut db, draft("Journal", "engine %"), None).unwrap();
        let notebook = create_notebook(&db, "Workshop").unwrap();
        move_document(&mut db, first.id, None, Some(notebook.id)).unwrap();
        assert_eq!(search_documents(&db, "ENGINE", None, false).unwrap().iter().map(|p| p.id).collect::<Vec<_>>(), vec![first.id, second.id]);
        assert_eq!(search_documents(&db, "%", None, true).unwrap()[0].id, second.id);
        assert_eq!(search_documents(&db, "123", Some(notebook.id), false).unwrap()[0].id, first.id);
        assert!(search_documents(&db, "' OR 1=1 --", None, false).unwrap().is_empty());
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
    fn close_confirmation_requires_latest_durable_generation() {
        let directory = tempfile::tempdir().unwrap();
        let store = Store::open(directory.path().join("atlas.sqlite3")).unwrap();
        assert!(store.confirm_recovery_generation(0).is_ok());
        assert_eq!(store.recover(0, Some(draft("Page", "latest edit"))).unwrap(), 1);
        assert!(store.confirm_recovery_generation(0).is_err());
        assert!(store.confirm_recovery_generation(1).is_ok());
        assert_eq!(store.draft().unwrap().draft.unwrap().body, "latest edit");
    }

    #[test]
    fn explicit_save_clears_recovery_atomically() {
        let mut db = memory();
        let page = draft("Page", "body");
        assert_eq!(replace_draft(&db, 0, Some(&page)).unwrap(), 1);
        assert!(save_document(&mut db, page.clone(), Some(0)).is_err());
        assert!(list_documents(&db).unwrap().is_empty());
        assert!(list_revisions(&db, 1).unwrap().is_empty());
        assert!(read_draft(&db).unwrap().draft.is_some());
        let saved = save_document(&mut db, page, Some(1)).unwrap();
        assert_eq!(saved.body, "body");
        let recovered = read_draft(&db).unwrap();
        assert_eq!(recovered.generation, 2);
        assert!(recovered.draft.is_none());
    }

    #[test]
    fn save_rejects_mismatched_payload_even_with_current_generation() {
        let mut db = memory();
        let protected = draft("Page", "protected body");
        replace_draft(&db, 0, Some(&protected)).unwrap();
        let different_body = draft("Page", "different body");
        let different_title = draft("Other page", "protected body");
        assert!(save_document(&mut db, different_body, Some(1)).is_err());
        assert!(save_document(&mut db, different_title, Some(1)).is_err());
        assert!(list_documents(&db).unwrap().is_empty());
        assert!(list_revisions(&db, 1).unwrap().is_empty());
        let recovery = read_draft(&db).unwrap();
        assert_eq!(recovery.generation, 1);
        assert_eq!(recovery.draft.as_ref(), Some(&protected));
        assert!(save_document(&mut db, protected.clone(), Some(1)).is_ok());
        assert!(save_document(&mut db, protected, Some(2)).is_err());
        assert_eq!(list_documents(&db).unwrap().len(), 1);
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

    #[test]
    fn migration_preserves_current_revision_and_existing_draft() {
        let mut db = Connection::open_in_memory().unwrap();
        db.execute_batch(include_str!("documents_schema.sql")).unwrap();
        db.execute_batch(include_str!("draft_schema.sql")).unwrap();
        db.execute("INSERT INTO documents (id, title, body, revision) VALUES (7, 'Existing', 'Original', 4)", []).unwrap();
        let pending = SaveDocument { id: Some(7), expected_revision: Some(4), title: "Existing".into(), body: "Unsaved".into() };
        replace_draft(&db, 0, Some(&pending)).unwrap();
        initialize(&mut db).unwrap();
        initialize(&mut db).unwrap();
        assert_eq!(read_revision(&db, 7, 4).unwrap().body, "Original");
        assert!(read_revision(&db, 7, 1).is_err());
        assert_eq!(list_revisions(&db, 7).unwrap().len(), 1);
        assert_eq!(read_draft(&db).unwrap().generation, 1);
        assert_eq!(read_draft(&db).unwrap().draft.unwrap().body, "Unsaved");
    }

    #[test]
    fn history_preserves_old_versions_and_restores_by_new_save() {
        let mut db = memory();
        let first = save_document(&mut db, draft("First", "original"), None).unwrap();
        let edit = |revision, title: &str, body: &str| SaveDocument {
            id: Some(first.id), expected_revision: Some(revision), title: title.into(), body: body.into(),
        };
        let second = save_document(&mut db, edit(1, "Second", "updated"), None).unwrap();
        let old = read_revision(&db, first.id, 1).unwrap();
        assert_eq!(old.title, "First");
        assert!(save_document(&mut db, edit(1, "Stale", "rejected"), None).is_err());
        let third = save_document(&mut db, edit(second.revision, &old.title, &old.body), None).unwrap();
        assert_eq!(third.revision, 3);
        assert_eq!(third.body, "original");
        assert_eq!(read_revision(&db, first.id, 2).unwrap().body, "updated");
        let revisions = list_revisions(&db, first.id).unwrap();
        assert_eq!(revisions.iter().map(|r| r.revision).collect::<Vec<_>>(), vec![3, 2, 1]);
        assert!(read_revision(&db, first.id + 1, 1).is_err());
    }

    #[test]
    fn snapshot_can_restore_to_a_separate_database_with_history_and_draft() {
        let dir = tempfile::tempdir().unwrap();
        let store = Store::open(dir.path().join("atlas.sqlite3")).unwrap();
        let first = store.save(draft("Initial", "old"), None).unwrap();
        let second = store.save(SaveDocument {
            id: Some(first.id), expected_revision: Some(first.revision),
            title: "Latest".into(), body: "new".into(),
        }, None).unwrap();
        store.recover(0, Some(draft("Unsaved", "draft"))).unwrap();
        let backup = store.backup().unwrap();
        assert_ne!(backup, store.backup().unwrap());
        let restored_path = dir.path().join("restored.sqlite3");
        std::fs::copy(&backup, &restored_path).unwrap();
        let restored = Store::open(restored_path).unwrap();
        assert_eq!(restored.get(first.id).unwrap().body, second.body);
        assert_eq!(restored.revision(first.id, 1).unwrap().body, "old");
        assert_eq!(restored.draft().unwrap().draft.unwrap().body, "draft");
        assert_eq!(restored.history(first.id).unwrap().len(), 2);
        assert_eq!(store.get(first.id).unwrap().body, "new");
    }

    #[test]
    fn markdown_export_is_exact_and_never_overwrites() {
        let dir = tempfile::tempdir().unwrap();
        let store = Store::open(dir.path().join("atlas.sqlite3")).unwrap();
        let body = "# Unicode 🌍\n\n<script>literal</script>\r\n";
        let saved = store.save(draft("../../unsafe-title", body), None).unwrap();
        let a = store.export(saved.id, saved.revision).unwrap();
        let b = store.export(saved.id, saved.revision).unwrap();
        assert_ne!(a, b);
        assert_eq!(std::fs::read(&a).unwrap(), body.as_bytes());
        assert_eq!(std::fs::read(&b).unwrap(), body.as_bytes());
        assert!(store.export(saved.id, 99).is_err());
        assert!(Path::new(&a).starts_with(dir.path().join("exports")));
    }

    #[test]
    fn notebook_migration_preserves_existing_pages_history_and_draft() {
        let mut db = Connection::open_in_memory().unwrap();
        for schema in [include_str!("documents_schema.sql"), include_str!("draft_schema.sql"), include_str!("history_schema.sql")] {
            db.execute_batch(schema).unwrap();
        }
        db.execute("INSERT INTO documents(id,title,body,revision) VALUES (9,'Existing','latest',2)", []).unwrap();
        db.execute("INSERT INTO document_revisions(document_id,revision,title,body,updated_at) VALUES
            (9,1,'Existing','earlier','2026-01-01T00:00:00Z'),(9,2,'Existing','latest','2026-01-02T00:00:00Z')", []).unwrap();
        replace_draft(&db, 0, Some(&SaveDocument {
            id: Some(9), expected_revision: Some(2), title: "Existing".into(), body: "draft".into(),
        })).unwrap();
        initialize(&mut db).unwrap();
        initialize(&mut db).unwrap();
        assert_eq!(read_document(&db,9).unwrap().body, "latest");
        assert_eq!(read_document(&db,9).unwrap().notebook_id, None);
        assert_eq!(read_revision(&db,9,1).unwrap().body, "earlier");
        assert_eq!(read_draft(&db).unwrap().draft.unwrap().body, "draft");
        assert!(list_notebooks(&db).unwrap().is_empty());
        assert_eq!(db.query_row("PRAGMA user_version", [], |r| r.get::<_,i64>(0)).unwrap(), SCHEMA_VERSION);
    }

    #[test]
    fn notebook_names_and_moves_are_validated_and_history_is_preserved() {
        let mut db = memory();
        let first = save_document(&mut db, draft("First", "body"), None).unwrap();
        let notebook = create_notebook(&db, "  My stories  ").unwrap();
        assert_eq!(notebook.name, "My stories");
        assert!(create_notebook(&db, "my stories").is_err());
        assert!(create_notebook(&db, " ").is_err());
        assert!(create_notebook(&db, &"a".repeat(81)).is_err());
        assert!(create_notebook(&db, "bad\0name").is_err());
        assert!(move_document(&mut db, first.id, None, Some(9999)).is_err());
        move_document(&mut db, first.id, None, Some(notebook.id)).unwrap();
        assert_eq!(list_notebooks(&db).unwrap()[0].page_count, 1);
        assert_eq!(list_documents(&db).unwrap()[0].notebook_id, Some(notebook.id));
        assert!(move_document(&mut db, first.id, None, None).is_err());
        let saved = read_document(&db, first.id).unwrap();
        assert_eq!(saved.body, "body");
        assert_eq!(saved.revision, 1);
        let modified = save_document(&mut db, SaveDocument {
            id: Some(first.id), expected_revision: Some(1), title: "First".into(), body: "updated".into(),
        }, None).unwrap();
        assert_eq!(modified.notebook_id, Some(notebook.id));
        move_document(&mut db, first.id, Some(notebook.id), None).unwrap();
        assert_eq!(read_document(&db, first.id).unwrap().notebook_id, None);
        assert_eq!(read_document(&db, first.id).unwrap().revision, 2);
        assert_eq!(read_revision(&db, first.id, 1).unwrap().body, "body");
        assert_eq!(list_notebooks(&db).unwrap()[0].page_count, 0);
        assert_eq!(list_documents(&db).unwrap().len(), 1);
        assert!(db.execute("INSERT INTO document_notebooks(document_id,notebook_id) VALUES (999,999)", []).is_err());
    }

    #[test]
    fn region_migration_from_v4_preserves_notebook_pages_revisions_and_draft() {
        let mut db = Connection::open_in_memory().unwrap();
        for schema in [include_str!("documents_schema.sql"), include_str!("draft_schema.sql"),
            include_str!("history_schema.sql"), include_str!("notebooks_schema.sql")] {
            db.execute_batch(schema).unwrap();
        }
        db.execute("INSERT INTO documents(id,title,body,revision) VALUES (9,'Existing','latest',2)", []).unwrap();
        db.execute("INSERT INTO document_revisions(document_id,revision,title,body,updated_at) VALUES
            (9,1,'Existing','earlier','2026-01-01T00:00:00Z'),(9,2,'Existing','latest','2026-01-02T00:00:00Z')", []).unwrap();
        db.execute("INSERT INTO notebooks(id,name) VALUES (5,'Existing notebook')", []).unwrap();
        db.execute("INSERT INTO document_notebooks(document_id,notebook_id) VALUES (9,5)", []).unwrap();
        replace_draft(&db, 0, Some(&SaveDocument {
            id: Some(9), expected_revision: Some(2), title: "Existing".into(), body: "draft".into(),
        })).unwrap();
        initialize(&mut db).unwrap();
        initialize(&mut db).unwrap();
        assert_eq!(list_notebooks(&db).unwrap()[0].region_id, None);
        assert!(list_regions(&db).unwrap().is_empty());
        assert_eq!(read_document(&db, 9).unwrap().notebook_id, Some(5));
        assert_eq!(read_document(&db, 9).unwrap().body, "latest");
        assert_eq!(read_revision(&db, 9, 1).unwrap().body, "earlier");
        assert_eq!(read_draft(&db).unwrap().draft.unwrap().body, "draft");
        assert_eq!(db.query_row("PRAGMA user_version", [], |r| r.get::<_,i64>(0)).unwrap(), SCHEMA_VERSION);
    }

    #[test]
    fn region_rename_preserves_membership_and_rejects_stale_or_duplicate_names() {
        let mut db = memory();
        let page = save_document(&mut db, draft("Page", "body"), None).unwrap();
        let notebook = create_notebook(&db, "Notebook").unwrap();
        move_document(&mut db, page.id, None, Some(notebook.id)).unwrap();
        let home = create_region(&db, "Home").unwrap();
        create_region(&db, "Work").unwrap();
        move_notebook(&mut db, notebook.id, None, Some(home.id)).unwrap();
        assert!(rename_region(&mut db, home.id, "Old", "New").is_err());
        assert!(rename_region(&mut db, home.id, "Home", "work").is_err());
        assert!(rename_region(&mut db, home.id, "Home", " ").is_err());
        let renamed = rename_region(&mut db, home.id, "Home", " Research ").unwrap();
        assert_eq!(renamed.id, home.id);
        assert_eq!(renamed.name, "Research");
        assert_eq!(renamed.notebook_count, 1);
        assert_eq!(list_notebooks(&db).unwrap()[0].region_id, Some(home.id));
        assert_eq!(read_revision(&db, page.id, 1).unwrap().body, "body");
        assert_eq!(read_document(&db, page.id).unwrap().notebook_id, Some(notebook.id));
    }

    #[test]
    fn region_moves_are_explicit_validated_and_non_destructive() {
        let mut db = memory();
        let page = save_document(&mut db, draft("Page", "body"), None).unwrap();
        let notebook = create_notebook(&db, "Notebook").unwrap();
        move_document(&mut db, page.id, None, Some(notebook.id)).unwrap();
        let home = create_region(&db, " Home ").unwrap();
        let work = create_region(&db, "Work").unwrap();
        assert_eq!(home.name, "Home");
        assert!(create_region(&db, "home").is_err());
        assert!(create_region(&db, " ").is_err());
        assert!(create_region(&db, &"a".repeat(81)).is_err());
        assert!(move_notebook(&mut db, notebook.id, None, Some(99999)).is_err());
        assert!(move_notebook(&mut db, 99999, None, Some(home.id)).is_err());
        move_notebook(&mut db, notebook.id, None, Some(home.id)).unwrap();
        assert!(move_notebook(&mut db, notebook.id, None, Some(work.id)).is_err());
        assert_eq!(list_regions(&db).unwrap()[0].notebook_count, 1);
        move_notebook(&mut db, notebook.id, Some(home.id), Some(work.id)).unwrap();
        assert_eq!(list_notebooks(&db).unwrap()[0].region_id, Some(work.id));
        assert_eq!(list_notebooks(&db).unwrap()[0].page_count, 1);
        move_notebook(&mut db, notebook.id, Some(work.id), None).unwrap();
        assert_eq!(list_notebooks(&db).unwrap()[0].region_id, None);
        assert_eq!(read_document(&db, page.id).unwrap().notebook_id, Some(notebook.id));
        assert_eq!(read_revision(&db, page.id, 1).unwrap().body, "body");
        assert_eq!(read_document(&db, page.id).unwrap().revision, 1);
        assert_eq!(list_documents(&db).unwrap().len(), 1);
        assert!(db.execute("INSERT INTO notebook_regions VALUES (9999,9999)", []).is_err());
    }

    #[test]
    fn notebook_assignment_survives_backup_and_reopen() {
        let directory = tempfile::tempdir().unwrap();
        let store = Store::open(directory.path().join("atlas.sqlite3")).unwrap();
        let page = store.save(draft("Page", "text"), None).unwrap();
        let notebook = store.create_notebook("School").unwrap();
        store.move_document(page.id, None, Some(notebook.id)).unwrap();
        let region = store.create_region("Learning").unwrap();
        store.move_notebook(notebook.id, None, Some(region.id)).unwrap();
        let backup = store.backup().unwrap();
        let restored_path = directory.path().join("restored.sqlite3");
        std::fs::copy(backup, &restored_path).unwrap();
        let restored = Store::open(restored_path).unwrap();
        assert_eq!(restored.get(page.id).unwrap().notebook_id, Some(notebook.id));
        assert_eq!(restored.notebooks().unwrap()[0].name, "School");
        assert_eq!(restored.notebooks().unwrap()[0].page_count, 1);
        assert_eq!(restored.notebooks().unwrap()[0].region_id, Some(region.id));
        assert_eq!(restored.regions().unwrap()[0].notebook_count, 1);
        assert_eq!(restored.get(page.id).unwrap().body, "text");
    }

}
