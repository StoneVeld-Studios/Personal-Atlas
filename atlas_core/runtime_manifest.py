"""Signed inventory for a dedicated worker-runtime candidate.

Verification is not installation protection: a trusted, immutable root is
required before launching anything from it. No renderer or mission host
currently consumes this development-only verification result.
"""
from __future__ import annotations

import hashlib
import hmac
import json
import os
import platform
import re
import stat
import sys
from dataclasses import dataclass
from pathlib import Path, PurePosixPath

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey

MAX_MANIFEST = 1024 * 1024
MAX_ENTRIES = 8192
MAX_FILE = 256 * 1024 * 1024
MAX_TOTAL = 1024 * 1024 * 1024
_DOMAIN = b"Stoneveld.PersonalAtlas.RuntimeManifest.v1\x00"
_COMPONENT = re.compile(r"[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}")
_SHA256 = re.compile(r"[0-9a-f]{64}")
_RESERVED = {"CON", "PRN", "AUX", "NUL",
             *(f"COM{i}" for i in range(10)), *(f"LPT{i}" for i in range(10))}
_FIELDS = {"schema", "product", "release", "target", "interpreter", "files"}
_WORKER = "worker.pyz"
_MAX_DEPTH = 24


class ManifestError(ValueError):
    """A signature, release policy, inventory or file-integrity check failed."""


@dataclass(frozen=True, slots=True)
class FileRecord:
    size: int
    sha256: str


@dataclass(frozen=True, slots=True)
class VerifiedRuntime:
    """Diagnostic evidence only; not an execution authorization or file lock."""

    root: Path
    interpreter: Path
    worker: Path
    release: int
    target: str
    file_count: int
    manifest_sha256: str


def host_target() -> str:
    """Use an explicit platform/architecture identifier, never a fallback."""
    machine = platform.machine().lower()
    arch = {"amd64": "x86_64", "x86_64": "x86_64",
            "aarch64": "arm64", "arm64": "arm64"}.get(machine)
    if sys.platform not in {"linux", "win32"} or arch is None:
        raise ManifestError("Unsupported runtime target.")
    return f"{sys.platform}-{arch}"


def _release(value: object) -> int:
    if type(value) is not int or not 1 <= value <= 2**53 - 1:
        raise ManifestError("Invalid release number.")
    return value


def _relative(value: object) -> str:
    """Portable restricted path syntax avoids ambiguity across Windows/Linux."""
    if type(value) is not str or not 1 <= len(value) <= 1024:
        raise ManifestError("Invalid inventory path.")
    parts = value.split("/")
    if len(parts) > _MAX_DEPTH or any(
        not _COMPONENT.fullmatch(part) or part.endswith(".")
        or part.split(".")[0].upper() in _RESERVED for part in parts
    ):
        raise ManifestError("Unsafe inventory path.")
    return value


def _unique_object(pairs: list[tuple[str, object]]) -> dict[str, object]:
    result: dict[str, object] = {}
    for key, value in pairs:
        if key in result:
            raise ManifestError("Duplicate manifest field.")
        result[key] = value
    return result


def _canonical(value: dict) -> bytes:
    return json.dumps(value, sort_keys=True, separators=(",", ":"),
                      ensure_ascii=True, allow_nan=False).encode("ascii")


def signing_message(manifest: bytes) -> bytes:
    """Domain-separated exact bytes for offline release signing."""
    if type(manifest) is not bytes or not 1 <= len(manifest) <= MAX_MANIFEST:
        raise ManifestError("Invalid manifest size.")
    return _DOMAIN + manifest


