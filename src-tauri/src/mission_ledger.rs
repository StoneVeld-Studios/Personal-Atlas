//! Read-only projection of the host's private diagnostic journal.
use rusqlite::{Connection, OpenFlags, OptionalExtension};
use serde::Serialize;
use std::{fs, io::ErrorKind, path::Path, time::Duration};

const LIMIT: usize = 50;
const UNAVAILABLE: &str = "Mission ledger is unavailable. No changes were made.";

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Entry {
    outcome: String,
    reason: String,
    policy_version: i64,
    platform: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot {
    available: bool,
    entries: Vec<Entry>,
    has_more: bool,
}

fn unavailable<T>(_: T) -> String { UNAVAILABLE.into() }

// Never forward arbitrary text from a damaged or incompatible database.
fn valid(entry: &Entry) -> bool {
    entry.policy_version == 1 && match (entry.outcome.as_str(), entry.reason.as_str(), entry.platform.as_deref()) {
        ("pending", "reserved", None) | ("cancelled", "cancelled", None) => true,
        ("complete", "inspection_complete", Some("linux" | "windows")) => true,
        ("failed", "inspection_failed" | "host_failure" | "worker_timeout" | "worker_failed" | "interrupted", None) => true,
        ("denied", "invalid_request" | "invalid_grant" | "unsupported_operation" | "no_grant" |
            "scope_mismatch" | "stale_grant" | "revoked" | "selection_changed" | "ledger_inside_workspace", None) => true,
        _ => false,
    }
}

/// The path is selected by native application state, never by IPC arguments.
/// Missing data does not create a directory, database or receipt.
pub fn read(app_data: &Path) -> Result<Snapshot, String> {
    let empty = || Snapshot { available: false, entries: Vec::new(), has_more: false };
    let directory = app_data.join("mission-host");
    let path = directory.join("health-host.sqlite3");
    for (item, is_directory) in [(&directory, true), (&path, false)] {
        match fs::symlink_metadata(item) {
            Ok(meta) if safe_type(&meta, is_directory) => {},
            Err(error) if error.kind() == ErrorKind::NotFound => return Ok(empty()),
            _ => return Err(UNAVAILABLE.into()),
        }
    }

    // The host uses rollback journaling. Do not open a WAL/SHM database as
    // a viewer, since SQLite may have to create or modify its sidecars.
    for name in ["health-host.sqlite3-wal", "health-host.sqlite3-shm"] {
        match fs::symlink_metadata(directory.join(name)) {
            Err(error) if error.kind() == ErrorKind::NotFound => {},
            _ => return Err(UNAVAILABLE.into()),
        }
    }
    let connection = Connection::open_with_flags(path,
        OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NOFOLLOW
        | OpenFlags::SQLITE_OPEN_NO_MUTEX).map_err(unavailable)?;
    connection.busy_timeout(Duration::from_millis(500)).map_err(unavailable)?;
    connection.execute_batch("PRAGMA trusted_schema=OFF; PRAGMA query_only=ON;").map_err(unavailable)?;
    let journal: String = connection.query_row("PRAGMA journal_mode", [], |r| r.get(0)).map_err(unavailable)?;
    if journal != "delete" { return Err(UNAVAILABLE.into()); }
    let kind: Option<String> = connection.query_row(
        "SELECT type FROM pragma_table_list WHERE schema='main' AND name='health_receipts'",
        [], |r| r.get(0)).optional().map_err(unavailable)?;
    if kind.as_deref() != Some("table") { return Err(UNAVAILABLE.into()); }

    // Reservation order, not completion time; the host stores no timestamps.
    // The extra row indicates truncation without a separate unbounded COUNT.
    // CASE limits strings before crossing the SQLite/Rust boundary.
    let mut statement = connection.prepare(
        "SELECT CASE WHEN length(CAST(outcome AS BLOB))<=10 THEN outcome END,
                CASE WHEN length(CAST(reason AS BLOB))<=32 THEN reason END,
                policy_version, CASE WHEN length(CAST(platform AS BLOB))<=7 THEN platform ELSE NULL END,
                platform IS NULL
         FROM main.health_receipts ORDER BY rowid DESC LIMIT ?1"
    ).map_err(unavailable)?;
    let rows = statement.query_map([(LIMIT + 1) as i64], |row| {
        let entry = Entry {
            outcome: row.get(0)?, reason: row.get(1)?,
            policy_version: row.get(2)?, platform: row.get(3)?,
        };
        let null_platform: bool = row.get(4)?;
        Ok((entry, null_platform))
    }).map_err(unavailable)?;
    let mut entries = Vec::with_capacity(LIMIT + 1);
    for row in rows {
        let (entry, null_platform) = row.map_err(unavailable)?;
        if entry.platform.is_none() != null_platform || !valid(&entry) {
            return Err(UNAVAILABLE.into());
        }
        entries.push(entry);
    }
    let has_more = entries.len() > LIMIT;
    entries.truncate(LIMIT);
    Ok(Snapshot { available: true, entries, has_more })
}

fn safe_type(metadata: &fs::Metadata, directory: bool) -> bool {
    // Windows junctions and other reparse points are not trusted locations.
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        if metadata.file_attributes() & 0x400 != 0 { return false; }
    }
    if directory { metadata.is_dir() } else { metadata.is_file() }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fixture() -> (tempfile::TempDir, Connection) {
        let root = tempfile::tempdir().unwrap();
        let directory = root.path().join("mission-host");
        fs::create_dir(&directory).unwrap();
        let db = Connection::open(directory.join("health-host.sqlite3")).unwrap();
        db.execute_batch("CREATE TABLE health_receipts (
            request_id TEXT PRIMARY KEY, scope_id TEXT, generation INTEGER,
            policy_version INTEGER, outcome TEXT, reason TEXT, platform TEXT
        );").unwrap();
        (root, db)
    }

    #[test]
    fn absent_ledger_is_not_created() {
        let root = tempfile::tempdir().unwrap();
        assert!(!read(root.path()).unwrap().available);
        assert!(!root.path().join("mission-host").exists());
    }

    #[test]
    fn newest_reservations_are_bounded_and_projected_without_identifiers() {
        let (root, db) = fixture();
        for id in 1..=51 {
            db.execute("INSERT INTO health_receipts VALUES (?1,'private-scope',7,1,'pending','reserved',NULL)", [id.to_string()]).unwrap();
        }
        db.execute("UPDATE health_receipts SET outcome='complete',reason='inspection_complete',platform='linux' WHERE rowid=51", []).unwrap();
        let path = root.path().join("mission-host/health-host.sqlite3");
        let before = fs::read(&path).unwrap();
        let snapshot = read(root.path()).unwrap();
        assert!(snapshot.available && snapshot.has_more);
        assert_eq!(snapshot.entries.len(), LIMIT);
        assert_eq!(snapshot.entries[0].outcome, "complete");
        assert_eq!(snapshot.entries[1].outcome, "pending");
        assert_eq!(fs::read(path).unwrap(), before);
        assert!(!root.path().join("mission-host/health-host.sqlite3-journal").exists());
    }

    #[test]
    fn empty_is_distinct_from_missing_and_invalid_codes_fail_closed() {
        let (root, db) = fixture();
        let snapshot = read(root.path()).unwrap();
        assert!(snapshot.available && snapshot.entries.is_empty());
        db.execute_batch("INSERT INTO health_receipts VALUES ('id','scope',1,1,'failed','private path',NULL)").unwrap();
        assert_eq!(read(root.path()).unwrap_err(), UNAVAILABLE);
        db.execute_batch("UPDATE health_receipts SET reason='interrupted',platform='too-long-platform'").unwrap();
        assert!(read(root.path()).is_err());
        db.execute_batch("UPDATE health_receipts SET platform=NULL,policy_version=2").unwrap();
        assert!(read(root.path()).is_err());
    }

    #[test]
    fn viewer_never_recovers_pending_or_creates_missing_table() {
        let (root, db) = fixture();
        db.execute_batch("INSERT INTO health_receipts VALUES ('id','scope',1,1,'pending','reserved',NULL)").unwrap();
        assert_eq!(read(root.path()).unwrap().entries[0].outcome, "pending");
        let outcome: String = db.query_row("SELECT outcome FROM health_receipts", [], |r| r.get(0)).unwrap();
        assert_eq!(outcome, "pending");
        db.execute_batch("DROP TABLE health_receipts").unwrap();
        assert!(read(root.path()).is_err());
    }

    #[test]
    fn wal_is_not_opened_and_lock_contention_is_reported() {
        let (root, db) = fixture();
        db.execute_batch("BEGIN EXCLUSIVE").unwrap();
        assert!(read(root.path()).is_err());
        db.execute_batch("ROLLBACK; PRAGMA journal_mode=WAL;").unwrap();
        db.execute_batch("INSERT INTO health_receipts VALUES ('id','scope',1,1,'pending','reserved',NULL)").unwrap();
        assert!(read(root.path()).is_err());
    }

    #[test]
    fn reads_real_desktop_host_receipts() {
        let Some(root) = std::env::var_os("ATLAS_DESKTOP_LEDGER_FIXTURE") else {
            assert_ne!(std::env::var("GITHUB_ACTIONS").as_deref(), Ok("true"),
                "CI must supply the ordinary-user desktop ledger fixture");
            return;
        };
        let snapshot = read(Path::new(&root)).expect("Python host ledger must be readable");
        assert!(snapshot.available && !snapshot.has_more);
        assert_eq!(snapshot.entries.len(), 2);
        assert_eq!(snapshot.entries[0].outcome, "failed");
        assert_eq!(snapshot.entries[0].reason, "interrupted");
        assert!(snapshot.entries[0].platform.is_none());
        assert_eq!(snapshot.entries[1].outcome, "complete");
        assert_eq!(snapshot.entries[1].reason, "inspection_complete");
        assert_eq!(snapshot.entries[1].platform.as_deref(), Some(std::env::consts::OS));
    }

    #[cfg(unix)]
    #[test]
    fn rejects_symlinked_host_directory() {
        let (root, _db) = fixture();
        let other = tempfile::tempdir().unwrap();
        std::os::unix::fs::symlink(root.path().join("mission-host"), other.path().join("mission-host")).unwrap();
        assert!(read(other.path()).is_err());
    }
}
