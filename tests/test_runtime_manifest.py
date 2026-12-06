"""Signed runtime inventory acceptance; keys and files are disposable fixtures."""
from __future__ import annotations

import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

from atlas_core.runtime_manifest import (
    MAX_MANIFEST, ManifestError, build_manifest, host_target, signing_message,
    verify_bundle,
)


class RuntimeManifestTests(unittest.TestCase):
    def setUp(self) -> None:
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name).resolve() / "bundle"
        self.runtime = self.root / "runtime"
        self.runtime.mkdir(parents=True)
        self.interpreter = self.runtime / "python.exe"
        self.interpreter.write_bytes(b"synthetic interpreter")
        self.library = self.runtime / "support.dll"
        self.library.write_bytes(b"synthetic runtime support library")
        self.worker = self.root / "worker.pyz"
        self.worker.write_bytes(b"synthetic archive")
        self.key = Ed25519PrivateKey.generate()
        self.public = self.key.public_key().public_bytes_raw()
        self.manifest = build_manifest(self.root, interpreter="runtime/python.exe", release=7)
        self.signature = self.key.sign(signing_message(self.manifest))

    def verify(self, **overrides):
        kwargs = {"root": self.root, "manifest": self.manifest,
                  "signature": self.signature, "trusted_public_key": self.public,
                  "expected_release": 7}
        kwargs.update(overrides)
        return verify_bundle(**kwargs)

    def signed_override(self, **changes) -> dict[str, bytes]:
        data = json.loads(self.manifest)
        data.update(changes)
        manifest = json.dumps(data, sort_keys=True, separators=(",", ":")).encode("ascii")
        return {"manifest": manifest, "signature": self.key.sign(signing_message(manifest))}

    def test_valid_signature_and_complete_inventory(self) -> None:
        evidence = self.verify()
        self.assertEqual(evidence.interpreter, self.interpreter)
        self.assertEqual(evidence.worker, self.worker)
        self.assertEqual(evidence.target, host_target())
        self.assertEqual(evidence.release, 7)
        self.assertEqual(evidence.file_count, 3)
        self.assertEqual(self.manifest, build_manifest(
            self.root, interpreter="runtime/python.exe", release=7))

    def test_wrong_signer_rejected_before_files_accessed(self) -> None:
        bad = Ed25519PrivateKey.generate().public_key().public_bytes_raw()
        with patch("atlas_core.runtime_manifest._inventory") as inventory:
            with self.assertRaises(ManifestError):
                self.verify(trusted_public_key=bad)
            inventory.assert_not_called()

    def test_manifest_tampering_and_truncated_signature(self) -> None:
        for overrides in ({"manifest": self.manifest.replace(b'"release":7', b'"release":8')},
                          {"signature": self.signature[:-1]},
                          {"signature": bytes(64)}):
            with self.subTest(overrides=overrides), self.assertRaises(ManifestError):
                self.verify(**overrides)

    def test_signed_wrong_target_or_release_rejected(self) -> None:
        for overrides in ({"expected_release": 8}, {"expected_release": 6},
                          self.signed_override(target="unsupported-x86_64"),
                          self.signed_override(product="contingency"),
                          self.signed_override(schema=True)):
            with self.subTest(overrides=overrides), self.assertRaises(ManifestError):
                self.verify(**overrides)

    def test_dependency_tampering_same_size_rejected(self) -> None:
        self.library.write_bytes(b"X" * self.library.stat().st_size)
        with self.assertRaises(ManifestError):
            self.verify()

    def test_worker_and_interpreter_tampering_rejected(self) -> None:
        for path in (self.worker, self.interpreter):
            original = path.read_bytes()
            path.write_bytes(b"X" * len(original))
            with self.subTest(path=path), self.assertRaises(ManifestError):
                self.verify()
            path.write_bytes(original)

    def test_missing_file_and_unsigned_extra_file_rejected(self) -> None:
        self.library.unlink()
        with self.assertRaises(ManifestError):
            self.verify()
        self.library.write_bytes(b"synthetic runtime support library")
        (self.runtime / "injected.dll").write_bytes(b"extra")
        with self.assertRaises(ManifestError):
            self.verify()

    def test_extra_directory_rejected(self) -> None:
        (self.runtime / "empty").mkdir()
        with self.assertRaises(ManifestError):
            self.verify()

    def test_signed_path_traversal_and_windows_aliases_rejected(self) -> None:
        for path in ("runtime/../outside", "runtime/CON.txt", "runtime/a:stream",
                     "runtime/dir\\bad", "runtime/python.exe."):
            with self.subTest(path=path), self.assertRaises(ManifestError):
                self.verify(**self.signed_override(interpreter=path))

    def test_signed_case_collision_rejected(self) -> None:
        files = json.loads(self.manifest)["files"]
        files["runtime/SUPPORT.dll"] = files["runtime/support.dll"]
        with self.assertRaises(ManifestError):
            self.verify(**self.signed_override(files=files))

    def test_signed_duplicate_or_noncanonical_json_rejected(self) -> None:
        for manifest in (b'{"schema":1,' + self.manifest[1:], self.manifest + b"\n"):
            with self.subTest(manifest=manifest), self.assertRaises(ManifestError):
                self.verify(manifest=manifest, signature=self.key.sign(signing_message(manifest)))

    def test_hardlink_rejected(self) -> None:
        outside = self.root.parent / "outside"
        outside.write_bytes(self.library.read_bytes())
        self.library.unlink()
        os.link(outside, self.library)
        with self.assertRaises(ManifestError):
            self.verify()

    def test_symlink_rejected_where_supported(self) -> None:
        outside = self.root.parent / "outside"
        outside.write_bytes(self.library.read_bytes())
        self.library.unlink()
        try:
            self.library.symlink_to(outside)
        except OSError as exc:
            self.skipTest(f"Host does not permit fixture symlinks: {exc}")
        with self.assertRaises(ManifestError):
            self.verify()

    def test_bounds_checked_before_signature(self) -> None:
        with self.assertRaises(ManifestError):
            self.verify(manifest=b"x" * (MAX_MANIFEST + 1))

    @unittest.skipUnless(os.name == "nt", "requires native Windows file sharing")
    def test_windows_handle_denies_concurrent_write(self) -> None:
        from atlas_core import runtime_manifest

        real_read = runtime_manifest._read_digest
        blocked = False

        def probe(fd: int, size: int):
            nonlocal blocked
            if size == self.library.stat().st_size:
                with self.assertRaises(PermissionError):
                    with self.library.open("r+b"):
                        pass
                blocked = True
            return real_read(fd, size)

        with patch("atlas_core.runtime_manifest._read_digest", side_effect=probe):
            self.verify()
        self.assertTrue(blocked)

    def test_noncanonical_root_rejected(self) -> None:
        with self.assertRaises(ManifestError):
            self.verify(root=self.root / ".." / "bundle")


if __name__ == "__main__":
    unittest.main()
