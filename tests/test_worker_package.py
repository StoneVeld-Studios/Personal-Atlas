"""Reproducible artifact, protocol and real packaged subprocess regressions."""
from __future__ import annotations

import hashlib
import io
import json
import os
import subprocess
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch

from atlas_core.health_mission import WorkerAbort
from atlas_core.registry import host_platform
from atlas_core.worker_entry import MAX_REQUEST, inspect_request
from atlas_core.worker_package import MAX_ARCHIVE, build_archive, smoke_probe, verify_archive
from atlas_core.workspace_authority import WorkspaceAuthority


class WorkerPackageTests(unittest.TestCase):
    def setUp(self) -> None:
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve()
        self.workspace = self.root / "notes-雪"
        self.workspace.mkdir()
        self.note = self.workspace / "private.md"
        self.note.write_text("private data", encoding="utf-8")
        authority = WorkspaceAuthority()
        authority.select(self.workspace)
        self.selection = authority.snapshot()
        assert self.selection is not None and self.selection.identity is not None
        self.artifact = self.root / "worker.pyz"
        self.source = Path(__file__).resolve().parent.parent
        self.data = build_archive(self.source)
        self.artifact.write_bytes(self.data)
        self.digest = hashlib.sha256(self.data).hexdigest()
        self.interpreter = Path(sys.executable).resolve()

    def request(self) -> dict[str, object]:
        identity = self.selection.identity
        assert identity is not None
        return {"version": 1, "path": str(self.workspace),
                "device": identity.device, "inode": identity.inode}

    def launch(self):
        return smoke_probe(self.artifact, self.digest, self.interpreter, self.selection, staging_root=self.root)

    def test_deterministic_allowlisted_archive(self) -> None:
        self.assertEqual(self.data, build_archive(self.source))
        with zipfile.ZipFile(io.BytesIO(self.data)) as archive:
            self.assertEqual(set(archive.namelist()), {"__main__.py",
                "atlas_core/__init__.py", "atlas_core/directory_access.py",
                "atlas_core/worker_entry.py", "atlas_core/linux_confinement.py",
                "atlas_core/broker_protocol.py"})
            self.assertIsNone(archive.testzip())
        self.assertEqual(verify_archive(self.artifact, self.digest), self.data)

    def test_real_packaged_process_preserves_workspace(self) -> None:
        result = self.launch()
        self.assertTrue(result.readable_directory)
        self.assertEqual(result.platform, host_platform())
        self.assertEqual(list(self.workspace.iterdir()), [self.note])
        self.assertEqual(self.note.read_text(encoding="utf-8"), "private data")

    def test_tampered_archive_never_launched(self) -> None:
        self.artifact.write_bytes(self.data + b"tampered")
        with patch("atlas_core.worker_package.subprocess.run") as run:
            with self.assertRaises(WorkerAbort):
                self.launch()
            run.assert_not_called()

    def test_invalid_or_oversized_archive_fails_closed(self) -> None:
        for digest in ("", "A" * 64, "0" * 64):
            with self.subTest(digest=digest), self.assertRaises(ValueError):
                verify_archive(self.artifact, digest)
        self.artifact.write_bytes(b"x" * (MAX_ARCHIVE + 1))
        with self.assertRaises(ValueError):
            verify_archive(self.artifact, hashlib.sha256(self.artifact.read_bytes()).hexdigest())

    def test_launch_uses_verified_snapshot_not_original_path(self) -> None:
        original_run = subprocess.run

        def replace_original(*args, **kwargs):
            self.artifact.write_bytes(b"not the verified archive")
            return original_run(*args, **kwargs)

        with patch("atlas_core.worker_package.subprocess.run", replace_original):
            self.assertTrue(self.launch().readable_directory)

    def test_pythonpath_and_sitecustomize_cannot_affect_candidate(self) -> None:
        marker = self.root / "imported"
        (self.root / "sitecustomize.py").write_text(
            "from pathlib import Path\nPath(" + repr(str(marker)) + ").touch()\n",
            encoding="utf-8")
        (self.root / "json.py").write_text("raise RuntimeError('shadowed')\n", encoding="utf-8")
        with patch.dict(os.environ, {"PYTHONPATH": str(self.root),
                                    "PYTHONSTARTUP": str(self.root / "sitecustomize.py")}):
            self.assertTrue(self.launch().readable_directory)
        self.assertFalse(marker.exists())

    def test_directory_replacement_denied_by_packaged_process(self) -> None:
        self.workspace.rename(self.root / "old")
        self.workspace.mkdir()
        with self.assertRaises(WorkerAbort):
            self.launch()

    def test_exact_bounded_request_rejects_untrusted_fields(self) -> None:
        valid = self.request()
        for fields in ({"version": True}, {"path": "."}, {"path": "bad\x00path"},
                       {"inode": True}, {"device": -1}, {"inode": 2**128},
                       {"command": "arbitrary"}):
            with self.subTest(fields=fields), self.assertRaises(ValueError):
                inspect_request(json.dumps(valid | fields).encode())
        with self.assertRaises(ValueError):
            inspect_request(b'{"version":1,"version":1}')
        with self.assertRaises(ValueError):
            inspect_request(b" " * (MAX_REQUEST + 1))

    def test_malformed_request_returns_generic_failure_in_real_process(self) -> None:
        result = subprocess.run([str(self.interpreter), "-I", "-S", "-B",
                                 str(self.artifact)], input=b'{"path":"private"}',
                                capture_output=True, timeout=5, check=False)
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(result.stdout, b'{"status":"failed"}')
        self.assertEqual(result.stderr, b"")

    def test_timeout_is_normalized(self) -> None:
        with patch("atlas_core.worker_package.subprocess.run",
                   side_effect=subprocess.TimeoutExpired("worker", 1)):
            with self.assertRaises(WorkerAbort) as raised:
                self.launch()
        self.assertEqual(raised.exception.reason, "worker_timeout")

    def test_workspace_cannot_supply_runtime_or_staging(self) -> None:
        artifact = self.workspace / "candidate.pyz"
        artifact.write_bytes(self.data)
        with patch("atlas_core.worker_package.subprocess.run") as run:
            for package, staging in ((artifact, self.root), (self.artifact, self.workspace)):
                with self.subTest(package=package, staging=staging), self.assertRaises(WorkerAbort):
                    smoke_probe(package, self.digest, self.interpreter, self.selection,
                                staging_root=staging)
            run.assert_not_called()

    def test_relative_interpreter_rejected_before_launch(self) -> None:
        with patch("atlas_core.worker_package.subprocess.run") as run:
            with self.assertRaises(WorkerAbort):
                smoke_probe(self.artifact, self.digest, Path("python"), self.selection, staging_root=self.root)
            run.assert_not_called()


if __name__ == "__main__":
    unittest.main()
