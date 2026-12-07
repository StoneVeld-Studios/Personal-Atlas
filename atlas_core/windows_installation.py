"""Read-only NTFS owner/DACL diagnostics, not a launch authorization."""
from __future__ import annotations

import ctypes as c
import re
import sys
from pathlib import Path
from ctypes import wintypes as w

# Only operating-system/administrator principals are trusted to maintain code.
_TRUSTED = frozenset({
    "S-1-5-18", "S-1-5-32-544",
    "S-1-5-80-956008885-3418522649-1831038044-1853292631-2271478464",
})
_READ_EXECUTE = 0x001200A9 | 0xA0000000
_ADD_SUBDIRECTORY = 0x4
_INHERIT_ONLY = 0x8


class WindowsInstallationError(ValueError):
    """The candidate does not satisfy the conservative ACL diagnostic."""


def _check_owner(sid: str) -> None:
    if sid not in _TRUSTED:
        raise WindowsInstallationError("Windows installation owner is not trusted.")


def _check_ace(kind: int, flags: int, mask: int, sid: str, *, ancestor: bool) -> None:
    """Refuse unknown ACE forms and all ordinary-principal mutation grants."""
    if kind not in (0, 1):
        raise WindowsInstallationError("Unsupported Windows DACL entry.")
    # Deny ACEs grant nothing; inherit-only ACEs do not apply to this object.
    # Every descendant is inspected independently for effective inherited grants.
    if kind == 1 or flags & _INHERIT_ONLY or sid in _TRUSTED:
        return
    allowed = _READ_EXECUTE | (_ADD_SUBDIRECTORY if ancestor else 0)
    if mask & ~allowed:
        raise WindowsInstallationError("Windows installation grants mutation access.")


def _api(dll: object, name: str, args: list, result: object) -> object:
    function = getattr(dll, name)
    function.argtypes = args
    function.restype = result
    return function


def _require_windows() -> None:
    if sys.platform != "win32":
        raise WindowsInstallationError("Native Windows ACL diagnostics unavailable.")


def check_windows_volume(root: Path) -> None:
    """Accept only a local, fixed NTFS volume with an ordinary drive path."""
    _require_windows()
    if not re.fullmatch(r"[A-Za-z]:\\", root.anchor):
        raise WindowsInstallationError("Windows installation requires a local drive.")
    kernel = c.WinDLL("kernel32", use_last_error=True)
    drive_type = _api(kernel, "GetDriveTypeW", [w.LPCWSTR], w.UINT)
    if drive_type(root.anchor) != 3:  # DRIVE_FIXED
        raise WindowsInstallationError("Windows installation requires a fixed drive.")
    volume_info = _api(kernel, "GetVolumeInformationW", [
        w.LPCWSTR, w.LPWSTR, w.DWORD, c.POINTER(w.DWORD), c.POINTER(w.DWORD),
        c.POINTER(w.DWORD), w.LPWSTR, w.DWORD], w.BOOL)
    filesystem = c.create_unicode_buffer(32)
    if not volume_info(root.anchor, None, 0, None, None, None, filesystem, len(filesystem)):
        raise c.WinError(c.get_last_error())
    if filesystem.value.upper() != "NTFS":
        raise WindowsInstallationError("Windows installation requires NTFS.")


def _check_private_ace(kind: int, flags: int, sid: str, user: str) -> None:
    """Reject all non-user/non-system allow ACEs, including future inheritance."""
    # OWNER RIGHTS refers to the already-validated owner, and is used by
    # CPython's protected 0700 DACL. Inherit-only CREATOR OWNER is likewise
    # resolved on child creation; every fixed child is independently checked.
    allowed = sid in _TRUSTED or sid in (user, "S-1-3-4") or (sid == "S-1-3-0" and flags & _INHERIT_ONLY)
    if kind not in (0, 1) or (kind == 0 and not allowed):
        raise WindowsInstallationError("Host data grants access to another principal.")


