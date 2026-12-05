"""Isolated integration tests: authorization, receipts, replay and failure."""
from __future__ import annotations

import sqlite3
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from dataclasses import replace
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

from atlas_core.cause_kernel import Proposal, ScopeGrant
from atlas_core.health_mission import (
    MissionError, Outcome, Receipt, ReceiptError, ReceiptLedger, ReplayError,
    WorkspaceSelection, run_health_mission,
)
from atlas_core.registry import HealthResult, host_platform


class HealthMissionTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.workspace = self.root / "private-workspace"
        self.workspace.mkdir()
        self.note = self.workspace / "private-note.md"
        self.note.write_text("private content", encoding="utf-8")
        self.ledger_path = self.root / "receipts.sqlite3"
        self.ledger = ReceiptLedger(self.ledger_path)
        self.proposal = Proposal(uuid4(), uuid4(), 1)
        self.selected = WorkspaceSelection(
            ScopeGrant(self.proposal.scope_id, 1, True), self.workspace
        )

    def row(self) -> tuple:
        with closing(sqlite3.connect(self.ledger_path)) as conn:
            return conn.execute("SELECT * FROM health_receipts").fetchone()

    def run_mission(self, **kwargs):
        return run_health_mission(self.proposal, lambda: self.selected, self.ledger, **kwargs)

    def test_success_preserves_workspace_and_persists_receipt(self) -> None:
        receipt = self.run_mission()
        self.assertEqual(receipt.outcome, Outcome.COMPLETE)
        self.assertEqual(receipt.health, HealthResult(True, host_platform()))
        self.assertEqual(self.row()[4:], ("complete", "inspection_complete", host_platform()))
        self.assertEqual(list(self.workspace.iterdir()), [self.note])
        self.assertEqual(self.note.read_text(encoding="utf-8"), "private content")
        self.assertNotIn(str(self.workspace), repr(self.row()))
        self.assertNotIn("private content", repr(self.row()))

    def test_scope_denial_does_not_dispatch(self) -> None:
        self.selected = replace(self.selected, grant=replace(self.selected.grant, scope_id=uuid4()))
        with patch("atlas_core.health_mission.run_inspection") as worker:
            result = self.run_mission()
            worker.assert_not_called()
        self.assertEqual(result.reason, "scope_mismatch")
        self.assertEqual(self.row()[4], "denied")

    def test_stale_revision_and_revocation(self) -> None:
        self.selected = replace(self.selected, grant=replace(self.selected.grant, generation=2))
        with patch("atlas_core.health_mission.run_inspection") as worker:
            self.assertEqual(self.run_mission().reason, "stale_grant")
            worker.assert_not_called()

    def test_selection_change_before_dispatch(self) -> None:
        revoked = replace(self.selected, grant=replace(self.selected.grant, active=False))
        with patch("atlas_core.health_mission.run_inspection") as worker:
            selections = iter((self.selected, revoked))
            receipt = run_health_mission(self.proposal, lambda: next(selections), self.ledger)
            worker.assert_not_called()
        self.assertEqual(receipt.reason, "selection_changed")

    def test_selection_change_after_dispatch_suppresses_result(self) -> None:
        selections = iter((self.selected, self.selected, None))
        receipt = run_health_mission(self.proposal, lambda: next(selections), self.ledger)
        self.assertEqual(receipt.outcome, Outcome.DENIED)
        self.assertIsNone(receipt.health)

    def test_cancel_before_dispatch(self) -> None:
        with patch("atlas_core.health_mission.run_inspection") as worker:
            self.assertEqual(self.run_mission(cancelled=lambda: True).outcome, Outcome.CANCELLED)
            worker.assert_not_called()

    def test_cancel_after_dispatch(self) -> None:
        states = iter((False, False, True))
        receipt = self.run_mission(cancelled=lambda: next(states))
        self.assertEqual(receipt.outcome, Outcome.CANCELLED)
        self.assertIsNone(receipt.health)

    def test_missing_workspace_records_generic_failure(self) -> None:
        self.selected = replace(self.selected, path=self.root / "missing")
        receipt = self.run_mission()
        self.assertEqual(receipt.outcome, Outcome.FAILED)
        self.assertEqual(receipt.reason, "inspection_failed")
        self.assertNotIn(str(self.root), repr(self.row()))

    def test_replay_after_reopen_does_not_dispatch(self) -> None:
        self.run_mission()
        reopened = ReceiptLedger(self.ledger_path)
        with patch("atlas_core.health_mission.run_inspection") as worker:
            with self.assertRaises(ReplayError):
                run_health_mission(self.proposal, lambda: self.selected, reopened)
            worker.assert_not_called()

    def test_two_concurrent_reservations_only_one_executes(self) -> None:
        def attempt():
            try:
                return self.run_mission().outcome
            except ReplayError:
                return "replay"
        with ThreadPoolExecutor(max_workers=2) as pool:
            outcomes = list(pool.map(lambda _: attempt(), range(2)))
        self.assertCountEqual(outcomes, [Outcome.COMPLETE, "replay"])

    def test_reservation_failure_blocks_execution(self) -> None:
        with patch.object(self.ledger, "reserve", side_effect=ReceiptError("failed")):
            with patch("atlas_core.health_mission.run_inspection") as worker:
                with self.assertRaises(ReceiptError):
                    self.run_mission()
                worker.assert_not_called()

    def test_finalization_failure_suppresses_result_and_prevents_replay(self) -> None:
        with patch.object(self.ledger, "finish", side_effect=ReceiptError("failed")):
            with self.assertRaises(ReceiptError):
                self.run_mission()
        self.assertEqual(self.row()[4], "pending")
        with self.assertRaises(ReplayError):
            self.run_mission()

    def test_invalid_request_id_is_not_persisted(self) -> None:
        self.proposal = replace(self.proposal, request_id="secret value")
        with self.assertRaises(MissionError):
            self.run_mission()
        self.assertIsNone(self.row())

    def test_malformed_scope_neither_runs_nor_leaks(self) -> None:
        self.proposal = replace(self.proposal, scope_id="secret value")
        with patch("atlas_core.health_mission.run_inspection") as worker:
            self.assertEqual(self.run_mission().reason, "invalid_request")
            worker.assert_not_called()
        self.assertIsNone(self.row()[1])

    def test_ledger_rejects_arbitrary_reason_content(self) -> None:
        self.ledger.reserve(self.proposal)
        fabricated = Receipt(self.proposal.request_id, Outcome.FAILED, "secret value")
        with self.assertRaises(ReceiptError):
            self.ledger.finish(fabricated)
        self.assertEqual(self.row()[4], "pending")
        self.assertNotIn("secret value", repr(self.row()))

    def test_ledger_rejects_completion_without_evidence(self) -> None:
        self.ledger.reserve(self.proposal)
        fabricated = Receipt(self.proposal.request_id, Outcome.COMPLETE, "inspection_complete")
        with self.assertRaises(ReceiptError):
            self.ledger.finish(fabricated)
        self.assertEqual(self.row()[4], "pending")

    def test_host_failure_is_recorded_without_exception_contents(self) -> None:
        def failing_selection():
            raise RuntimeError("secret value")
        receipt = run_health_mission(self.proposal, failing_selection, self.ledger)
        self.assertEqual(receipt.reason, "host_failure")
        self.assertNotIn("secret value", repr(self.row()))


if __name__ == "__main__":
    unittest.main()
