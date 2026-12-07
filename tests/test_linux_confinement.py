"""Disposable subprocess acceptance for the native Linux confinement candidate."""
from __future__ import annotations

import ctypes
import hashlib
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from atlas_core.directory_access import directory_identity
from atlas_core.linux_confinement import ConfinementUnavailable, landlock_abi
from atlas_core.broker_protocol import CONFINED_PREFIX, KEY_BYTES, proof_for_frame
from atlas_core.worker_entry import inspect_broker_frame, inspect_request
from atlas_core.worker_package import build_archive, supervised_broker_probe, supervised_probe
from atlas_core.workspace_authority import WorkspaceAuthority
from atlas_core.workspace_broker import WorkspaceBroker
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

# Exercise both the complete profile in CI and its seccomp layer separately
# on local containers that do not expose Landlock. All data is synthetic.
_BROKER_DENIAL_FIXTURE = r"""
import sys, os, socket, ctypes, mmap, errno
from pathlib import Path
sys.path.insert(0, sys.argv[1])
from atlas_core.linux_confinement import (
    apply_linux_broker_confinement, _checked, _libc, _seccomp_context,
)
from atlas_core.broker_protocol import CONFINED_PREFIX, proof_for_frame
target = Path(sys.argv[2])
fd = os.open(target, os.O_RDWR)
# Positive controls demonstrate the fixture is accessible before restriction.
assert os.read(fd, 9) == b"synthetic"
os.lseek(fd, 0, os.SEEK_SET)
assert target.stat().st_size == 9
native = ctypes.CDLL(None, use_errno=True)
native.mmap.restype = ctypes.c_void_p
native.mmap.argtypes = [ctypes.c_void_p, ctypes.c_size_t, ctypes.c_int,
                        ctypes.c_int, ctypes.c_int, ctypes.c_long]
native.mprotect.argtypes = [ctypes.c_void_p, ctypes.c_size_t, ctypes.c_int]
native.munmap.argtypes = [ctypes.c_void_p, ctypes.c_size_t]
failed = ctypes.c_void_p(-1).value
if sys.argv[3] == "full":
    apply_linux_broker_confinement()
else:
    lib, context = _seccomp_context(broker_only=True)
    _checked(_libc().prctl(ctypes.c_int(38), ctypes.c_ulong(1),
                           ctypes.c_ulong(0), ctypes.c_ulong(0), ctypes.c_ulong(0)))
    _checked(lib.seccomp_load(context))
    lib.seccomp_release(context)

def denied(name, operation):
    try:
        operation()
    except PermissionError:
        print(name, "DENIED", flush=True)
        return
    raise SystemExit(2)

denied("open", lambda: os.open(target, os.O_RDONLY))
denied("directory listing", lambda: os.listdir(target.parent))
denied("metadata", lambda: os.stat(target))
denied("readlink", lambda: os.readlink("/proc/self/exe"))
denied("existing descriptor read", lambda: os.read(fd, 1))
denied("existing descriptor write", lambda: os.write(fd, b"x"))
denied("dup", lambda: os.dup(fd))
denied("socket", socket.socket)
denied("fork", os.fork)
denied("exec", lambda: os.execve("/bin/true", ["/bin/true"], {}))
assert native.mmap(None, 4096, mmap.PROT_READ, mmap.MAP_PRIVATE, fd, 0) == failed
assert ctypes.get_errno() == errno.EPERM
print("file mapping DENIED", flush=True)
mapping = native.mmap(None, 4096, mmap.PROT_READ | mmap.PROT_WRITE,
                      mmap.MAP_PRIVATE | mmap.MAP_ANONYMOUS, -1, 0)
assert mapping != failed
assert native.mprotect(mapping, 4096, mmap.PROT_READ | mmap.PROT_EXEC) == -1
assert ctypes.get_errno() == errno.EPERM
print("executable protection DENIED", flush=True)
assert native.munmap(mapping, 4096) == 0
os.close(fd)
frame = CONFINED_PREFIX + bytes(32) + b'{"version":1,"request_id":"12345678-1234-1234-1234-123456789012","operation":"workspace-health"}'
assert len(proof_for_frame(frame)) == 32
print("BROKER_POLICY_OK", flush=True)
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
        self.authority = WorkspaceAuthority()
        self.proposal = self.authority.select(self.workspace)
        self.selection = self.authority.snapshot()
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

    def require_broker_backend(self) -> None:
        try:
            landlock_abi()
            ctypes.CDLL("libseccomp.so.2")
        except (ConfinementUnavailable, OSError):
            if sys.platform == "linux" and os.environ.get("GITHUB_ACTIONS") == "true":
                self.fail("Linux CI must exercise the full broker confinement backend.")
            self.skipTest("Native Linux Landlock prerequisites unavailable.")

    async def test_required_broker_backend_refusal_never_signs(self) -> None:
        frame = CONFINED_PREFIX + bytes(KEY_BYTES) + WorkspaceBroker(
            self.authority, self.proposal).request
        with patch("atlas_core.worker_entry.apply_linux_broker_confinement",
                   side_effect=ConfinementUnavailable("unavailable")), \
                patch("atlas_core.worker_entry.proof_for_frame") as proof:
            with self.assertRaises(ConfinementUnavailable):
                inspect_broker_frame(frame)
            proof.assert_not_called()

    async def test_real_confined_broker_worker(self) -> None:
        self.require_broker_backend()
        result = await supervised_broker_probe(
            self.artifact, self.digest, self.interpreter, self.runtime_digest,
            self.authority, self.proposal, staging_root=self.root, cancelled=lambda: False)
        self.assertTrue(result.readable_directory)
        self.assertEqual(result.platform, "linux")

    def run_broker_denial_fixture(self, mode: str) -> None:
        result = subprocess.run(
            [str(self.interpreter), "-I", "-S", "-B", "-c", _BROKER_DENIAL_FIXTURE,
             str(self.artifact), str(self.outside), mode],
            capture_output=True, timeout=10, check=False)
        self.assertEqual(result.returncode, 0, result.stderr.decode(errors="replace"))
        self.assertEqual(result.stdout.count(b"DENIED"), 12)
        self.assertIn(b"BROKER_POLICY_OK", result.stdout)
        self.assertEqual(self.outside.read_text(), "synthetic")

    async def test_strict_seccomp_denials(self) -> None:
        if sys.platform != "linux":
            self.skipTest("Linux seccomp only.")
        try:
            ctypes.CDLL("libseccomp.so.2")
        except OSError:
            self.skipTest("libseccomp unavailable.")
        self.run_broker_denial_fixture("seccomp")

    async def test_full_broker_kernel_denials(self) -> None:
        self.require_broker_backend()
        self.run_broker_denial_fixture("full")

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
