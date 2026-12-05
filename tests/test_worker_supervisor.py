"""Real subprocess lifecycle, runtime integrity and production-gate tests."""
from __future__ import annotations

import asyncio
import hashlib
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from atlas_core.health_mission import Outcome, WorkerAbort
from atlas_core.registry import host_platform
from atlas_core.worker_package import build_archive, supervised_probe, verify_runtime
from atlas_core.worker_supervisor import _supervise
from atlas_core.workspace_authority import WorkspaceAuthority


class PackagedSupervisorTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self) -> None:
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve()
        self.workspace = self.root / "workspace"
        self.workspace.mkdir()
        self.authority = WorkspaceAuthority()
        self.authority.select(self.workspace)
        self.selection = self.authority.snapshot()
        assert self.selection is not None
        self.artifact = self.root / "worker.pyz"
        self.artifact.write_bytes(build_archive(Path(__file__).resolve().parent.parent))
        self.digest = hashlib.sha256(self.artifact.read_bytes()).hexdigest()
        self.interpreter = Path(sys.executable).resolve()
        with self.interpreter.open("rb") as stream:
            self.runtime_digest = hashlib.file_digest(stream, "sha256").hexdigest()

    async def launch(self, **kwargs):
        options = {"staging_root": self.root, "still_authorized": lambda: True,
                   "cancelled": lambda: False, "require_os_confinement": False}
        options.update(kwargs)
        return await supervised_probe(self.artifact, self.digest, self.interpreter,
                                      self.runtime_digest, self.selection, **options)

    async def test_real_supervised_candidate(self) -> None:
        result = await self.launch()
        self.assertTrue(result.readable_directory)
        self.assertEqual(result.platform, host_platform())

    async def test_unsupported_platform_confined_launch_refused(self) -> None:
        with patch("atlas_core.worker_package.sys.platform", "win32"), \
                patch("atlas_core.worker_package._supervise") as launch:
            with self.assertRaises(WorkerAbort):
                await supervised_probe(self.artifact, self.digest, self.interpreter,
                                       self.runtime_digest, self.selection,
                                       staging_root=self.root, still_authorized=lambda: True,
                                       cancelled=lambda: False)
            launch.assert_not_called()

    async def test_wrong_runtime_digest_prevents_execution(self) -> None:
        self.runtime_digest = "0" * 64
        with patch("atlas_core.worker_package._supervise") as launch:
            with self.assertRaises(WorkerAbort):
                await self.launch()
            launch.assert_not_called()

    async def test_runtime_file_digest_detects_replacement(self) -> None:
        runtime = self.root / "runtime-test"
        runtime.write_bytes(b"expected test bytes")
        digest = hashlib.sha256(runtime.read_bytes()).hexdigest()
        verify_runtime(runtime, digest)
        runtime.write_bytes(b"changed test bytes")
        with self.assertRaises(ValueError):
            verify_runtime(runtime, digest)

    async def test_cancelled_or_revoked_before_launch(self) -> None:
        with patch("atlas_core.worker_package._supervise") as launch:
            with self.assertRaises(WorkerAbort) as cancelled:
                await self.launch(cancelled=lambda: True)
            self.assertEqual(cancelled.exception.outcome, Outcome.CANCELLED)
            with self.assertRaises(WorkerAbort) as denied:
                await self.launch(still_authorized=lambda: False)
            self.assertEqual(denied.exception.outcome, Outcome.DENIED)
            launch.assert_not_called()