def _parse(manifest: bytes, expected_release: int) -> tuple[str, dict[str, FileRecord]]:
    try:
        value = json.loads(manifest.decode("ascii"), object_pairs_hook=_unique_object)
        if type(value) is not dict or set(value) != _FIELDS or _canonical(value) != manifest:
            raise ManifestError("Noncanonical or unexpected manifest schema.")
        if (type(value["schema"]) is not int or value["schema"] != 1
                or value["product"] != "personal-atlas"
                or _release(value["release"]) != _release(expected_release)
                or value["target"] != host_target()):
            raise ManifestError("Release or target not authorized.")
        interpreter = _relative(value["interpreter"])
        if not interpreter.startswith("runtime/"):
            raise ManifestError("Interpreter must be within the runtime tree.")
        files = value["files"]
        if type(files) is not dict or not 2 <= len(files) <= MAX_ENTRIES:
            raise ManifestError("Invalid file inventory.")
        result: dict[str, FileRecord] = {}
        seen: set[str] = set()
        total = 0
        for path, record in files.items():
            path = _relative(path)
            if path != _WORKER and not path.startswith("runtime/"):
                raise ManifestError("Unexpected bundle file.")
            folded = path.casefold()
            if folded in seen:
                raise ManifestError("Case-colliding inventory paths.")
            seen.add(folded)
            if type(record) is not dict or set(record) != {"size", "sha256"}:
                raise ManifestError("Invalid inventory record.")
            size, digest = record["size"], record["sha256"]
            if (type(size) is not int or not 0 <= size <= MAX_FILE
                    or type(digest) is not str or not _SHA256.fullmatch(digest)):
                raise ManifestError("Invalid inventory size or digest.")
            total += size
            if total > MAX_TOTAL:
                raise ManifestError("Runtime inventory exceeds size limit.")
            result[path] = FileRecord(size, digest)
        if interpreter not in result or _WORKER not in result:
            raise ManifestError("Required runtime files missing.")
        if not result[interpreter].size or not result[_WORKER].size:
            raise ManifestError("Empty executable or worker.")
        return interpreter, result
    except (UnicodeError, json.JSONDecodeError, RecursionError, TypeError) as exc:
        raise ManifestError("Malformed manifest.") from exc


def _safe_stat(path: Path) -> os.stat_result:
    info = path.lstat()
    # Reject junctions and any other Windows reparse points, not just symlinks.
    if (stat.S_ISLNK(info.st_mode)
            or getattr(info, "st_file_attributes", 0) & 0x400):
        raise ManifestError("Links and reparse points are forbidden.")
    return info


def _identity(info: os.stat_result) -> tuple[int, ...]:
    return (info.st_dev, info.st_ino, info.st_mode, info.st_size,
            info.st_mtime_ns, info.st_ctime_ns, info.st_nlink)


def _digest(path: Path, before: os.stat_result) -> FileRecord:
    if not stat.S_ISREG(before.st_mode) or before.st_nlink != 1:
        raise ManifestError("Only single-link regular files are permitted.")
    if not 0 <= before.st_size <= MAX_FILE:
        raise ManifestError("File exceeds size limit.")
    flags = os.O_RDONLY | getattr(os, "O_BINARY", 0) | getattr(os, "O_NOFOLLOW", 0)
    flags |= getattr(os, "O_NONBLOCK", 0)
    fd = os.open(path, flags)
    try:
        with os.fdopen(fd, "rb", closefd=False) as stream:
            if _identity(os.fstat(fd)) != _identity(before):
                raise ManifestError("File changed before verification.")
            digest = hashlib.sha256()
            total = 0
            while chunk := stream.read(1024 * 1024):
                total += len(chunk)
                if total > before.st_size:
                    raise ManifestError("File changed during verification.")
                digest.update(chunk)
            if (total != before.st_size or _identity(os.fstat(fd)) != _identity(before)
                    or _identity(_safe_stat(path)) != _identity(before)):
                raise ManifestError("File changed during verification.")
            return FileRecord(total, digest.hexdigest())
    finally:
        os.close(fd)


