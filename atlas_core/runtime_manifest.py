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

from .windows_host_token import WindowsHostTokenError, check_windows_host_token
from .windows_installation import (
    WindowsInstallationError, check_windows_acl, check_windows_root, check_windows_streams,
)

from .windows_runtime_layout import (
    PATH_POLICY, WindowsRuntimeLayoutError, validate_layout, validate_path_policy,
)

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
            info.st_mtime_ns, info.st_ctime_ns, info.st_nlink,
            info.st_uid, info.st_gid)


def _read_digest(fd: int, expected_size: int) -> FileRecord:
    with os.fdopen(fd, "rb", closefd=False) as stream:
        digest = hashlib.sha256()
        total = 0
        while chunk := stream.read(1024 * 1024):
            total += len(chunk)
            if total > expected_size:
                raise ManifestError("File changed during verification.")
            digest.update(chunk)
        if total != expected_size:
            raise ManifestError("File changed during verification.")
        return FileRecord(total, digest.hexdigest())


def _windows_digest(path: Path, before: os.stat_result) -> FileRecord:
    """Use native handle identity; CRT fstat and path stat differ on Windows."""
    import ctypes as c
    import msvcrt
    from ctypes import wintypes as w

    class FileInformation(c.Structure):
        _fields_ = [("attributes", w.DWORD), ("created", w.FILETIME),
                    ("accessed", w.FILETIME), ("written", w.FILETIME),
                    ("volume", w.DWORD), ("size_hi", w.DWORD),
                    ("size_lo", w.DWORD), ("links", w.DWORD),
                    ("index_hi", w.DWORD), ("index_lo", w.DWORD)]

    class FileId(c.Structure):
        _fields_ = [("volume", c.c_ulonglong), ("identifier", c.c_ubyte * 16)]

    kernel = c.WinDLL("kernel32", use_last_error=True)
    create = kernel.CreateFileW
    create.argtypes = [w.LPCWSTR, w.DWORD, w.DWORD, c.c_void_p, w.DWORD,
                       w.DWORD, w.HANDLE]
    create.restype = w.HANDLE
    query = kernel.GetFileInformationByHandle
    query.argtypes = [w.HANDLE, c.POINTER(FileInformation)]
    query.restype = w.BOOL
    query_id = kernel.GetFileInformationByHandleEx
    query_id.argtypes = [w.HANDLE, c.c_int, c.c_void_p, w.DWORD]
    query_id.restype = w.BOOL
    file_type = kernel.GetFileType
    file_type.argtypes = [w.HANDLE]
    file_type.restype = w.DWORD
    close = kernel.CloseHandle
    close.argtypes = [w.HANDLE]
    close.restype = w.BOOL

    def require(ok: bool) -> None:
        if not ok:
            raise c.WinError(c.get_last_error())

    def open_handle() -> int:
        # No write/delete sharing: concurrent incompatible writer handles
        # prevent admission. Open the final component without following it.
        handle = create(str(path), 0x80000000, 1, None, 3, 0x00200000, None)
        if handle is None or handle == c.c_void_p(-1).value:
            raise c.WinError(c.get_last_error())
        return handle

    def fingerprint(handle: int) -> tuple:
        info, identifier = FileInformation(), FileId()
        require(query(handle, c.byref(info)))
        require(query_id(handle, 18, c.byref(identifier), c.sizeof(identifier)))
        if (file_type(handle) != 1 or info.attributes & (0x10 | 0x400)
                or info.links != 1 or not any(identifier.identifier)):
            raise ManifestError("Unexpected native file type, link or identity.")
        return (identifier.volume, bytes(identifier.identifier), info.attributes,
                (info.size_hi << 32) | info.size_lo, info.links,
                info.written.dwHighDateTime, info.written.dwLowDateTime,
                info.created.dwHighDateTime, info.created.dwLowDateTime)

    handle = open_handle()
    fd: int | None = None
    try:
        initial = fingerprint(handle)
        if initial[3] != before.st_size:
            raise ManifestError("File changed before verification.")
        # open_osfhandle transfers ownership to the CRT descriptor.
        fd = msvcrt.open_osfhandle(handle, os.O_RDONLY | os.O_BINARY | os.O_NOINHERIT)
        result = _read_digest(fd, before.st_size)
        if fingerprint(handle) != initial:
            raise ManifestError("File changed during verification.")
        current = open_handle()
        try:
            if fingerprint(current) != initial:
                raise ManifestError("File path changed during verification.")
        finally:
            require(close(current))
        if _identity(_safe_stat(path)) != _identity(before):
            raise ManifestError("File metadata changed during verification.")
        return result
    finally:
        if fd is None:
            require(close(handle))
        else:
            os.close(fd)


