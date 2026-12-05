"""Native, read-only directory access; no enumeration of document contents.

These are short-lived handles, not a durable capability or a process sandbox.
"""
from __future__ import annotations

import os
import stat
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True, slots=True)
class DirectoryIdentity:
    """Filesystem-issued identity, scoped to the current operating system."""

    device: int
    inode: int


@contextmanager
def _linux_directory(path: Path) -> Iterator[DirectoryIdentity]:
    """Open each path component relative to the previous non-linked directory."""
    # O_PATH permits traversal without requiring list permission on ancestors.
    # The final directory is opened read-only to verify list access.
    ancestor_flags = os.O_PATH | os.O_DIRECTORY | os.O_NOFOLLOW | os.O_CLOEXEC
    final_flags = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW | os.O_CLOEXEC
    parts = path.parts
    fd = os.open(parts[0], final_flags if len(parts) == 1 else ancestor_flags)
    try:
        for index, component in enumerate(parts[1:], 1):
            flags = final_flags if index == len(parts) - 1 else ancestor_flags
            next_fd = os.open(component, flags, dir_fd=fd)
            os.close(fd)
            fd = next_fd
        info = os.fstat(fd)
        if not stat.S_ISDIR(info.st_mode) or info.st_ino <= 0:
            raise OSError("Directory identity unavailable.")
        # Open the actual descriptor, not the original path. Do not iterate.
        with os.scandir(fd):
            yield DirectoryIdentity(info.st_dev, info.st_ino)
    finally:
        os.close(fd)


@contextmanager
def _windows_directory(path: Path) -> Iterator[DirectoryIdentity]:
    """Open a directory with list access and query its native 128-bit file ID."""
    import ctypes
    from ctypes import wintypes

    class FileAttributeTagInfo(ctypes.Structure):
        _fields_ = [("attributes", wintypes.DWORD), ("tag", wintypes.DWORD)]

    class FileIdInfo(ctypes.Structure):
        _fields_ = [("volume_serial", ctypes.c_ulonglong),
                    ("file_id", ctypes.c_ubyte * 16)]

    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
    create = kernel32.CreateFileW
    create.argtypes = (wintypes.LPCWSTR, wintypes.DWORD, wintypes.DWORD,
                       wintypes.LPVOID, wintypes.DWORD, wintypes.DWORD, wintypes.HANDLE)
    create.restype = wintypes.HANDLE
    query = kernel32.GetFileInformationByHandleEx
    query.argtypes = (wintypes.HANDLE, ctypes.c_int, wintypes.LPVOID, wintypes.DWORD)
    query.restype = wintypes.BOOL
    close = kernel32.CloseHandle
    close.argtypes = (wintypes.HANDLE,)
    close.restype = wintypes.BOOL

    # FILE_LIST_DIRECTORY | FILE_READ_ATTRIBUTES; no write or delete access.
    # Sharing permits ordinary concurrent operations, including rename.
    # BACKUP_SEMANTICS is required for directory opens; no privilege is enabled.
    # OPEN_REPARSE_POINT prevents following a linked final component.
    name = str(path)
    if not name.startswith("\\\\?\\"):
        name = ("\\\\?\\UNC\\" + name[2:] if name.startswith("\\\\")
                else "\\\\?\\" + name)
    handle = create(name, 0x0001 | 0x0080, 0x0001 | 0x0002 | 0x0004,
                    None, 3, 0x02000000 | 0x00200000, None)
    if handle == ctypes.c_void_p(-1).value or handle is None:
        raise ctypes.WinError(ctypes.get_last_error())
    try:
        attributes = FileAttributeTagInfo()
        # FileAttributeTagInfo = 9; DIRECTORY = 0x10, REPARSE_POINT = 0x400.
        if not query(handle, 9, ctypes.byref(attributes), ctypes.sizeof(attributes)):
            raise ctypes.WinError(ctypes.get_last_error())
        if not attributes.attributes & 0x10 or attributes.attributes & 0x400:
            raise OSError("Linked or non-directory selection.")
        identity = FileIdInfo()
        # FileIdInfo = 18. Fail closed if the filesystem cannot supply this ID.
        if not query(handle, 18, ctypes.byref(identity), ctypes.sizeof(identity)):
            raise ctypes.WinError(ctypes.get_last_error())
        file_id = int.from_bytes(bytes(identity.file_id), "little")
        if not file_id:
            raise OSError("Directory identity unavailable.")
        yield DirectoryIdentity(identity.volume_serial, file_id)
    finally:
        if not close(handle):
            raise ctypes.WinError(ctypes.get_last_error())


@contextmanager
def open_directory(path: Path) -> Iterator[DirectoryIdentity]:
    """Open only an absolute, normalized directory using platform-native access."""
    if not path.is_absolute() or ".." in path.parts:
        raise ValueError("Select an absolute real directory.")
    if os.name == "nt":
        with _windows_directory(path) as identity:
            yield identity
    elif os.name == "posix" and hasattr(os, "O_PATH"):
        with _linux_directory(path) as identity:
            yield identity
    else:
        raise OSError("Unsupported operating system.")


class SelectionError(ValueError):
    """A workspace cannot be safely selected or identified."""


def directory_identity(path: Path) -> DirectoryIdentity:
    """Validate an absolute real directory and reject linked path components.

    The child rechecks the identity at inspection time; this check alone
    is not an atomic traversal or OS capability.
    """
    try:
        if not path.is_absolute() or path != path.resolve(strict=True):
            raise SelectionError("Select an absolute real directory.")
        for component in (path, *path.parents):
            info = component.lstat()
            if (not stat.S_ISDIR(info.st_mode) or component.is_symlink()
                    or component.is_junction()
                    or getattr(info, "st_file_attributes", 0) & 0x400):
                raise SelectionError("Linked or non-directory selection.")
        with open_directory(path) as identity:
            return identity
    except (OSError, RuntimeError) as exc:
        raise SelectionError("Directory identity unavailable.") from exc


def probe_directory(path: Path, expected: DirectoryIdentity) -> None:
    """Verify the expected identity on the actual opened directory."""
    if directory_identity(path) != expected:
        raise ValueError("Workspace identity changed.")
    with open_directory(path) as opened:
        if opened != expected or directory_identity(path) != expected:
            raise ValueError("Workspace identity changed.")
