//! Fixed-location snapshots and Markdown exports; no renderer-supplied paths.
use rusqlite::{Connection, OpenFlags, OptionalExtension};
use crate::documents::SCHEMA_VERSION;
use std::{
    fs::{self, DirBuilder, File, OpenOptions},
    io::{self, Write},
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};

type Result<T> = std::result::Result<T, String>;
const IO_ERROR: &str = "Could not create the local copy. Your original documents are unchanged.";
fn io_error(_: io::Error) -> String { IO_ERROR.into() }
fn sql_error(_: rusqlite::Error) -> String { IO_ERROR.into() }

fn private_dir(path: &Path) -> io::Result<()> {
    let mut builder = DirBuilder::new();
    #[cfg(unix)]
    {
        use std::os::unix::fs::DirBuilderExt;
        builder.mode(0o700);
    }
    builder.create(path)
}

fn reserve_folder(database: &Path, category: &str) -> Result<PathBuf> {
    let root = database.parent().ok_or(IO_ERROR)?.join(category);
    match private_dir(&root) {
        Ok(()) => {},
        Err(error) if error.kind() == io::ErrorKind::AlreadyExists => {
            // Reject symlinks and non-directory objects at the output root.
            if !fs::symlink_metadata(&root).map_err(io_error)?.is_dir() {
                return Err(IO_ERROR.into());
            }
        }
        Err(error) => return Err(io_error(error)),
    }
    let timestamp = SystemTime::now().duration_since(UNIX_EPOCH)
        .map_err(|_| IO_ERROR.to_string())?.as_nanos();
    for attempt in 0..100 {
        let folder = root.join(format!("{timestamp}-{}-{attempt}", std::process::id()));
        match private_dir(&folder) {
            Ok(()) => return Ok(folder),
            Err(error) if error.kind() == io::ErrorKind::AlreadyExists => continue,
            Err(error) => return Err(io_error(error)),
        }
    }
    Err(IO_ERROR.into())
}

fn reserve_file(path: &Path) -> Result<File> {
    let mut options = OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    options.open(path).map_err(io_error)
}

fn sync_folder(path: &Path) -> Result<()> {
    #[cfg(unix)]
    File::open(path).and_then(|file| file.sync_all()).map_err(io_error)?;
    #[cfg(not(unix))]
    let _ = path;
    Ok(())
}

/// VACUUM INTO produces a consistent copy of the committed database, including
/// revision history and the persisted draft. Verify it before reporting success.
pub fn backup(connection: &Connection, database: &Path) -> Result<String> {
    let folder = reserve_folder(database, "backups")?;
    let output = folder.join("atlas.sqlite3");
    let result = (|| {
        let name = output.to_str().ok_or(IO_ERROR)?;
        // SQLite accepts an empty file. Reserve exclusively before writing.
        drop(reserve_file(&output)?);
        connection.execute("VACUUM INTO ?1", [name]).map_err(sql_error)?;
        let copy = Connection::open_with_flags(&output, OpenFlags::SQLITE_OPEN_READ_ONLY).map_err(sql_error)?;
        let integrity: String = copy.query_row("PRAGMA integrity_check", [], |row| row.get(0)).map_err(sql_error)?;
        let version: i64 = copy.query_row("PRAGMA user_version", [], |row| row.get(0)).map_err(sql_error)?;
        let bad_reference = copy.query_row("PRAGMA foreign_key_check", [], |row| row.get::<_, String>(0))
            .optional().map_err(sql_error)?.is_some();
        if integrity != "ok" || version != SCHEMA_VERSION || bad_reference {
            return Err(IO_ERROR.into());
        }
        drop(copy);
        OpenOptions::new().write(true).open(&output).and_then(|file| file.sync_all()).map_err(io_error)?;
        sync_folder(&folder)?;
        if let Some(root) = folder.parent() {
            sync_folder(root)?;
            if let Some(parent) = root.parent() { sync_folder(parent)?; }
        }
        Ok(name.to_owned())
    })();
    if result.is_err() { let _ = fs::remove_file(&output); let _ = fs::remove_dir(&folder); }
    result
}

/// Export the exact UTF-8 Markdown source of an explicitly selected saved
/// revision. A fresh destination prevents accidental overwrite.
pub fn export(database: &Path, id: i64, revision: i64, body: &str) -> Result<String> {
    let folder = reserve_folder(database, "exports")?;
    let output = folder.join(format!("page-{id}-r{revision}.md"));
    let result = (|| {
        let name = output.to_str().ok_or(IO_ERROR)?;
        let mut file = reserve_file(&output)?;
        file.write_all(body.as_bytes()).and_then(|_| file.sync_all()).map_err(io_error)?;
        drop(file);
        sync_folder(&folder)?;
        if let Some(root) = folder.parent() {
            sync_folder(root)?;
            if let Some(parent) = root.parent() { sync_folder(parent)?; }
        }
        Ok(name.to_owned())
    })();
    if result.is_err() { let _ = fs::remove_file(&output); let _ = fs::remove_dir(&folder); }
    result
}
