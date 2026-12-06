"""Native host-token policy and CI-only restricted-token filesystem proof."""
from __future__ import annotations

import ctypes as c
import os
import sys
import unittest
from ctypes import wintypes as w
from dataclasses import replace
from pathlib import Path

from atlas_core.runtime_manifest import ManifestError, verify_windows_host_candidate
from atlas_core.windows_host_token import (
    WindowsHostTokenError, _Native, _SidAndAttributes, _TokenEvidence,
    _bind, _require, _validate, check_windows_host_token,
)

_ADMINS = "S-1-5-32-544"
_USERS = "S-1-5-32-545"
_ORDINARY = _TokenEvidence(
    user="S-1-5-21-1-2-3-1001", token_type=1, elevation=0,
    elevation_type=1, integrity="S-1-16-8192", ui_access=0, app_container=0,
    groups=((_USERS, 4),), privileges=("SeChangeNotifyPrivilege",),
)


class WindowsHostPolicyTests(unittest.TestCase):
    def test_ordinary_and_filtered_admin_policy(self) -> None:
        _validate(_ORDINARY)
        _validate(replace(_ORDINARY, elevation_type=3,
                          groups=(*_ORDINARY.groups, (_ADMINS, 0x10))))

    def test_elevation_integrity_and_impersonation_types_rejected(self) -> None:
        for changes in ({"token_type": 2}, {"elevation": 1}, {"elevation_type": 2},
                        {"integrity": "S-1-16-12288"}, {"integrity": "S-1-16-4096"},
                        {"ui_access": 1}, {"app_container": 1}):
            with self.subTest(changes=changes), self.assertRaises(WindowsHostTokenError):
                _validate(replace(_ORDINARY, **changes))

    def test_privileges_and_admin_groups_fail_closed(self) -> None:
        for name in ("SeBackupPrivilege", "SeRestorePrivilege", "SeTakeOwnershipPrivilege",
                     "SeDebugPrivilege", "SeImpersonatePrivilege", "SeCreateTokenPrivilege"):
            with self.subTest(name=name), self.assertRaises(WindowsHostTokenError):
                _validate(replace(_ORDINARY, privileges=(name,)))
        for attributes in (0, 4, 8):
            with self.subTest(attributes=attributes), self.assertRaises(WindowsHostTokenError):
                _validate(replace(_ORDINARY, groups=((_ADMINS, attributes),)))
        with self.assertRaises(WindowsHostTokenError):
            _validate(replace(_ORDINARY, user="S-1-5-18"))

    @unittest.skipIf(sys.platform == "win32", "non-Windows refusal")
    def test_non_windows_host_api_refused(self) -> None:
        with self.assertRaises(WindowsHostTokenError):
            check_windows_host_token()
        with self.assertRaises(ManifestError):
            verify_windows_host_candidate(Path("."), b"", b"",
                                          trusted_public_key=b"", expected_release=1)

    @unittest.skipUnless(sys.platform == "win32", "native Windows only")
    def test_native_primary_token_read(self) -> None:
        native = _Native()
        native.no_impersonation()
        token = w.HANDLE()
        _require(native.open_process(native.process(), 8, c.byref(token)))
        try:
            evidence = native.read(token)
            self.assertEqual(evidence.token_type, 1)
            self.assertIn(evidence.elevation, (0, 1))
            self.assertTrue(evidence.user.startswith("S-1-"))
            self.assertTrue(evidence.integrity.startswith("S-1-16-"))
            # The read-only API must enforce exactly the same checked policy.
            try:
                _validate(evidence)
            except WindowsHostTokenError:
                with self.assertRaises(WindowsHostTokenError):
                    check_windows_host_token()
            else:
                check_windows_host_token()
        finally:
            _require(native.close(token))

    @unittest.skipUnless(sys.platform == "win32" and os.environ.get("GITHUB_ACTIONS") == "true"
                         and os.environ.get("ATLAS_WINDOWS_PROTECTED_ROOT")
                         and os.environ.get("ATLAS_WINDOWS_UNPROTECTED_ROOT"),
                         "requires dedicated CI NTFS ACL fixtures")
    def test_native_restricted_token_write_denial(self) -> None:
        """Drop admin authority for this disposable fixture test thread only."""
        good = Path(os.environ["ATLAS_WINDOWS_PROTECTED_ROOT"]).resolve(strict=True)
        bad = Path(os.environ["ATLAS_WINDOWS_UNPROTECTED_ROOT"]).resolve(strict=True)
        for root in (good, bad):
            self.assertTrue(root.name.startswith("atlas-runtime-test."))
            self.assertEqual(root.parent, Path(os.environ["ProgramFiles"]).resolve())

        native = _Native()
        native.no_impersonation()
        security = c.WinDLL("advapi32", use_last_error=True)
        p, d, h = c.c_void_p, w.DWORD, w.HANDLE
        convert = _bind(security, "ConvertStringSidToSidW", w.BOOL, w.LPCWSTR, c.POINTER(p))
        restrict = _bind(security, "CreateRestrictedToken", w.BOOL, h, d, d,
                         c.POINTER(_SidAndAttributes), d, p, d, p, c.POINTER(h))
        impersonate = _bind(security, "ImpersonateLoggedOnUser", w.BOOL, h)
        revert = _bind(security, "RevertToSelf", w.BOOL)
        membership = _bind(security, "CheckTokenMembership", w.BOOL, h, p, c.POINTER(w.BOOL))
        original, reduced = h(), h()
        admin, users = p(), p()
        try:
            _require(native.open_process(native.process(), 0xA, c.byref(original)))
            _require(convert(_ADMINS, c.byref(admin)))
            _require(convert(_USERS, c.byref(users)))
            # DISABLE_MAX_PRIVILEGE removes all privileges except traversal;
            # the Administrators SID becomes deny-only, not an allow grant.
            disable = _SidAndAttributes(admin, 0)
            _require(restrict(original, 1, 1, c.byref(disable), 0, None, 0, None,
                              c.byref(reduced)))
            evidence = native.read(reduced)
            self.assertEqual(evidence.token_type, 1)
            self.assertTrue(set(evidence.privileges) <= {"SeChangeNotifyPrivilege"})
            self.assertTrue(any(sid == _ADMINS and flags & 0x10
                                for sid, flags in evidence.groups))
            _require(impersonate(reduced))
            try:
                actual = w.BOOL()
                _require(membership(None, admin, c.byref(actual)))
                self.assertFalse(actual.value)
                _require(membership(None, users, c.byref(actual)))
                self.assertTrue(actual.value)
                with self.assertRaisesRegex(WindowsHostTokenError, "impersonating"):
                    check_windows_host_token()
                self.assertEqual((good / "worker.pyz").read_bytes(), b"synthetic worker")
                # Positive control: same restricted token CAN open the writable
                # twin. Do not change its bytes or execute either fixture.
                with (bad / "worker.pyz").open("r+b"):
                    pass
                for path in (good / "worker.pyz", good / "runtime" / "python.exe"):
                    with self.assertRaises(PermissionError):
                        with path.open("r+b"):
                            pass
                with self.assertRaises(PermissionError):
                    (good / "runtime" / "injected").touch(exist_ok=False)
                with self.assertRaises(PermissionError):
                    (good / "worker.pyz").rename(good / "renamed")
            finally:
                # Never continue in a potentially impersonating state.
                if not revert():
                    os._exit(1)
            native.no_impersonation()
            self.assertEqual((good / "worker.pyz").read_bytes(), b"synthetic worker")
        finally:
            if reduced.value:
                native.close(reduced)
            if original.value:
                native.close(original)
            if admin.value:
                native.free(admin)
            if users.value:
                native.free(users)


if __name__ == "__main__":
    unittest.main()
