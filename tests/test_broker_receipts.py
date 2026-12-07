"""Persistent broker authorization acceptance; all data is synthetic."""
from __future__ import annotations

import ctypes
from concurrent.futures import ThreadPoolExecutor
import hashlib
import multiprocessing
import os
import sqlite3
import sys
import tempfile
import unittest
from contextlib import closing
from dataclasses import replace
from pathlib import Path
from unittest.mock import patch
from uuid import UUID

from atlas_core.cause_kernel import Proposal
from atlas_core.health_mission import Outcome, ReceiptError, ReplayError, WorkerAbort
from atlas_core.linux_confinement import ConfinementUnavailable, landlock_abi
from atlas_core.mission_host import MissionHost
from atlas_core.registry import HealthResult, host_platform
from atlas_core.worker_package import build_archive


def _crash_after_dispatch_reservation(data: Path, workspace: Path) -> None:
    """A real host process terminates at the reserved-before-worker boundary."""
    with MissionHost(data) as host:
        request = host.select_workspace(workspace)

        async def interrupt(*_args: object, **_kwargs: object) -> HealthResult:
            os._exit(23)

        with patch("atlas_core.worker_package.supervised_broker_probe", side_effect=interrupt):
            host.run_linux_broker_diagnostic(
                request, archive=data / "unused.pyz", archive_sha256="0" * 64,
                interpreter=Path(sys.executable), runtime_sha256="0" * 64)