def _digest(path: Path, before: os.stat_result) -> FileRecord:
    if not stat.S_ISREG(before.st_mode) or before.st_nlink != 1:
        raise ManifestError("Only single-link regular files are permitted.")
    if not 0 <= before.st_size <= MAX_FILE:
        raise ManifestError("File exceeds size limit.")
    if os.name == "nt":
        return _windows_digest(path, before)
    flags = os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0) | getattr(os, "O_NONBLOCK", 0)
    fd = os.open(path, flags)
    try:
        if _identity(os.fstat(fd)) != _identity(before):
            raise ManifestError("File changed before verification.")
        result = _read_digest(fd, before.st_size)
        if (_identity(os.fstat(fd)) != _identity(before)
                or _identity(_safe_stat(path)) != _identity(before)):
            raise ManifestError("File changed during verification.")
        return result
    finally:
        os.close(fd)


def _require_protected(info: os.stat_result) -> None:
    """Conservative Linux ownership/mode policy; no installer side effects."""
    if info.st_uid != 0 or info.st_mode & (stat.S_IWGRP | stat.S_IWOTH
                                          | stat.S_ISUID | stat.S_ISGID):
        raise ManifestError("Runtime installation is not root-owned and protected.")


def _protected_ancestors(root: Path) -> None:
    for path in (root, *root.parents):
        info = _safe_stat(path)
        if not stat.S_ISDIR(info.st_mode):
            raise ManifestError("Runtime ancestor is not a real directory.")
        _require_protected(info)


def _inventory(root: Path, expected: dict[str, FileRecord] | None = None, *,
               protected_linux: bool = False,
               windows_acl: bool = False) -> dict[str, FileRecord]:
    """Bounded walk only of a dedicated, trusted candidate root."""
    if not root.is_absolute() or root != root.resolve(strict=True):
        raise ManifestError("Bundle root must be canonical and absolute.")
    if not stat.S_ISDIR(_safe_stat(root).st_mode):
        raise ManifestError("Bundle root must be a directory.")
    if protected_linux:
        _protected_ancestors(root)
    if windows_acl:
        check_windows_root(root)
    root_device = _safe_stat(root).st_dev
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
        if protected_linux:
            _require_protected(before)
            if before.st_dev != root_device:
                raise ManifestError("Runtime crosses a filesystem boundary.")
        if windows_acl:
            check_windows_acl(directory, directory=True)
            check_windows_streams(directory, directory=True)
        with os.scandir(directory) as entries:
            for entry in entries:
                relative = _relative(prefix + entry.name)
                folded = relative.casefold()
                if folded in names or len(names) >= MAX_ENTRIES:
                    raise ManifestError("Case collision or excessive inventory.")
                names.add(folded)
                path = Path(entry.path)
                info = _safe_stat(path)
                if protected_linux:
                    _require_protected(info)
                    if info.st_dev != root_device:
                        raise ManifestError("Runtime crosses a filesystem boundary.")
                if windows_acl:
                    check_windows_acl(path, directory=stat.S_ISDIR(info.st_mode))
                    check_windows_streams(path, directory=stat.S_ISDIR(info.st_mode))
                    if info.st_dev != root_device:
                        raise ManifestError("Runtime crosses a filesystem boundary.")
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
                if windows_acl:
                    check_windows_streams(path, directory=False)
                if expected is not None and not hmac.compare_digest(
                        actual.sha256, expected[relative].sha256):
                    raise ManifestError("Runtime file digest mismatch.")
                result[relative] = actual
        if windows_acl:
            check_windows_streams(directory, directory=True)
        if _identity(_safe_stat(directory)) != _identity(before):
            raise ManifestError("Directory changed during verification.")
    # Directories are implied by file paths; reject extra empty directories.
    implied = {str(parent) for name in result for parent in PurePosixPath(name).parents
               if str(parent) != "."}
    if directories != implied:
        raise ManifestError("Unexpected empty directory.")
    if expected is not None and result.keys() != expected.keys():
        raise ManifestError("Missing runtime files.")
    if protected_linux:
        _protected_ancestors(root)
    if windows_acl:
        check_windows_root(root)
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


def _verify_bundle(root: Path, manifest: bytes, signature: bytes, *,
                   trusted_public_key: bytes, expected_release: int,
                   protected_linux: bool, windows_acl: bool = False) -> VerifiedRuntime:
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
        _inventory(root, expected, protected_linux=protected_linux, windows_acl=windows_acl)
    except WindowsInstallationError as exc:
        raise ManifestError(str(exc)) from exc
    except OSError as exc:
        raise ManifestError("Unable to verify runtime candidate.") from exc
    return VerifiedRuntime(root, root / PurePosixPath(interpreter), root / _WORKER,
                           expected_release, host_target(), len(expected),
                           hashlib.sha256(manifest).hexdigest())