class TransportLifecycleTests(unittest.IsolatedAsyncioTestCase):
    """Synthetic test-only subprocesses exercise the transport, not dispatch."""
    def setUp(self) -> None:
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve()
        self.processes: list[asyncio.subprocess.Process] = []

    async def transport(self, code: str, **kwargs):
        real_spawn = asyncio.create_subprocess_exec

        async def capture(*args, **options):
            process = await real_spawn(*args, **options)
            self.processes.append(process)
            return process

        options = {"cwd": self.root, "env": {},
                   "timeout_seconds": 5.0, "still_authorized": lambda: True,
                   "cancelled": lambda: False}
        # The test fixture needs Windows runtime environment variables.
        if sys.platform == "win32":
            import os
            options["env"] = {k: os.environ[k] for k in ("SystemRoot", "WINDIR")
                              if k in os.environ}
        options.update(kwargs)
        with patch("atlas_core.worker_supervisor.asyncio.create_subprocess_exec", capture):
            return await _supervise([str(Path(sys.executable).resolve()), "-I", "-S",
                                     "-B", "-c", "import sys; sys.stdin.buffer.read(); " + code],
                                    b"{}", **options)

    def assert_reaped(self) -> None:
        self.assertEqual(len(self.processes), 1)
        self.assertIsNotNone(self.processes[0].returncode)

    @unittest.skipUnless(sys.platform == "win32", "requires native Windows")
    async def test_job_assignment_failure_reaps_child_without_request(self) -> None:
        with patch("atlas_core.worker_supervisor.WindowsJob") as job, \
                patch("atlas_core.worker_supervisor._send_request") as send:
            job.return_value.assign.side_effect = OSError("assignment rejected")
            with self.assertRaises(WorkerAbort) as raised:
                await self.transport("raise SystemExit(0)")
            self.assertEqual(raised.exception.reason, "worker_failed")
            send.assert_not_called()
            job.return_value.close.assert_called_once()
        self.assert_reaped()

    async def test_real_hung_worker_times_out_and_is_reaped(self) -> None:
        with self.assertRaises(WorkerAbort) as raised:
            await self.transport("import time; time.sleep(30)", timeout_seconds=0.15)
        self.assertEqual(raised.exception.reason, "worker_timeout")
        self.assert_reaped()

    async def test_live_revocation_stops_child(self) -> None:
        async def revoke() -> None:
            while not self.processes:
                await asyncio.sleep(0.005)
            revoked.set()

        revoked = asyncio.Event()
        task = asyncio.create_task(revoke())
        with self.assertRaises(WorkerAbort) as raised:
            await self.transport("import time; time.sleep(30)",
                                 still_authorized=lambda: not revoked.is_set())
        await task
        self.assertEqual(raised.exception.reason, "selection_changed")
        self.assert_reaped()

    async def test_live_cancellation_stops_child(self) -> None:
        cancelled = asyncio.Event()

        async def cancel() -> None:
            while not self.processes:
                await asyncio.sleep(0.005)
            cancelled.set()

        task = asyncio.create_task(cancel())
        with self.assertRaises(WorkerAbort) as raised:
            await self.transport("import time; time.sleep(30)", cancelled=cancelled.is_set)
        await task
        self.assertEqual(raised.exception.outcome, Outcome.CANCELLED)
        self.assert_reaped()

    async def test_external_async_cancellation_reaps_child(self) -> None:
        task = asyncio.create_task(self.transport("import time; time.sleep(30)"))
        async with asyncio.timeout(5):
            while not self.processes:
                await asyncio.sleep(0.005)
        task.cancel()
        with self.assertRaises(asyncio.CancelledError):
            await task
        self.assert_reaped()

    async def test_oversized_stdout_is_rejected_while_child_running(self) -> None:
        with self.assertRaises(WorkerAbort) as raised:
            await self.transport("import sys,time; sys.stdout.write('x'*100000); "
                                 "sys.stdout.flush(); time.sleep(30)")
        self.assertEqual(raised.exception.reason, "worker_failed")
        self.assert_reaped()

    async def test_success_message_without_exit_cannot_complete(self) -> None:
        code = ("import time; print(" + repr('{"status":"ok","platform":"'+host_platform()+'"}')
                + ", flush=True); time.sleep(30)")
        with self.assertRaises(WorkerAbort) as raised:
            await self.transport(code, timeout_seconds=0.2)
        self.assertEqual(raised.exception.reason, "worker_timeout")
        self.assert_reaped()

    async def test_valid_content_nonzero_exit_cannot_complete(self) -> None:
        code = "print(" + repr('{"status":"ok","platform":"'+host_platform()+'"}') + "); raise SystemExit(1)"
        with self.assertRaises(WorkerAbort):
            await self.transport(code)
        self.assert_reaped()


if __name__ == "__main__":
    unittest.main()