class BrokerReceiptTests(unittest.TestCase):
    def setUp(self) -> None:
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve()
        self.data = self.root / "host-data"
        self.data.mkdir()
        self.workspace = self.root / "private-workspace"
        self.workspace.mkdir()
        self.note = self.workspace / "private.md"
        self.note.write_text("synthetic secret document", encoding="utf-8")
        self.archive = self.root / "worker.pyz"
        self.archive.write_bytes(build_archive(Path(__file__).resolve().parent.parent))
        self.interpreter = Path(sys.executable).resolve()
        with self.interpreter.open("rb") as stream:
            self.runtime_sha = hashlib.file_digest(stream, "sha256").hexdigest()

    def rows(self) -> list[tuple]:
        with closing(sqlite3.connect(self.data / "health-host.sqlite3")) as conn:
            return conn.execute("SELECT * FROM health_receipts ORDER BY rowid").fetchall()

    def run_broker(self, host: MissionHost, request: Proposal, **options):
        return host.run_linux_broker_diagnostic(
            request, archive=self.archive,
            archive_sha256=hashlib.sha256(self.archive.read_bytes()).hexdigest(),
            interpreter=self.interpreter, runtime_sha256=self.runtime_sha, **options)

    def test_reservation_precedes_dispatch_and_replay_refuses_new_scope(self) -> None:
        with MissionHost(self.data) as host:
            request = host.select_workspace(self.workspace)

            async def inspect(*_args, **kwargs):
                self.assertEqual(self.rows()[0][4:], ("pending", "reserved", None))
                self.assertIs(kwargs["require_os_confinement"], True)
                self.assertEqual(kwargs["staging_root"], self.data)
                return HealthResult(True, host_platform())

            with patch("atlas_core.worker_package.supervised_broker_probe", side_effect=inspect) as worker:
                receipt = self.run_broker(host, request)
                self.assertEqual(receipt.outcome, Outcome.COMPLETE)
                with self.assertRaises(ReplayError):
                    self.run_broker(host, request)
                worker.assert_called_once()

        previous = self.rows()
        with MissionHost(self.data) as host:
            fresh = host.select_workspace(self.workspace)
            copied_id = replace(fresh, request_id=request.request_id)
            # Even a new authorized scope cannot reuse a consumed ID.
            with patch("atlas_core.worker_package.supervised_broker_probe") as worker:
                with self.assertRaises(ReplayError):
                    self.run_broker(host, copied_id)
                worker.assert_not_called()
        self.assertEqual(self.rows(), previous)
        self.assertNotIn(str(self.workspace), repr(previous))

    def test_concurrent_dispatch_and_cross_backend_replay_refused(self) -> None:
        with MissionHost(self.data) as host:
            request = host.select_workspace(self.workspace)

            def attempt() -> Outcome | str:
                try:
                    return self.run_broker(host, request).outcome
                except ReplayError:
                    return "replay"

            with patch("atlas_core.worker_package.supervised_broker_probe",
                       return_value=HealthResult(True, host_platform())) as worker:
                with ThreadPoolExecutor(max_workers=2) as pool:
                    outcomes = list(pool.map(lambda _: attempt(), range(2)))
                self.assertCountEqual(outcomes, [Outcome.COMPLETE, "replay"])
                worker.assert_called_once()
            with patch("atlas_core.windows_native_launcher.run_embedded_broker_diagnostic") as worker:
                with self.assertRaises(ReplayError):
                    host.run_windows_broker_diagnostic(
                        request, root=self.root, manifest=b"", signature=b"",
                        trusted_public_key=b"", expected_release=12)
                worker.assert_not_called()
        self.assertEqual(len(self.rows()), 1)

    def test_reservation_failure_and_denial_prevent_worker_launch(self) -> None:
        with MissionHost(self.data) as host:
            request = host.select_workspace(self.workspace)
            with patch.object(host._ledger, "reserve", side_effect=ReceiptError("unavailable")), \
                    patch("atlas_core.worker_package.supervised_broker_probe") as worker:
                with self.assertRaises(ReceiptError):
                    self.run_broker(host, request)
                worker.assert_not_called()
            self.assertEqual(self.rows(), [])
            host.revoke()
            with patch("atlas_core.worker_package.supervised_broker_probe") as worker:
                self.assertEqual(self.run_broker(host, request).outcome, Outcome.DENIED)
                worker.assert_not_called()
            self.assertEqual(self.rows()[0][4:], ("denied", "revoked", None))

    def test_post_proof_revocation_is_recorded_without_result(self) -> None:
        with MissionHost(self.data) as host:
            request = host.select_workspace(self.workspace)

            async def revoke(*_args, **_kwargs):
                host.revoke()
                return HealthResult(True, host_platform())

            with patch("atlas_core.worker_package.supervised_broker_probe", side_effect=revoke):
                receipt = self.run_broker(host, request)
            self.assertEqual(receipt.outcome, Outcome.DENIED)
            self.assertIsNone(receipt.health)
            self.assertEqual(self.rows()[0][4:], ("denied", "selection_changed", None))

    def test_worker_timeout_and_cancellation_are_content_free(self) -> None:
        with MissionHost(self.data) as host:
            request = host.select_workspace(self.workspace)
            with patch("atlas_core.worker_package.supervised_broker_probe",
                       side_effect=WorkerAbort(Outcome.FAILED, "worker_timeout")):
                self.assertEqual(self.run_broker(host, request).reason, "worker_timeout")
            with patch("atlas_core.worker_package.supervised_broker_probe") as worker:
                self.assertEqual(self.run_broker(host, host.request(),
                                                cancelled=lambda: True).outcome, Outcome.CANCELLED)
                worker.assert_not_called()
        self.assertEqual([row[4:] for row in self.rows()],
                         [("failed", "worker_timeout", None), ("cancelled", "cancelled", None)])

    def test_receipt_commit_failure_never_returns_success(self) -> None:
        with MissionHost(self.data) as host:
            request = host.select_workspace(self.workspace)
            with patch("atlas_core.worker_package.supervised_broker_probe",
                       return_value=HealthResult(True, host_platform())), \
                    patch.object(host._ledger, "finish", side_effect=ReceiptError("unavailable")):
                with self.assertRaises(ReceiptError):
                    self.run_broker(host, request)
            self.assertEqual(self.rows()[0][4:], ("pending", "reserved", None))
        with MissionHost(self.data) as host:
            self.assertEqual(host.recovered_count, 1)
            with self.assertRaises(ReplayError):
                self.run_broker(host, request)
        self.assertEqual(self.rows()[0][4:], ("failed", "interrupted", None))

    def test_abrupt_owner_exit_after_reservation_never_replays(self) -> None:
        child = multiprocessing.get_context("spawn").Process(
            target=_crash_after_dispatch_reservation, args=(self.data, self.workspace))
        child.start()
        try:
            child.join(15)
            self.assertFalse(child.is_alive())
            self.assertEqual(child.exitcode, 23)
            row = self.rows()[0]
            self.assertEqual(row[4:], ("pending", "reserved", None))
            with MissionHost(self.data) as recovered:
                self.assertEqual(recovered.recovered_count, 1)
                request = replace(recovered.select_workspace(self.workspace),
                                  request_id=UUID(row[0]))
                with patch("atlas_core.worker_package.supervised_broker_probe") as worker:
                    with self.assertRaises(ReplayError):
                        self.run_broker(recovered, request)
                    worker.assert_not_called()
            self.assertEqual(self.rows()[0][4:], ("failed", "interrupted", None))
        finally:
            if child.is_alive():
                child.kill()
                child.join(5)
            child.close()

    def test_real_linux_worker_with_receipt_and_no_secrets(self) -> None:
        try:
            landlock_abi()
            ctypes.CDLL("libseccomp.so.2")
        except (ConfinementUnavailable, OSError):
            if sys.platform == "linux" and os.environ.get("GITHUB_ACTIONS") == "true":
                self.fail("Linux CI must exercise the real ledger-backed worker.")
            self.skipTest("Linux confinement unavailable.")
        key = b"synthetic-session-key-32-bytes!!"
        self.assertEqual(len(key), 32)
        with MissionHost(self.data) as host:
            request = host.select_workspace(self.workspace)
            with patch("atlas_core.worker_package.secrets.token_bytes", return_value=key):
                receipt = self.run_broker(host, request)
            self.assertEqual(receipt.outcome, Outcome.COMPLETE)
            self.assertEqual(receipt.health.platform, "linux")
            with self.assertRaises(ReplayError):
                self.run_broker(host, request)
        raw = (self.data / "health-host.sqlite3").read_bytes()
        for private in (key, key.hex().encode(), str(self.workspace).encode(),
                        b"synthetic secret document"):
            self.assertNotIn(private, raw)
        self.assertEqual(self.note.read_text(encoding="utf-8"), "synthetic secret document")


if __name__ == "__main__":
    unittest.main()
