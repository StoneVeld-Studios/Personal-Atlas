"""Host authority, process lifecycle and crash-recovery integration tests."""
from __future__ import annotations

import multiprocessing
import os
import sqlite3
import tempfile
import unittest
from contextlib import closing
from dataclasses import replace
from pathlib import Path
from uuid import uuid4

from atlas_core.cause_kernel import Proposal
from atlas_core.health_mission import MissionError, Outcome, ReceiptLedger, ReplayError, WorkerAbort
from atlas_core.isolated_worker import _decode_response
from atlas_core.mission_host import HostBusy, MissionHost
from atlas_core.registry import host_platform
from atlas_core.workspace_authority import SelectionError, WorkspaceAuthority


def _crashed_owner(data: Path, request: Proposal) -> None:
    # Test fixture only: leave a real committed pending reservation and exit
    # without calling close(), so the OS must release the owner lease.
    host = MissionHost(data)
    host._ledger.reserve(request)
    os._exit(0)


class MissionHostTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name).resolve()
        self.data = self.root / "host-data"
        self.data.mkdir()
        self.workspace = self.root / "workspace"
        self.workspace.mkdir()
        self.note = self.workspace / "note.md"
        self.note.write_text("private note", encoding="utf-8")

    def rows(self) -> list[tuple]:
        with closing(sqlite3.connect(self.data / "health-host.sqlite3")) as conn:
            return conn.execute("SELECT * FROM health_receipts ORDER BY rowid").fetchall()

    def test_real_child_receipt_and_no_workspace_modification(self) -> None:
        with MissionHost(self.data) as host:
            receipt = host.run(host.select_workspace(self.workspace))
            self.assertEqual(receipt.outcome, Outcome.COMPLETE)
            self.assertEqual(receipt.health.platform, host_platform())
            self.assertEqual(self.rows()[0][4:], ("complete", "inspection_complete", host_platform()))
        self.assertEqual(list(self.workspace.iterdir()), [self.note])
        self.assertEqual(self.note.read_text(encoding="utf-8"), "private note")
        self.assertNotIn(str(self.workspace), repr(self.rows()))

    def test_hard_child_timeout_is_recorded_and_child_is_reaped(self) -> None:
        before = {p.pid for p in multiprocessing.active_children()}
        with MissionHost(self.data) as host:
            receipt = host.run(host.select_workspace(self.workspace), timeout_seconds=0.001)
            self.assertEqual(receipt.outcome, Outcome.FAILED)
            self.assertEqual(receipt.reason, "worker_timeout")
            self.assertIsNone(receipt.health)
            self.assertEqual(self.rows()[0][5], "worker_timeout")
        self.assertEqual({p.pid for p in multiprocessing.active_children()}, before)

    def test_invalid_timeout_fails_closed(self) -> None:
        with MissionHost(self.data) as host:
            for timeout in (True, float("nan"), float("inf"), 0, 31):
                proposal = host.select_workspace(self.workspace)
                receipt = host.run(proposal, timeout_seconds=timeout)
                self.assertEqual(receipt.reason, "worker_failed")

    def test_revocation_during_polling_stops_child(self) -> None:
        before = {p.pid for p in multiprocessing.active_children()}
        with MissionHost(self.data) as host:
            request = host.select_workspace(self.workspace)
            calls = 0

            def revoke_during_poll() -> bool:
                nonlocal calls
                calls += 1
                if calls == 3:
                    host.revoke()
                return False

            receipt = host.run(request, cancelled=revoke_during_poll)
            self.assertEqual(receipt.reason, "selection_changed")
            self.assertIsNone(receipt.health)
        self.assertEqual({p.pid for p in multiprocessing.active_children()}, before)

    def test_cancel_during_polling_stops_child(self) -> None:
        before = {p.pid for p in multiprocessing.active_children()}
        with MissionHost(self.data) as host:
            request = host.select_workspace(self.workspace)
            calls = 0

            def cancel_during_poll() -> bool:
                nonlocal calls
                calls += 1
                return calls >= 3

            receipt = host.run(request, cancelled=cancel_during_poll)
            self.assertEqual(receipt.outcome, Outcome.CANCELLED)
            self.assertIsNone(receipt.health)
        self.assertEqual({p.pid for p in multiprocessing.active_children()}, before)

    def test_replaced_directory_fails_without_delivering_result(self) -> None:
        with MissionHost(self.data) as host:
            request = host.select_workspace(self.workspace)
            self.workspace.rename(self.root / "old-workspace")
            self.workspace.mkdir()
            result = host.run(request)
            self.assertEqual(result.outcome, Outcome.FAILED)
            self.assertIsNone(result.health)

    def test_old_scope_cannot_target_new_selection(self) -> None:
        with MissionHost(self.data) as host:
            old_request = host.select_workspace(self.workspace)
            host.select_workspace(self.workspace)
            self.assertEqual(host.run(old_request).reason, "scope_mismatch")

    def test_revoke_before_dispatch(self) -> None:
        with MissionHost(self.data) as host:
            request = host.select_workspace(self.workspace)
            host.revoke()
            self.assertEqual(host.run(request).reason, "revoked")
            with self.assertRaises(SelectionError):
                host.request()

    def test_repeated_request_must_have_new_id(self) -> None:
        with MissionHost(self.data) as host:
            request = host.select_workspace(self.workspace)
            another = host.request()
            self.assertEqual(another.scope_id, request.scope_id)
            self.assertNotEqual(another.request_id, request.request_id)

    def test_exclusive_host_lease(self) -> None:
        with MissionHost(self.data):
            with self.assertRaises(HostBusy):
                MissionHost(self.data)
        with MissionHost(self.data) as resumed:
            self.assertEqual(resumed.recovered_count, 0)

    def test_pending_recovered_without_replay_or_fabricated_success(self) -> None:
        # Simulate a committed reservation left by a previous crashed owner.
        request = Proposal(uuid4(), uuid4(), 1)
        ReceiptLedger(self.data / "health-host.sqlite3").reserve(request)
        with MissionHost(self.data) as host:
            self.assertEqual(host.recovered_count, 1)
            self.assertEqual(self.rows()[0][4:], ("failed", "interrupted", None))
            with self.assertRaises(ReplayError):
                host.run(request)
        with MissionHost(self.data) as resumed:
            self.assertEqual(resumed.recovered_count, 0)

    def test_abrupt_owner_exit_releases_lease_and_recovers(self) -> None:
        request = Proposal(uuid4(), uuid4(), 1)
        child = multiprocessing.get_context("spawn").Process(
            target=_crashed_owner, args=(self.data, request)
        )
        child.start()
        try:
            child.join(10)
            self.assertFalse(child.is_alive(), "Crash fixture did not exit.")
            self.assertEqual(child.exitcode, 0)
            with MissionHost(self.data) as host:
                self.assertEqual(host.recovered_count, 1)
                self.assertEqual(self.rows()[0][4:6], ("failed", "interrupted"))
        finally:
            if child.is_alive():
                child.kill()
                child.join()
            child.close()

    def test_recovery_does_not_alter_completed_receipts(self) -> None:
        with MissionHost(self.data) as host:
            host.run(host.select_workspace(self.workspace))
        previous = self.rows()
        with MissionHost(self.data) as host:
            self.assertEqual(host.recovered_count, 0)
            self.assertEqual(self.rows(), previous)

    def test_data_directory_cannot_be_inspected(self) -> None:
        with MissionHost(self.data) as host:
            nested = self.data / "private"
            nested.mkdir()
            for path in (self.root, self.data, nested):
                with self.assertRaises(SelectionError):
                    host.select_workspace(path)

    def test_closed_host_cannot_issue_or_run(self) -> None:
        with MissionHost(self.data) as host:
            request = host.select_workspace(self.workspace)
        with self.assertRaises(MissionError):
            host.run(request)
        with self.assertRaises(MissionError):
            host.request()

    def test_linked_path_components_rejected(self) -> None:
        link = self.root / "linked"
        try:
            link.symlink_to(self.workspace, target_is_directory=True)
        except OSError:
            self.skipTest("Symlink creation is unavailable.")
        (self.workspace / "nested").mkdir()
        authority = WorkspaceAuthority()
        with self.assertRaises(SelectionError):
            authority.select(link)
        with self.assertRaises(SelectionError):
            authority.select(link / "nested")

    def test_relative_missing_and_file_paths_rejected(self) -> None:
        authority = WorkspaceAuthority()
        for path in (Path("."), self.root / "missing", self.note):
            with self.subTest(path=path), self.assertRaises(SelectionError):
                authority.select(path)

    def test_unknown_response_or_extra_fields_rejected(self) -> None:
        for raw in (b"not JSON", b'{"status":"failed"}',
                    b'{"status":"ok","platform":"invalid"}',
                    b'{"status":"ok","platform":"linux","secret":"content"}',
                    b'{"status":"ok","status":"ok","platform":"linux"}',
                    b" " * 257):
            with self.subTest(raw=raw), self.assertRaises(WorkerAbort):
                _decode_response(raw)


if __name__ == "__main__":
    unittest.main()
