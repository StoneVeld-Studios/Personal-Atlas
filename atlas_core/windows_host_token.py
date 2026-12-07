"""Read-only Windows primary-token evidence for the ordinary Atlas host.

This is a diagnostic, not a privilege-dropping mechanism or launch permit.
"""
from __future__ import annotations

import ctypes as c
import re
import sys
from ctypes import wintypes as w
from dataclasses import dataclass

from .windows_installation import _TRUSTED

# Reject even disabled privileges outside this narrow ordinary-user list:
# possessing a disabled privilege can permit later enabling it.
_ALLOWED_PRIVILEGES = frozenset({
    "SeChangeNotifyPrivilege", "SeIncreaseWorkingSetPrivilege",
    "SeTimeZonePrivilege", "SeShutdownPrivilege", "SeUndockPrivilege",
})
_DENY_ONLY = 0x10
_MEDIUM_INTEGRITY = "S-1-16-8192"


class WindowsHostTokenError(ValueError):
    """The Windows host cannot establish ordinary-user token evidence."""


@dataclass(frozen=True, slots=True)
class _TokenEvidence:
    user: str
    token_type: int
    elevation: int
    elevation_type: int
    integrity: str
    ui_access: int
    app_container: int
    groups: tuple[tuple[str, int], ...]
    privileges: tuple[str, ...]


def _validate(evidence: _TokenEvidence) -> None:
    """Conservative policy; do not infer safety from an unelevated flag alone."""
    if (evidence.token_type != 1 or evidence.elevation != 0
            or evidence.elevation_type not in (1, 3)
            or evidence.integrity != _MEDIUM_INTEGRITY
            or evidence.ui_access != 0 or evidence.app_container != 0):
        raise WindowsHostTokenError("Windows host requires a normal medium-integrity primary token.")
    # Restrict initial support to ordinary Windows local/domain account SIDs.
    if not re.fullmatch(r"S-1-5-21-(?:[0-9]+-){3}[0-9]+", evidence.user):
        raise WindowsHostTokenError("Unsupported Windows host account identity.")
    if any(sid in _TRUSTED and not attributes & _DENY_ONLY
           for sid, attributes in evidence.groups):
        raise WindowsHostTokenError("Windows host retains trusted installation group authority.")
    if set(evidence.privileges) - _ALLOWED_PRIVILEGES:
        raise WindowsHostTokenError("Windows host retains unsupported token privileges.")


class _SidAndAttributes(c.Structure):
    _fields_ = [("sid", c.c_void_p), ("attributes", w.DWORD)]


class _Groups(c.Structure):
    _fields_ = [("count", w.DWORD), ("first", _SidAndAttributes)]


class _Luid(c.Structure):
    _fields_ = [("low", w.DWORD), ("high", w.LONG)]


class _Privilege(c.Structure):
    _fields_ = [("luid", _Luid), ("attributes", w.DWORD)]


class _Privileges(c.Structure):
    _fields_ = [("count", w.DWORD), ("first", _Privilege)]


def _bind(dll, name: str, result, *args):
    function = getattr(dll, name)
    function.argtypes = list(args)
    function.restype = result
    return function


def _require(ok: bool) -> None:
    if not ok:
        raise c.WinError(c.get_last_error())