def _inventory(root: Path, expected: dict[str, FileRecord] | None = None) -> dict[str, FileRecord]:
    """Bounded walk only of a dedicated, trusted candidate root."""
    if not root.is_absolute() or root != root.resolve(strict=True):
        raise ManifestError("Bundle root must be canonical and absolute.")
    if not stat.S_ISDIR(_safe_stat(root).st_mode):
        raise ManifestError("Bundle root must be a directory.")
    stack = [(root, "")]
    names: set[str] = set()
    directories: set[str] = set()
    result: dict[str, FileRecord] = {}
    total = 0
    while stack:
        directory, prefix = stack.pop()
        before = _safe_stat(directory)
        if not stat.S_ISDIR(before.st_mode):
            raise ManifestError("Directory changed during verification.")
        with os.scandir(directory) as entries:
            for entry in entries:
                relative = _relative(prefix + entry.name)
                folded = relative.casefold()
                if folded in names or len(names) >= MAX_ENTRIES:
                    raise ManifestError("Case collision or excessive inventory.")
                names.add(folded)
                path = Path(entry.path)
                info = _safe_stat(path)
                if stat.S_ISDIR(info.st_mode):
                    if relative != "runtime" and not relative.startswith("runtime/"):
                        raise ManifestError("Unexpected bundle directory.")
                    directories.add(relative)
                    stack.append((path, relative + "/"))
                    continue
                if relative != _WORKER and not relative.startswith("runtime/"):
                    raise ManifestError("Unexpected bundle file.")
                if expected is not None:
                    record = expected.get(relative)
                    if record is None or record.size != info.st_size:
                        raise ManifestError("Unexpected file or size mismatch.")
                total += info.st_size
                if total > MAX_TOTAL:
                    raise ManifestError("Runtime bundle exceeds size limit.")
                actual = _digest(path, info)
                if expected is not None and not hmac.compare_digest(
                        actual.sha256, expected[relative].sha256):
                    raise ManifestError("Runtime file digest mismatch.")
                result[relative] = actual
        if _identity(_safe_stat(directory)) != _identity(before):
            raise ManifestError("Directory changed during verification.")
    # Directories are implied by file paths; reject extra empty directories.
    implied = {str(parent) for name in result for parent in PurePosixPath(name).parents
               if str(parent) != "."}
    if directories != implied:
        raise ManifestError("Unexpected empty directory.")
    if expected is not None and result.keys() != expected.keys():
        raise ManifestError("Missing runtime files.")
    return result


def build_manifest(root: Path, *, interpreter: str, release: int) -> bytes:
    """Create canonical unsigned bytes on the trusted release-build machine."""
    interpreter = _relative(interpreter)
    try:
        files = _inventory(root)
        manifest = _canonical({
            "schema": 1, "product": "personal-atlas", "release": _release(release),
            "target": host_target(), "interpreter": interpreter,
            "files": {name: {"size": info.size, "sha256": info.sha256}
                      for name, info in files.items()},
        })
        signing_message(manifest)
        _parse(manifest, release)
        return manifest
    except OSError as exc:
        raise ManifestError("Unable to inventory runtime candidate.") from exc


def verify_bundle(root: Path, manifest: bytes, signature: bytes, *,
                  trusted_public_key: bytes, expected_release: int) -> VerifiedRuntime:
    """Verify external trust before inspecting files; refuse any mismatch.

    The raw Ed25519 public key and exact expected release come from a
    separately trusted host policy, never from the inspected bundle.
    """
    message = signing_message(manifest)
    if (type(trusted_public_key) is not bytes or len(trusted_public_key) != 32
            or type(signature) is not bytes or len(signature) != 64):
        raise ManifestError("Invalid public key or signature size.")
    try:
        Ed25519PublicKey.from_public_bytes(trusted_public_key).verify(signature, message)
    except (InvalidSignature, ValueError) as exc:
        raise ManifestError("Runtime manifest signature rejected.") from exc
    interpreter, expected = _parse(manifest, expected_release)
    try:
        _inventory(root, expected)
    except OSError as exc:
        raise ManifestError("Unable to verify runtime candidate.") from exc
    return VerifiedRuntime(root, root / PurePosixPath(interpreter), root / _WORKER,
                           expected_release, host_target(), len(expected),
                           hashlib.sha256(manifest).hexdigest())
