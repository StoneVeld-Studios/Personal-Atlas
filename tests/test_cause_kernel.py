"""Determinism and fail-closed contract tests for Cause."""
from __future__ import annotations

import unittest
from dataclasses import replace
from uuid import uuid4

from atlas_core.cause_kernel import DecisionState, Proposal, Reason, ScopeGrant, evaluate


class CauseKernelTests(unittest.TestCase):
    def setUp(self) -> None:
        self.proposal = Proposal(uuid4(), uuid4(), 1)
        self.grant = ScopeGrant(self.proposal.scope_id, 1, True)

    def test_same_facts_same_decision(self) -> None:
        first = evaluate(self.proposal, self.grant)
        self.assertEqual(first.state, DecisionState.ALLOW)
        self.assertEqual(first, evaluate(self.proposal, self.grant))

    def test_missing_scope_stale_revoked_and_write_are_denied(self) -> None:
        cases = (
            (self.proposal, None, Reason.NO_GRANT),
            (self.proposal, replace(self.grant, scope_id=uuid4()), Reason.SCOPE_MISMATCH),
            (self.proposal, replace(self.grant, generation=2), Reason.STALE_GRANT),
            (self.proposal, replace(self.grant, active=False), Reason.REVOKED),
            (replace(self.proposal, operation="write"), self.grant, Reason.UNSUPPORTED_OPERATION),
        )
        for proposal, grant, reason in cases:
            with self.subTest(reason=reason):
                decision = evaluate(proposal, grant)
                self.assertFalse(decision.allowed)
                self.assertEqual(decision.reason, reason)

    def test_invalid_requests_and_grants(self) -> None:
        for proposal in (
            replace(self.proposal, generation=True),
            replace(self.proposal, generation=-1),
            replace(self.proposal, generation=2**63),
            replace(self.proposal, scope_id="not a UUID"),
            replace(self.proposal, operation=None),
            None,
        ):
            with self.subTest(proposal=proposal):
                self.assertEqual(evaluate(proposal, self.grant).state, DecisionState.INVALID)
        for grant in (replace(self.grant, active=1), replace(self.grant, generation=False), {}):
            with self.subTest(grant=grant):
                self.assertEqual(evaluate(self.proposal, grant).reason, Reason.INVALID_GRANT)


if __name__ == "__main__":
    unittest.main()