class _Native:
    """Query only; no token adjustment or process creation APIs are bound."""

    def __init__(self) -> None:
        if sys.platform != "win32":
            raise WindowsHostTokenError("Native Windows host token diagnostics unavailable.")
        kernel = c.WinDLL("kernel32", use_last_error=True)
        security = c.WinDLL("advapi32", use_last_error=True)
        p, d, h = c.c_void_p, w.DWORD, w.HANDLE
        self.process = _bind(kernel, "GetCurrentProcess", h)
        self.thread = _bind(kernel, "GetCurrentThread", h)
        self.close = _bind(kernel, "CloseHandle", w.BOOL, h)
        self.free = _bind(kernel, "LocalFree", p, p)
        self.open_process = _bind(security, "OpenProcessToken", w.BOOL, h, d, c.POINTER(h))
        self.open_thread = _bind(security, "OpenThreadToken", w.BOOL,
                                 h, d, w.BOOL, c.POINTER(h))
        self.info = _bind(security, "GetTokenInformation", w.BOOL,
                          h, c.c_int, p, d, c.POINTER(d))
        self.valid_sid = _bind(security, "IsValidSid", w.BOOL, p)
        self.sid_length = _bind(security, "GetLengthSid", d, p)
        self.sid_string = _bind(security, "ConvertSidToStringSidW", w.BOOL, p, c.POINTER(p))
        self.privilege_name = _bind(security, "LookupPrivilegeNameW", w.BOOL,
                                    w.LPCWSTR, c.POINTER(_Luid), w.LPWSTR, c.POINTER(d))

    def no_impersonation(self) -> None:
        """A thread token can override the primary token for filesystem access."""
        token = w.HANDLE()
        if self.open_thread(self.thread(), 8, True, c.byref(token)):  # TOKEN_QUERY
            _require(self.close(token))
            raise WindowsHostTokenError("Windows host thread is impersonating.")
        if c.get_last_error() != 1008:  # ERROR_NO_TOKEN
            raise c.WinError(c.get_last_error())

    def buffer(self, token: int, kind: int):
        size = w.DWORD()
        ok = self.info(token, kind, None, 0, c.byref(size))
        if ok or c.get_last_error() != 122 or not 0 < size.value <= 1048576:
            raise WindowsHostTokenError("Unexpected Windows token information size.")
        result = c.create_string_buffer(size.value)
        _require(self.info(token, kind, result, size, c.byref(size)))
        if not 0 < size.value <= c.sizeof(result):
            raise WindowsHostTokenError("Unexpected Windows token information response.")
        return result

    def scalar(self, token: int, kind: int) -> int:
        # Fixed-width token classes do not all implement the variable-buffer
        # size-probe convention consistently. Supply the documented DWORD.
        value, size = w.DWORD(), w.DWORD()
        _require(self.info(token, kind, c.byref(value), c.sizeof(value), c.byref(size)))
        if size.value != c.sizeof(value):
            raise WindowsHostTokenError("Unexpected Windows token scalar.")
        return value.value

    def sid(self, buffer, address: int | None) -> str:
        start = c.addressof(buffer)
        end = start + c.sizeof(buffer)
        if address is None or not start <= address <= end - 8:
            raise WindowsHostTokenError("Invalid Windows token SID address.")
        count = c.c_ubyte.from_address(address + 1).value
        length = 8 + 4 * count
        if address + length > end or not self.valid_sid(address):
            raise WindowsHostTokenError("Invalid Windows token SID.")
        if self.sid_length(address) != length:
            raise WindowsHostTokenError("Unexpected Windows token SID size.")
        result = c.c_void_p()
        _require(self.sid_string(address, c.byref(result)))
        try:
            return c.wstring_at(result)
        finally:
            self.free(result)

    def identity(self, token: int, kind: int) -> str:
        buffer = self.buffer(token, kind)
        if c.sizeof(buffer) < c.sizeof(_SidAndAttributes):
            raise WindowsHostTokenError("Truncated Windows token identity.")
        item = _SidAndAttributes.from_buffer(buffer)
        return self.sid(buffer, item.sid)

    @staticmethod
    def entries(buffer, header, item):
        """Bound native variable-length arrays before accessing their entries."""
        offset = header.first.offset
        if c.sizeof(buffer) < c.sizeof(w.DWORD):
            raise WindowsHostTokenError("Truncated Windows token array.")
        count = w.DWORD.from_buffer(buffer).value
        if count == 0:
            return ()
        if offset + count * c.sizeof(item) > c.sizeof(buffer):
            raise WindowsHostTokenError("Truncated Windows token entries.")
        return tuple(item.from_buffer(buffer, offset + i * c.sizeof(item))
                     for i in range(count))

    def privilege(self, item: _Privilege) -> str:
        size = w.DWORD(128)
        name = c.create_unicode_buffer(size.value)
        _require(self.privilege_name(None, c.byref(item.luid), name, c.byref(size)))
        return name.value

    def read(self, token: int) -> _TokenEvidence:
        groups = self.buffer(token, 2)  # TokenGroups
        privileges = self.buffer(token, 3)  # TokenPrivileges
        return _TokenEvidence(
            user=self.identity(token, 1), token_type=self.scalar(token, 8),
            elevation=self.scalar(token, 20), elevation_type=self.scalar(token, 18),
            integrity=self.identity(token, 25), ui_access=self.scalar(token, 26),
            app_container=self.scalar(token, 29),
            groups=tuple((self.sid(groups, item.sid), item.attributes)
                         for item in self.entries(groups, _Groups, _SidAndAttributes)),
            privileges=tuple(self.privilege(item)
                             for item in self.entries(privileges, _Privileges, _Privilege)),
        )


def check_windows_host_token() -> str:
    """Require an ordinary primary token; return its validated user SID to trusted code."""
    try:
        native = _Native()
        native.no_impersonation()
        token = w.HANDLE()
        _require(native.open_process(native.process(), 8, c.byref(token)))
        try:
            evidence = native.read(token)
            _validate(evidence)
            native.no_impersonation()
            return evidence.user
        finally:
            _require(native.close(token))
    except OSError as exc:
        raise WindowsHostTokenError("Unable to establish Windows host token evidence.") from exc
