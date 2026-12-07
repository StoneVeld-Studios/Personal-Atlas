//! Native content evidence for a host bundle, before any Python import.
//! This is not installation protection, a launcher, or an execution grant.
use sha2::{Digest, Sha256};
use std::{
    collections::{BTreeMap, BTreeSet},
    fs::{self, File, Metadata},
    io::Read,
    path::{Component, Path},
};

const DOMAIN: &[u8] = b"Stoneveld.Inkveld.HostInventory.v1\0";
const MAX_ENTRIES: usize = 4096;
const MAX_DEPTH: usize = 16;
const MAX_BYTES: u64 = 1024 * 1024 * 1024;

struct HostPin {
    target: &'static str,
    release: u32,
    digest: &'static str,
}

// Only a reviewed, authenticated native build may change this policy.
const HOST_PINS: &[HostPin] = &[];

#[derive(Debug, PartialEq, Eq)]
pub(crate) struct HostEvidence {
    pub(crate) target: &'static str,
    pub(crate) release: u32,
    pub(crate) entries: usize,
    pub(crate) digest: String,
}

#[derive(Debug, PartialEq, Eq)]
pub(crate) enum BootstrapError {
    UnsupportedTarget,
    NoApprovedRelease,
    InvalidPolicy,
    UnsafeInventory,
    Unreadable,
    InventoryMismatch,
}

use BootstrapError::*;

fn target() -> Result<&'static str, BootstrapError> {
    match (std::env::consts::OS, std::env::consts::ARCH) {
        ("linux", "x86_64") => Ok("linux-x86_64"),
        ("windows", "x86_64") => Ok("windows-x86_64"),
        _ => Err(UnsupportedTarget),
    }
}

/// Returns content evidence only; the caller must not launch based on this alone.
#[allow(dead_code)] // Not connected to native startup until OS protection is implemented.
pub(crate) fn verify_host_content(root: &Path) -> Result<HostEvidence, BootstrapError> {
    verify(root, target()?, HOST_PINS)
}

fn verify(root: &Path, target: &'static str, pins: &[HostPin]) -> Result<HostEvidence, BootstrapError> {
    let mut matching = pins.iter().filter(|pin| pin.target == target);
    let pin = matching.next().ok_or(NoApprovedRelease)?;
    if matching.next().is_some()
        || pin.release == 0
        || pin.digest.len() != 64
        || !pin.digest.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
        || pin.digest.bytes().all(|b| b == b'0')
    {
        return Err(InvalidPolicy);
    }
    let (digest, entries) = inventory(root)?;
    if digest != pin.digest {
        return Err(InventoryMismatch);
    }
    Ok(HostEvidence { target, release: pin.release, entries, digest })
}

enum Entry {
    Directory,
    File(u64, [u8; 32]),
}

fn inventory(root: &Path) -> Result<(String, usize), BootstrapError> {
    if !root.is_absolute() || root.components().any(|c| matches!(c, Component::ParentDir)) {
        return Err(UnsafeInventory);
    }
    // Reject linked ancestors as well as linked entries. This is point-in-time
    // evidence, not a substitute for a protected tree and handle-based launch.
    for ancestor in root.ancestors() {
        if !checked_metadata(ancestor)?.is_dir() {
            return Err(UnsafeInventory);
        }
    }
    let mut records = BTreeMap::new();
    let mut names = BTreeSet::new();
    let mut bytes = 0;
    scan(root, "", 0, &mut records, &mut names, &mut bytes)?;
    if !records.values().any(|entry| matches!(entry, Entry::File(..))) {
        return Err(UnsafeInventory);
    }
    // Domain-separated, sorted, length-framed paths; explicit directories and
    // file lengths prevent ambiguous encodings and unexpected empty directories.
    let mut hash = Sha256::new();
    hash.update(DOMAIN);
    for (name, entry) in &records {
        hash.update(match entry { Entry::Directory => b"D", Entry::File(..) => b"F" });
        hash.update((name.len() as u32).to_be_bytes());
        hash.update(name.as_bytes());
        if let Entry::File(size, digest) = entry {
            hash.update(size.to_be_bytes());
            hash.update(digest);
        }
    }
    Ok((format!("{:x}", hash.finalize()), records.len()))
}

fn checked_metadata(path: &Path) -> Result<Metadata, BootstrapError> {
    let metadata = fs::symlink_metadata(path).map_err(|_| Unreadable)?;
    if metadata.file_type().is_symlink() || (!metadata.is_dir() && !metadata.is_file()) {
        return Err(UnsafeInventory);
    }
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        // FILE_ATTRIBUTE_REPARSE_POINT includes junctions and other reparse tags.
        if metadata.file_attributes() & 0x400 != 0 {
            return Err(UnsafeInventory);
        }
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::MetadataExt;
        if metadata.is_file() && metadata.nlink() != 1 {
            return Err(UnsafeInventory);
        }
    }
    Ok(metadata)
}

fn valid_component(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= 128
        && !name.ends_with('.')
        && name.bytes().all(|b| b.is_ascii_alphanumeric() || b"._-".contains(&b))
        && !matches!(name.split('.').next().unwrap_or("").to_ascii_uppercase().as_str(),
            "CON" | "PRN" | "AUX" | "NUL" |
            "COM0" | "COM1" | "COM2" | "COM3" | "COM4" | "COM5" | "COM6" | "COM7" | "COM8" | "COM9" |
            "LPT0" | "LPT1" | "LPT2" | "LPT3" | "LPT4" | "LPT5" | "LPT6" | "LPT7" | "LPT8" | "LPT9")
}