def verify_bundle(root: Path, manifest: bytes, signature: bytes, *,
                  trusted_public_key: bytes, expected_release: int) -> VerifiedRuntime:
    """Verify a development bundle; verification is not installation protection."""
    return _verify_bundle(root, manifest, signature, trusted_public_key=trusted_public_key,
                          expected_release=expected_release, protected_linux=False)


def verify_windows_installation_candidate(
    root: Path, manifest: bytes, signature: bytes, *,
    trusted_public_key: bytes, expected_release: int,
) -> VerifiedRuntime:
    """Read-only signed NTFS ACL evidence; never grants execution authority."""
    if sys.platform != "win32":
        raise ManifestError("Windows installation diagnostics unavailable.")
    return _verify_bundle(root, manifest, signature, trusted_public_key=trusted_public_key,
                          expected_release=expected_release, protected_linux=False,
                          windows_acl=True)


def verify_windows_loader_candidate(
    root: Path, manifest: bytes, signature: bytes, *,
    trusted_public_key: bytes, expected_release: int,
) -> VerifiedRuntime:
    """Check signed CPython 3.12 startup layout without running or loading it."""
    verified = verify_windows_installation_candidate(
        root, manifest, signature, trusted_public_key=trusted_public_key,
        expected_release=expected_release)
    try:
        interpreter, files = _parse(manifest, expected_release)
        validate_layout(interpreter, files.keys())
        record = files[PATH_POLICY]
        # Read and verify these exact policy bytes rather than trusting a path
        # that was hashed at an earlier instant in the inventory walk.
        if record.size > 64:
            raise WindowsRuntimeLayoutError("Windows Python startup policy exceeds limit.")
        with (root / PurePosixPath(PATH_POLICY)).open("rb") as stream:
            policy = stream.read(65)
        if len(policy) != record.size or not hmac.compare_digest(
                hashlib.sha256(policy).hexdigest(), record.sha256):
            raise WindowsRuntimeLayoutError("Windows Python startup policy changed.")
        validate_path_policy(policy)
    except WindowsRuntimeLayoutError as exc:
        raise ManifestError(str(exc)) from exc
    except OSError as exc:
        raise ManifestError("Unable to read Windows Python startup policy.") from exc
    return verified


def verify_windows_host_candidate(
    root: Path, manifest: bytes, signature: bytes, *,
    trusted_public_key: bytes, expected_release: int,
) -> VerifiedRuntime:
    """Combine ordinary-host token evidence with signed ACL evidence, not launch authority."""
    try:
        check_windows_host_token()
        verified = verify_windows_installation_candidate(
            root, manifest, signature, trusted_public_key=trusted_public_key,
            expected_release=expected_release)
        check_windows_host_token()
        return verified
    except WindowsHostTokenError as exc:
        raise ManifestError(str(exc)) from exc


def verify_protected_runtime(root: Path, manifest: bytes, signature: bytes, *,
                             trusted_public_key: bytes,
                             expected_release: int) -> VerifiedRuntime:
    """Admit a dedicated Linux installation only from an ordinary host user.

    The trusted OS, mount namespace, installer and root administrator remain
    part of the threat model. Windows has a separate ACL diagnostic but still refuses this gate
    pending native token, installer and launcher integration. No execution or installer is provided.
    """
    if sys.platform != "linux":
        raise ManifestError("Protected runtime admission unavailable.")
    try:
        real, effective, saved = os.getresuid()
        if not real or real != effective or real != saved:
            raise ManifestError("Protected runtime requires an ordinary host user.")
        # Refuse inherited or effective capabilities that could override
        # ordinary Unix access controls. The OS and procfs are trusted.
        with open("/proc/self/status", "r", encoding="ascii") as stream:
            status = stream.read(65537)
        if len(status) > 65536:
            raise ManifestError("Unable to establish host credentials.")
        capabilities = {line.split(":", 1)[0]: int(line.split(":", 1)[1].strip(), 16)
                        for line in status.splitlines()
                        if line.startswith(("CapEff:", "CapPrm:", "CapAmb:"))}
        if set(capabilities) != {"CapEff", "CapPrm", "CapAmb"} or any(capabilities.values()):
            raise ManifestError("Protected runtime requires an unprivileged host.")
    except (OSError, ValueError) as exc:
        if isinstance(exc, ManifestError):
            raise
        raise ManifestError("Unable to establish host credentials.") from exc
    verified = _verify_bundle(root, manifest, signature, trusted_public_key=trusted_public_key,
                              expected_release=expected_release, protected_linux=True)
    if not os.access(verified.interpreter, os.X_OK):
        raise ManifestError("Runtime entrypoint is not executable.")
    return verified
