"""Protected installation admission; no privilege changes from Python tests."""
from __future__ import annotations

import os
import tempfile
import unittest
from pathlib import Path

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

from atlas_core.runtime_manifest import (
    ManifestError, build_manifest, signing_message, verify_bundle,
    verify_protected_runtime,
)


def authorization(root: Path) -> dict:
    manifest = build_manifest(root, interpreter="runtime/python", release=9)
    key = Ed25519PrivateKey.generate()
    return {"manifest": manifest, "signature": key.sign(signing_message(manifest)),
            "trusted_public_key": key.public_key().public_bytes_raw(),
            "expected_release": 9}


class ProtectedRuntimeTests(unittest.TestCase):
    def test_ordinary_user_tree_refused_even_when_signature_valid(self) -> None:
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp).resolve()
            (root / "runtime").mkdir()
            (root / "runtime" / "python").write_bytes(b"synthetic interpreter")
            (root / "worker.pyz").write_bytes(b"synthetic worker")
            args = authorization(root)
            self.assertEqual(verify_bundle(root, **args).release, 9)
            # Windows remains fail-closed; Linux refuses writable ancestors
            # and user-owned candidates, even when the signature is valid.
            with self.assertRaises(ManifestError):
                verify_protected_runtime(root, **args)

    @unittest.skipUnless(os.environ.get("ATLAS_UNPROTECTED_TEST_ROOT") and os.name == "posix",
                         "requires CI-created root-owned writable fixture")
    def test_root_owned_but_group_writable_file_refused(self) -> None:
        root = Path(os.environ["ATLAS_UNPROTECTED_TEST_ROOT"]).resolve(strict=True)
        self.assertEqual(root.parent, Path("/var/lib"))
        self.assertTrue(root.name.startswith("atlas-runtime-test."))
        self.assertEqual((root / "worker.pyz").stat().st_uid, 0)
        self.assertTrue((root / "worker.pyz").stat().st_mode & 0o020)
        args = authorization(root)
        self.assertEqual(verify_bundle(root, **args).release, 9)
        with self.assertRaises(ManifestError):
            verify_protected_runtime(root, **args)

    @unittest.skipUnless(os.environ.get("ATLAS_PROTECTED_TEST_ROOT") and os.name == "posix",
                         "requires CI-created root-owned disposable fixture")
    def test_native_root_owned_installation_resists_unprivileged_writes(self) -> None:
        root = Path(os.environ["ATLAS_PROTECTED_TEST_ROOT"]).resolve(strict=True)
        self.assertNotEqual(os.geteuid(), 0)
        self.assertEqual(root.parent, Path("/var/lib"))
        self.assertTrue(root.name.startswith("atlas-runtime-test."))
        args = authorization(root)
        self.assertEqual(verify_protected_runtime(root, **args).release, 9)
        for path in (root / "worker.pyz", root / "runtime" / "python"):
            with self.assertRaises(PermissionError):
                with path.open("r+b"):
                    pass
        with self.assertRaises(PermissionError):
            (root / "runtime" / "injected").touch(exist_ok=False)
        with self.assertRaises(PermissionError):
            (root / "worker.pyz").rename(root / "renamed")
        # A valid signed bundle is insufficient if any ancestor or entry
        # becomes writable; the fixture stays unchanged after all attempts.
        self.assertEqual(verify_protected_runtime(root, **args).release, 9)


if __name__ == "__main__":
    unittest.main()
