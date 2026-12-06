"""ACL policy and native disposable NTFS fixture tests."""
from __future__ import annotations

import os
import sys
import tempfile
import unittest
from pathlib import Path

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

from atlas_core.runtime_manifest import (
    ManifestError, build_manifest, signing_message, verify_bundle,
    verify_protected_runtime, verify_windows_installation_candidate,
)
from atlas_core.windows_installation import (
    WindowsInstallationError, _check_ace, _check_owner,
)

_USERS = "S-1-5-32-545"
_ADMINS = "S-1-5-32-544"


def authorization(root: Path) -> dict:
    """Sign synthetic inventory with a disposable test key."""
    manifest = build_manifest(root, interpreter="runtime/python.exe", release=10)
    key = Ed25519PrivateKey.generate()
    return {"manifest": manifest, "signature": key.sign(signing_message(manifest)),
            "trusted_public_key": key.public_key().public_bytes_raw(),
            "expected_release": 10}


class WindowsPolicyTests(unittest.TestCase):
    def test_trusted_owner_only(self) -> None:
        for sid in (_ADMINS, "S-1-5-18"):
            _check_owner(sid)
        for sid in (_USERS, "S-1-1-0", "S-1-5-21-1-2-3-1000"):
            with self.subTest(sid=sid), self.assertRaises(WindowsInstallationError):
                _check_owner(sid)

    def test_mutation_grants_refused(self) -> None:
        for mask in (2, 4, 0x10, 0x40, 0x100, 0x10000, 0x40000,
                     0x80000, 0x10000000, 0x40000000):
            with self.subTest(mask=mask), self.assertRaises(WindowsInstallationError):
                _check_ace(0, 0, mask, _USERS, ancestor=False)
        _check_ace(0, 0, 0x1200A9, _USERS, ancestor=False)
        _check_ace(0, 0, 0x1F01FF, _ADMINS, ancestor=False)
        _check_ace(1, 0, 0x1F01FF, _USERS, ancestor=False)
        _check_ace(0, 8, 0x1F01FF, _USERS, ancestor=False)

    def test_ancestor_exception_is_narrow(self) -> None:
        _check_ace(0, 0, 4, _USERS, ancestor=True)
        for mask in (2, 0x40, 0x10000, 0x40000):
            with self.subTest(mask=mask), self.assertRaises(WindowsInstallationError):
                _check_ace(0, 0, mask, _USERS, ancestor=True)

    def test_unknown_ace_refused_even_for_admin(self) -> None:
        for kind in (2, 5, 9, 11, 255):
            with self.subTest(kind=kind), self.assertRaises(WindowsInstallationError):
                _check_ace(kind, 0, 0, _ADMINS, ancestor=False)

    @unittest.skipIf(sys.platform == "win32", "non-Windows refusal test")
    def test_non_windows_refuses_native_diagnostic(self) -> None:
        with self.assertRaises(ManifestError):
            verify_windows_installation_candidate(Path("."), b"", b"",
                                                  trusted_public_key=b"", expected_release=10)

    @unittest.skipUnless(sys.platform == "win32", "native Windows only")
    def test_ordinary_user_tree_refused(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory).resolve()
            (root / "runtime").mkdir()
            (root / "runtime" / "python.exe").write_bytes(b"synthetic interpreter")
            (root / "worker.pyz").write_bytes(b"synthetic worker")
            args = authorization(root)
            self.assertEqual(verify_bundle(root, **args).release, 10)
            with self.assertRaises(ManifestError):
                verify_windows_installation_candidate(root, **args)

    @unittest.skipUnless(sys.platform == "win32" and
                         os.environ.get("ATLAS_WINDOWS_PROTECTED_ROOT") and
                         os.environ.get("ATLAS_WINDOWS_UNPROTECTED_ROOT"),
                         "requires dedicated CI NTFS ACL fixtures")
    def test_native_acl_acceptance_and_mutation_refusal(self) -> None:
        good = Path(os.environ["ATLAS_WINDOWS_PROTECTED_ROOT"]).resolve(strict=True)
        bad = Path(os.environ["ATLAS_WINDOWS_UNPROTECTED_ROOT"]).resolve(strict=True)
        for root in (good, bad):
            self.assertTrue(root.name.startswith("atlas-runtime-test."))
            self.assertEqual(root.parent, Path(os.environ["ProgramFiles"]).resolve())
        args = authorization(good)
        self.assertEqual(verify_bundle(good, **args).release, 10)
        self.assertEqual(verify_windows_installation_candidate(good, **args).release, 10)
        # Identical signed bytes; only the effective file ACL differs.
        self.assertEqual(verify_bundle(bad, **args).release, 10)
        with self.assertRaisesRegex(ManifestError, "grants mutation"):
            verify_windows_installation_candidate(bad, **args)
        with self.assertRaises(ManifestError):
            verify_protected_runtime(good, **args)


if __name__ == "__main__":
    unittest.main()
