"""One-shot broker acceptance using synthetic workspaces only."""
from __future__ import annotations

import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from atlas_core.cause_kernel import Proposal
from atlas_core.health_mission import Outcome, WorkerAbort
from atlas_core.registry import host_platform
from atlas_core.workspace_authority import WorkspaceAuthority
from atlas_core.workspace_broker import WorkspaceBroker


class WorkspaceBrokerTests(unittest.TestCase):
    def setUp(self) -> None:
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name).resolve()
        self.workspace = self.root / "private-workspace-name"
        self.workspace.mkdir()
        self.secret = self.workspace / "private-document.txt"
        self.secret.write_text("synthetic-secret", encoding="utf-8")
        self.authority = WorkspaceAuthority()
        self.proposal = self.authority.select(self.workspace)

    def broker(self, **kwargs) -> WorkspaceBroker:
        return WorkspaceBroker(self.authority, self.proposal, **kwargs)

    def test_path_free_request_and_result(self) -> None:
        broker = self.broker()
        self.assertEqual(set(json.loads(broker.request)),
                         {"version", "request_id", "operation"})
        response = broker.respond(broker.request)
        self.assertEqual(json.loads(response), {"status": "ok", "platform": host_platform()})
        self.assertNotIn(b"private", broker.request + response)
        self.assertEqual(self.secret.read_text(encoding="utf-8"), "synthetic-secret")

    def test_injected_path_and_unsupported_operation_fail_before_io(self) -> None:
        for raw in (
            b'{"version":1,"path":"outside"}',
            b'{"version":1,"operation":"read-file"}',
            b"x" * 257,
        ):
            broker = self.broker()
            with patch("atlas_core.workspace_broker.probe_directory") as probe:
                with self.assertRaises(WorkerAbort):
                    broker.respond(raw)
                probe.assert_not_called()
                with self.assertRaises(WorkerAbort):
                    broker.respond(broker.request)

    def test_replay_rejected(self) -> None:
        broker = self.broker()
        broker.respond(broker.request)
        with self.assertRaises(WorkerAbort):
            broker.respond(broker.request)

    def test_other_request_rejected(self) -> None:
        broker = self.broker()
        other = WorkspaceBroker(self.authority, self.authority.request())
        with self.assertRaises(WorkerAbort):
            broker.respond(other.request)

    def test_revocation_before_request_prevents_io(self) -> None:
        broker = self.broker()
        self.authority.revoke()
        with patch("atlas_core.workspace_broker.probe_directory") as probe:
            with self.assertRaises(WorkerAbort) as failure:
                broker.respond(broker.request)
            self.assertEqual(failure.exception.outcome, Outcome.DENIED)
            probe.assert_not_called()

    def test_revocation_during_inspection_suppresses_result(self) -> None:
        broker = self.broker()
        with patch("atlas_core.workspace_broker.probe_directory",
                   side_effect=lambda *_: self.authority.revoke()):
            with self.assertRaises(WorkerAbort) as failure:
                broker.respond(broker.request)
        self.assertEqual(failure.exception.outcome, Outcome.DENIED)

    def test_reselection_during_inspection_suppresses_result(self) -> None:
        broker = self.broker()
        other = self.root / "other"
        other.mkdir()
        with patch("atlas_core.workspace_broker.probe_directory",
                   side_effect=lambda *_: self.authority.select(other)):
            with self.assertRaises(WorkerAbort) as failure:
                broker.respond(broker.request)
        self.assertEqual(failure.exception.outcome, Outcome.DENIED)

    def test_cancelled_before_or_during_probe(self) -> None:
        active = False

        def cancelled() -> bool:
            return active

        broker = self.broker(cancelled=cancelled)

        def cancel(*_args: object) -> None:
            nonlocal active
            active = True

        with patch("atlas_core.workspace_broker.probe_directory", side_effect=cancel):
            with self.assertRaises(WorkerAbort) as failure:
                broker.respond(broker.request)
        self.assertEqual(failure.exception.outcome, Outcome.CANCELLED)
        with self.assertRaises(WorkerAbort):
            self.broker(cancelled=cancelled)

    def test_expiry_at_deadline_prevents_io_and_consumes_broker(self) -> None:
        clock = "atlas_core.workspace_broker.time.monotonic_ns"
        with patch(clock, return_value=100) as now:
            broker = self.broker()
            now.return_value = 5_000_000_100
            with patch("atlas_core.workspace_broker.probe_directory") as probe:
                with self.assertRaises(WorkerAbort) as failure:
                    broker.respond(broker.request)
                self.assertEqual(failure.exception.reason, "worker_timeout")
                probe.assert_not_called()
                with self.assertRaises(WorkerAbort):
                    broker.respond(broker.request)

    def test_expiry_during_probe_suppresses_response(self) -> None:
        with patch("atlas_core.workspace_broker.time.monotonic_ns", return_value=0) as now:
            broker = self.broker()

            def expire(*_args: object) -> None:
                now.return_value = 5_000_000_000

            with patch("atlas_core.workspace_broker.probe_directory", side_effect=expire):
                with self.assertRaises(WorkerAbort) as failure:
                    broker.respond(broker.request)
                self.assertEqual(failure.exception.reason, "worker_timeout")
            # A fresh, host-issued request still works without reselecting.
            fresh = WorkspaceBroker(self.authority, self.authority.request())
            self.assertEqual(json.loads(fresh.respond(fresh.request))["status"], "ok")

    def test_replaced_directory_rejected(self) -> None:
        broker = self.broker()
        self.workspace.rename(self.root / "old")
        self.workspace.mkdir()
        with self.assertRaises(WorkerAbort) as failure:
            broker.respond(broker.request)
        self.assertEqual(failure.exception.outcome, Outcome.FAILED)

    def test_unapproved_operation_cannot_construct_broker(self) -> None:
        proposal = Proposal(self.proposal.request_id, self.proposal.scope_id,
                            self.proposal.generation, "read-file")
        with self.assertRaises(WorkerAbort):
            WorkspaceBroker(self.authority, proposal)


if __name__ == "__main__":
    unittest.main()
