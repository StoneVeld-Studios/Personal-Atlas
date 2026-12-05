"""Disposable subprocess acceptance for the native Linux confinement candidate."""
from __future__ import annotations

import ctypes
import hashlib
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from atlas_core.directory_access import directory_identity
from atlas_core.linux_confinement import ConfinementUnavailable, landlock_abi
from atlas_core.worker_entry import inspect_request
from atlas_core.worker_package import build_archive, supervised_probe
from atlas_core.workspace_authority import WorkspaceAuthority
from atlas_core.health_mission import WorkerAbort


# Test-only synthetic operations. Never shipped in the executable archive.
_NEGATIVE_FIXTURE = r"""
import sys, os, socket
from pathlib import Path
sys.path.insert(0, sys.argv[1])
from atlas_core.linux_confinement import apply_linux_confinement
from atlas_core.directory_access import directory_identity
workspace, outside = Path(sys.argv[2]), Path(sys.argv[3])
apply_linux_confinement(workspace, directory_identity(workspace))
assert os.listdir(workspace) == ["inside.txt"]
def denied(name, operation):
    try:
        operation()
    except PermissionError:
        print(name, "DENIED", flush=True)
        return
    raise SystemExit(2)
denied("inside read", lambda: os.open(workspace/"inside.txt", os.O_RDONLY))
denied("outside read", lambda: os.open(outside, os.O_RDONLY))
denied("outside listing", lambda: os.listdir(outside.parent))
denied("workspace write", lambda: os.open(workspace/"new", os.O_WRONLY|os.O_CREAT, 0o600))
denied("socket", socket.socket)
denied("fork", os.fork)
denied("exec", lambda: os.execve("/bin/true", ["/bin/true"], {}))
print("POLICY_OK", flush=True)
"""


class ConfinementTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self) -> None:
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve()
        self.workspace = self.root / "workspace"
        self.workspace.mkdir()
        (self.workspace / "inside.txt").write_text("synthetic", encoding="utf-8")
        self.outside = self.root / "outside.txt"
        self.outside.write_text("synthetic", encoding="utf-8")
        self.artifact = self.root / "worker.pyz"
        self.artifact.write_bytes(build_archive(Path(__file__).resolve().parent.parent))
        self.digest = hashlib.sha256(self.artifact.read_bytes()).hexdigest()
        self.interpreter = Path(sys.executable).resolve()
        with self.interpreter.open("rb") as stream:
            self.runtime_digest = hashlib.file_digest(stream, "sha256").hexdigest()
        authority = WorkspaceAuthority()
        authority.select(self.workspace)
        self.selection = authority.snapshot()
        assert self.selection is not None

    def request(self, version: int = 2) -> bytes:
        identity = directory_identity(self.workspace)
        return json.dumps({"version": version, "path": str(self.workspace),
                           "device": identity.device, "inode": identity.inode}).encode()

    def require_native_backend(self) -> None:
        try:
            landlock_abi()
            ctypes.CDLL("libseccomp.so.2")
        except (ConfinementUnavailable, OSError):
            self.skipTest("Native Linux confinement prerequisites unavailable.")

    async def test_backend_failure_never_falls_back_to_unconfined_probe(self) -> None:
        with patch("atlas_core.worker_entry.apply_linux_confinement",
                   side_effect=ConfinementUnavailable("unavailable")), \
                patch("atlas_core.worker_entry.probe_directory") as probe:
            with self.assertRaises(ConfinementUnavailable):
                inspect_request(self.request())
            probe.assert_not_called()

    async def test_real_confined_packaged_supervisor(self) -> None:
        self.require_native_backend()
        result = await supervised_probe(self.artifact, self.digest, self.interpreter,
                                        self.runtime_digest, self.selection,
                                        staging_root=self.root,
                                        still_authorized=lambda: True,
                                        cancelled=lambda: False)
        self.assertTrue(result.readable_directory)
        self.assertEqual(result.platform, "linux")
        self.assertEqual(self.outside.read_text(), "synthetic")

    async def test_real_kernel_denials(self) -> None:
        self.require_native_backend()
        p = subprocess.run([str(self.interpreter), "-I", "-S", "-B", "-c",
                            _NEGATIVE_FIXTURE, str(self.artifact), str(self.workspace),
                            str(self.outside)], capture_output=True, timeout=10, check=False)
        self.assertEqual(p.returncode, 0, p.stderr.decode(errors="replace"))
        self.assertIn(b"POLICY_OK", p.stdout)
        self.assertEqual(p.stdout.count(b"DENIED"), 7)
        self.assertEqual(self.outside.read_text(), "synthetic")
        self.assertFalse((self.workspace / "new").exists())
        self.assertEqual((self.workspace / "inside.txt").read_text(), "synthetic")

    async def test_unsupported_host_requires_failure_not_success(self) -> None:
        try:
            landlock_abi()
            ctypes.CDLL("libseccomp.so.2")
        except (ConfinementUnavailable, OSError):
            with self.assertRaises(WorkerAbort):
                await supervised_probe(self.artifact, self.digest, self.interpreter,
                                       self.runtime_digest, self.selection,
                                       staging_root=self.root,
                                       still_authorized=lambda: True,
                                       cancelled=lambda: False)
        else:
            self.skipTest("Native backend available; positive tests cover execution.")


if __name__ == "__main__":
    unittest.main()