def check_windows_acl(path: Path, *, directory: bool, ancestor: bool = False,
                      private_user: str | None = None) -> None:
    """Inspect security on a native handle without following its final reparse point."""
    _require_windows()
    kernel = c.WinDLL("kernel32", use_last_error=True)
    advapi = c.WinDLL("advapi32", use_last_error=True)
    p = c.c_void_p
    create = _api(kernel, "CreateFileW", [
        w.LPCWSTR, w.DWORD, w.DWORD, p, w.DWORD, w.DWORD, w.HANDLE], w.HANDLE)
    close = _api(kernel, "CloseHandle", [w.HANDLE], w.BOOL)
    free = _api(kernel, "LocalFree", [p], p)
    query = _api(kernel, "GetFileInformationByHandleEx",
                 [w.HANDLE, c.c_int, p, w.DWORD], w.BOOL)
    security = _api(advapi, "GetSecurityInfo",
                    [w.HANDLE, c.c_int, w.DWORD, c.POINTER(p), c.POINTER(p),
                     c.POINTER(p), c.POINTER(p), c.POINTER(p)], w.DWORD)
    acl_info = _api(advapi, "GetAclInformation", [p, p, w.DWORD, c.c_int], w.BOOL)
    get_ace = _api(advapi, "GetAce", [p, w.DWORD, c.POINTER(p)], w.BOOL)
    valid_sid = _api(advapi, "IsValidSid", [p], w.BOOL)
    sid_length = _api(advapi, "GetLengthSid", [p], w.DWORD)
    sid_string = _api(advapi, "ConvertSidToStringSidW", [p, c.POINTER(p)], w.BOOL)

    def require(ok: bool) -> None:
        if not ok:
            raise c.WinError(c.get_last_error())

    def sid_text(address: int) -> str:
        require(valid_sid(address))
        result = p()
        require(sid_string(address, c.byref(result)))
        try:
            return c.wstring_at(result)
        finally:
            free(result)

    # READ_CONTROL | FILE_READ_ATTRIBUTES; no write or delete access requested.
    handle = create(str(path), 0x20080, 7, None, 3, 0x02200000, None)
    if handle is None or handle == p(-1).value:
        raise c.WinError(c.get_last_error())
    descriptor, owner, dacl = p(), p(), p()
    try:
        attributes = (w.DWORD * 2)()
        require(query(handle, 9, c.byref(attributes), c.sizeof(attributes)))
        if attributes[0] & 0x400 or bool(attributes[0] & 0x10) != directory:
            raise WindowsInstallationError("Unexpected Windows installation object.")
        status = security(handle, 1, 5, c.byref(owner), None, c.byref(dacl),
                          None, c.byref(descriptor))
        if status:
            raise c.WinError(status)
        if not owner.value or not dacl.value:
            raise WindowsInstallationError("Missing Windows owner or DACL.")
        owner_sid = sid_text(owner.value)
        if private_user is None or owner_sid != private_user:
            _check_owner(owner_sid)
        info = (w.DWORD * 3)()
        require(acl_info(dacl, c.byref(info), c.sizeof(info), 2))
        # ACL_SIZE_INFORMATION: ACE count, bytes in use, bytes free.
        for index in range(info[0]):
            ace = p()
            require(get_ace(dacl, index, c.byref(ace)))
            if not ace.value:
                raise WindowsInstallationError("Missing Windows DACL entry.")
            header = c.string_at(ace, 4)
            kind, flags = header[:2]
            size = int.from_bytes(header[2:], "little")
            if kind not in (0, 1) or size < 16:
                raise WindowsInstallationError("Unsupported Windows DACL entry.")
            mask = int.from_bytes(c.string_at(ace.value + 4, 4), "little")
            sid_address = ace.value + 8
            # The SID has an eight-byte header and four bytes per subauthority.
            count = c.c_ubyte.from_address(sid_address + 1).value
            if 8 + 8 + 4 * count != size or not valid_sid(sid_address):
                raise WindowsInstallationError("Malformed Windows DACL entry.")
            if sid_length(sid_address) != size - 8:
                raise WindowsInstallationError("Malformed Windows DACL SID.")
            sid = sid_text(sid_address)
            if private_user is None:
                _check_ace(kind, flags, mask, sid, ancestor=ancestor)
            else:
                _check_private_ace(kind, flags, sid, private_user)
    finally:
        if descriptor.value:
            free(descriptor)
        close(handle)


def check_windows_root(root: Path) -> None:
    """Inspect every component, including the actual installation root."""
    check_windows_volume(root)
    for path in reversed((root, *root.parents)):
        check_windows_acl(path, directory=True, ancestor=path != root)


class _FindStreamData(c.Structure):
    _fields_ = [("size", c.c_longlong), ("name", c.c_wchar * (260 + 36))]


def check_windows_streams(path: Path, *, directory: bool) -> None:
    """Reject named NTFS data streams on a runtime file or directory.

    This is path-based, point-in-time evidence, not a launch-time handle lock.
    Do not scan unrelated ancestors' data streams.
    """
    _require_windows()
    kernel = c.WinDLL("kernel32", use_last_error=True)
    first = _api(kernel, "FindFirstStreamW",
                 [w.LPCWSTR, c.c_int, c.POINTER(_FindStreamData), w.DWORD], w.HANDLE)
    next_stream = _api(kernel, "FindNextStreamW",
                       [w.HANDLE, c.POINTER(_FindStreamData)], w.BOOL)
    close = _api(kernel, "FindClose", [w.HANDLE], w.BOOL)
    data = _FindStreamData()
    handle = first(str(path), 0, c.byref(data), 0)
    if handle is None or handle == c.c_void_p(-1).value:
        error = c.get_last_error()
        if directory and error == 38:  # ERROR_HANDLE_EOF: no streams
            return
        raise c.WinError(error)
    try:
        # Regular NTFS files must expose exactly their unnamed $DATA stream.
        # Directories must have no data streams at all.
        if directory or data.name != "::$DATA" or data.size < 0:
            raise WindowsInstallationError("Unexpected Windows runtime data stream.")
        if next_stream(handle, c.byref(data)):
            raise WindowsInstallationError("Unexpected Windows runtime data stream.")
        error = c.get_last_error()
        if error != 38:
            raise c.WinError(error)
    finally:
        if not close(handle):
            raise c.WinError(c.get_last_error())