fn scan(
    root: &Path, prefix: &str, depth: usize, records: &mut BTreeMap<String, Entry>,
    names: &mut BTreeSet<String>, bytes: &mut u64,
) -> Result<(), BootstrapError> {
    if depth > MAX_DEPTH {
        return Err(UnsafeInventory);
    }
    for child in fs::read_dir(root).map_err(|_| Unreadable)? {
        let child = child.map_err(|_| Unreadable)?;
        let name = child.file_name().into_string().map_err(|_| UnsafeInventory)?;
        if !valid_component(&name) || records.len() >= MAX_ENTRIES {
            return Err(UnsafeInventory);
        }
        let relative = if prefix.is_empty() { name } else { format!("{prefix}/{name}") };
        if !names.insert(relative.to_ascii_lowercase()) {
            return Err(UnsafeInventory);
        }
        let path = child.path();
        let metadata = checked_metadata(&path)?;
        if metadata.is_dir() {
            records.insert(relative.clone(), Entry::Directory);
            scan(&path, &relative, depth + 1, records, names, bytes)?;
        } else {
            let size = metadata.len();
            *bytes = bytes.checked_add(size).filter(|n| *n <= MAX_BYTES).ok_or(UnsafeInventory)?;
            let mut file = File::open(&path).map_err(|_| Unreadable)?.take(size + 1);
            let mut hash = Sha256::new();
            let mut buffer = [0u8; 32 * 1024];
            let mut read = 0u64;
            loop {
                let count = file.read(&mut buffer).map_err(|_| Unreadable)?;
                if count == 0 { break; }
                read += count as u64;
                hash.update(&buffer[..count]);
            }
            if read != size || checked_metadata(&path)?.len() != size {
                return Err(UnsafeInventory);
            }
            records.insert(relative, Entry::File(size, hash.finalize().into()));
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::TempDir;

    const FIXTURE_DIGEST: &str = "01fa24790b2ce1a65f92169c79771184569da28ab5b9ca6a8f06d1027a768e2e";

    fn fixture() -> TempDir {
        let root = tempfile::tempdir().unwrap();
        fs::create_dir(root.path().join("runtime")).unwrap();
        fs::write(root.path().join("runtime/python.bin"), b"host fixture").unwrap();
        fs::write(root.path().join("startup.py"), b"bootstrap fixture").unwrap();
        root
    }

    fn pin() -> HostPin {
        HostPin { target: target().unwrap(), release: 1, digest: FIXTURE_DIGEST }
    }

    #[test]
    fn exact_native_inventory_matches_independent_digest() {
        let root = fixture();
        let result = verify(root.path(), target().unwrap(), &[pin()]).unwrap();
        assert_eq!(result.entries, 3);
        assert_eq!(result.release, 1);
        assert_eq!(result.digest, FIXTURE_DIGEST);
    }

    #[test]
    fn production_default_denies_even_a_valid_fixture() {
        let root = fixture();
        assert_eq!(verify_host_content(root.path()), Err(NoApprovedRelease));
        assert_eq!(verify(root.path(), target().unwrap(), &[pin(), pin()]), Err(InvalidPolicy));
        assert_eq!(verify(root.path(), "other-target", &[pin()]), Err(NoApprovedRelease));
    }

    #[test]
    fn rejects_modified_missing_and_extra_entries() {
        let root = fixture();
        let check = || verify(root.path(), target().unwrap(), &[pin()]);
        fs::write(root.path().join("startup.py"), b"bootstrap fixturE").unwrap();
        assert_eq!(check(), Err(InventoryMismatch));
        fs::write(root.path().join("startup.py"), b"bootstrap fixture").unwrap();
        fs::create_dir(root.path().join("extra")).unwrap();
        assert_eq!(check(), Err(InventoryMismatch));
        fs::remove_dir(root.path().join("extra")).unwrap();
        fs::remove_file(root.path().join("startup.py")).unwrap();
        assert_eq!(check(), Err(InventoryMismatch));
    }

    #[test]
    fn rejects_relative_root_and_unsafe_component() {
        assert_eq!(verify(Path::new("."), target().unwrap(), &[pin()]), Err(UnsafeInventory));
        let root = fixture();
        fs::write(root.path().join("bad name"), b"x").unwrap();
        assert_eq!(verify(root.path(), target().unwrap(), &[pin()]), Err(UnsafeInventory));
    }

    #[cfg(unix)]
    #[test]
    fn rejects_links_and_case_collisions() {
        use std::os::unix::fs::symlink;
        let root = fixture();
        let check = || verify(root.path(), target().unwrap(), &[pin()]);
        let extra = root.path().join("alias");
        symlink(root.path().join("startup.py"), &extra).unwrap();
        assert_eq!(check(), Err(UnsafeInventory));
        fs::remove_file(&extra).unwrap();
        fs::hard_link(root.path().join("startup.py"), &extra).unwrap();
        assert_eq!(check(), Err(UnsafeInventory));
        fs::remove_file(&extra).unwrap();
        fs::write(root.path().join("STARTUP.PY"), b"x").unwrap();
        assert_eq!(check(), Err(UnsafeInventory));
    }
}
