"""Pure, deterministic policy evaluation for the first Atlas mission.

The kernel consumes bounded facts supplied by a trusted host. It has no
filesystem, time, network, model, or execution dependency. It does not
authenticate the caller or mint grants.
"""
from __future__ import annotations

from dataclasses import dataclass
from enum import StrEnum
from uuid import UUID

POLICY_VERSION = 1
WORKSPACE_HEALTH = "workspace-health"


class DecisionState(StrEnum):
    """Explicit, fail-closed decision states."""
    ALLOW = "allow"
    DENY = "deny"
    INVALID = "invalid"


class Reason(StrEnum):
    """Stable, content-free reason codes for decisions and receipts."""
    ALLOWED = "allowed"
    INVALID_REQUEST = "invalid_request"
    INVALID_GRANT = "invalid_grant"
    UNSUPPORTED_OPERATION = "unsupported_operation"
    NO_GRANT = "no_grant"
    SCOPE_MISMATCH = "scope_mismatch"
    STALE_GRANT = "stale_grant"
    REVOKED = "revoked"


@dataclass(frozen=True, slots=True)
class Proposal:
    """An opaque request to inspect a previously selected workspace."""
    request_id: UUID
    scope_id: UUID
    generation: int
    operation: str = WORKSPACE_HEALTH


@dataclass(frozen=True, slots=True)
class ScopeGrant:
    """Trusted host facts, not a credential or renderer-provided authority."""
    scope_id: UUID
    generation: int
    active: bool


@dataclass(frozen=True, slots=True)
class Decision:
    """A deterministic result, independent of clocks and side effects."""
    state: DecisionState
    reason: Reason
    policy_version: int = POLICY_VERSION

    @property
    def allowed(self) -> bool:
        return self.state is DecisionState.ALLOW


def _valid_generation(value: object) -> bool:
    # Reject bool (a subclass of int) and bound the value for SQLite storage.
    return type(value) is int and 1 <= value <= 2**63 - 1


def evaluate(proposal: Proposal, grant: ScopeGrant | None) -> Decision:
    """Evaluate known operation, scope, revision and current grant status."""
    if (
        type(proposal) is not Proposal
        or type(proposal.request_id) is not UUID
        or type(proposal.scope_id) is not UUID
        or not _valid_generation(proposal.generation)
        or type(proposal.operation) is not str
    ):
        return Decision(DecisionState.INVALID, Reason.INVALID_REQUEST)
    if proposal.operation != WORKSPACE_HEALTH:
        return Decision(DecisionState.DENY, Reason.UNSUPPORTED_OPERATION)
    if grant is None:
        return Decision(DecisionState.DENY, Reason.NO_GRANT)
    if (
        type(grant) is not ScopeGrant
        or type(grant.scope_id) is not UUID
        or not _valid_generation(grant.generation)
        or type(grant.active) is not bool
    ):
        return Decision(DecisionState.INVALID, Reason.INVALID_GRANT)
    if proposal.scope_id != grant.scope_id:
        return Decision(DecisionState.DENY, Reason.SCOPE_MISMATCH)
    if not grant.active:
        return Decision(DecisionState.DENY, Reason.REVOKED)
    if proposal.generation != grant.generation:
        return Decision(DecisionState.DENY, Reason.STALE_GRANT)
    return Decision(DecisionState.ALLOW, Reason.ALLOWED)
