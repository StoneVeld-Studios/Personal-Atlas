"""Isolated workspace-health mission with a durable, content-free receipt.

Only trusted Python host code may supply workspace selections and the ledger
path. This is not native IPC authorization or an OS sandbox. No renderer or
user-supplied manifest can dispatch this coordinator.
"""
from __future__ import annotations

import sqlite3
from collections.abc import Callable, Iterator
from contextlib import AbstractContextManager, contextmanager, nullcontext
from dataclasses import dataclass
from enum import StrEnum
from pathlib import Path
from uuid import UUID

from .cause_kernel import POLICY_VERSION, WORKSPACE_HEALTH, Proposal, Reason, evaluate
from .registry import HealthResult, Manifest, RegistryError, run_inspection
from .workspace_authority import WorkspaceSelection


class MissionError(RuntimeError):
    """Mission could not safely produce a recorded outcome."""


class ReplayError(MissionError):
    """A previously reserved request cannot be run again."""


class ReceiptError(MissionError):
    """A receipt could not be durably recorded."""


class Outcome(StrEnum):
    PENDING = "pending"
    DENIED = "denied"
    CANCELLED = "cancelled"
    FAILED = "failed"
    COMPLETE = "complete"


@dataclass(frozen=True, slots=True)
class Receipt:
    request_id: UUID
    outcome: Outcome
    reason: str
    policy_version: int = POLICY_VERSION
    health: HealthResult | None = None


# Only the coordinator's fixed reason codes may enter the evidence journal.
_FINAL_REASONS = {
    Outcome.DENIED: frozenset(reason.value for reason in Reason if reason is not Reason.ALLOWED)
    | {"selection_changed", "ledger_inside_workspace"},
    Outcome.CANCELLED: frozenset({"cancelled"}),
    Outcome.FAILED: frozenset({"inspection_failed", "host_failure", "worker_timeout",
                               "worker_failed", "interrupted"}),
    Outcome.COMPLETE: frozenset({"inspection_complete"}),
}


class WorkerAbort(MissionError):
    """A trusted supervisor terminated or rejected its fixed worker."""

    def __init__(self, outcome: Outcome, reason: str) -> None:
        super().__init__("Worker did not complete.")
        self.outcome = outcome
        self.reason = reason


_SCHEMA = """
    CREATE TABLE IF NOT EXISTS health_receipts (
        request_id TEXT PRIMARY KEY,
        scope_id TEXT,
        generation INTEGER,
        policy_version INTEGER NOT NULL,
        outcome TEXT NOT NULL CHECK(outcome IN
            ('pending','denied','cancelled','failed','complete')),
        reason TEXT NOT NULL,
        platform TEXT CHECK(platform IN ('linux','windows')),
        CHECK((outcome = 'complete') = (platform IS NOT NULL))
    )
"""


class ReceiptLedger:
    """SQLite journal outside the inspected workspace, owned by the host.

    Reserving an ID before inspecting prevents replay across restarts.
    An interrupted request remains pending and cannot be replayed blindly.
    The host is responsible for database directory permissions and retention.
    """

    def __init__(self, path: Path, *, _strict: bool = False) -> None:
        self.path = path.resolve()
        new = _strict and self.path.stat().st_size == 0
        try:
            with self._transaction() as conn:
                if _strict:
                    if conn.execute("PRAGMA journal_mode").fetchone() != ("delete",):
                        raise ReceiptError("Unsupported receipt journal mode.")
                    existing = conn.execute(
                        "SELECT type, name, tbl_name, sql FROM sqlite_schema ORDER BY name LIMIT 3"
                    ).fetchall()
                    if existing:
                        expected = [
                            ("table", "health_receipts", "health_receipts",
                             " ".join(_SCHEMA.replace("IF NOT EXISTS ", "").split())),
                            ("index", "sqlite_autoindex_health_receipts_1", "health_receipts", None),
                        ]
                        normalized = [(kind, name, table, " ".join(sql.split()) if sql else None)
                                      for kind, name, table, sql in existing]
                        if normalized != expected:
                            raise ReceiptError("Incompatible receipt schema.")
                    elif not new:
                        raise ReceiptError("Missing receipt schema.")
                conn.execute(_SCHEMA)
        except sqlite3.Error as exc:
            raise ReceiptError("Receipt ledger unavailable.") from exc

    @contextmanager
    def _transaction(self) -> Iterator[sqlite3.Connection]:
        conn = sqlite3.connect(self.path, timeout=5)
        try:
            conn.execute("PRAGMA trusted_schema = OFF")
            conn.execute("PRAGMA synchronous = FULL")
            with conn:
                yield conn
        finally:
            conn.close()

    def reserve(self, proposal: Proposal) -> None:
        """Record the request once before evaluating or running any worker."""
        if type(proposal) is not Proposal or type(proposal.request_id) is not UUID:
            raise MissionError("Invalid request identifier.")
        # Invalid scope/generation values cannot leak arbitrary data to disk.
        scope = str(proposal.scope_id) if type(proposal.scope_id) is UUID else None
        generation = proposal.generation
        if type(generation) is not int or not 1 <= generation <= 2**63 - 1:
            generation = None
        try:
            with self._transaction() as conn:
                conn.execute(
                    "INSERT INTO health_receipts VALUES (?, ?, ?, ?, ?, ?, NULL)",
                    (str(proposal.request_id), scope, generation, POLICY_VERSION,
                     Outcome.PENDING, "reserved"),
                )
        except sqlite3.IntegrityError as exc:
            raise ReplayError("Request already recorded.") from exc
        except sqlite3.Error as exc:
            raise ReceiptError("Unable to reserve receipt.") from exc

    def recover_interrupted(self) -> int:
        """Mark unresolved reservations failed; caller must hold exclusive host lease.

        The previous worker cannot write this ledger. Do not resume or repeat
        requests automatically; request IDs remain reserved across recovery.
        """
        try:
            with self._transaction() as conn:
                conn.execute("BEGIN IMMEDIATE")
                invalid = conn.execute(
                    "SELECT 1 FROM health_receipts WHERE outcome='pending' AND "
                    "(policy_version != ? OR reason != 'reserved' OR platform IS NOT NULL) LIMIT 1",
                    (POLICY_VERSION,),
                ).fetchone()
                if invalid:
                    raise ReceiptError("Incompatible pending receipt.")
                result = conn.execute(
                    "UPDATE health_receipts SET outcome='failed', reason='interrupted' "
                    "WHERE outcome='pending'"
                )
                return result.rowcount
        except sqlite3.Error as exc:
            raise ReceiptError("Unable to recover interrupted receipts.") from exc

    def finish(self, receipt: Receipt) -> None:
        """Finalize only a reserved, pending request, exactly once."""
        if (
            type(receipt) is not Receipt
            or type(receipt.request_id) is not UUID
            or type(receipt.policy_version) is not int
            or receipt.policy_version != POLICY_VERSION
            or type(receipt.outcome) is not Outcome
            or type(receipt.reason) not in (str, Reason)
            or receipt.reason not in _FINAL_REASONS.get(receipt.outcome, ())
            or (
                receipt.outcome is Outcome.COMPLETE
                and (
                    type(receipt.health) is not HealthResult
                    or receipt.health.readable_directory is not True
                    or receipt.health.platform not in ("linux", "windows")
                )
            )
            or (receipt.outcome is not Outcome.COMPLETE and receipt.health is not None)
        ):
            raise ReceiptError("Invalid receipt.")
        try:
            with self._transaction() as conn:
                result = conn.execute(
                    """UPDATE health_receipts SET outcome=?, reason=?, platform=?
                       WHERE request_id=? AND outcome='pending' AND policy_version=?""",
                    (receipt.outcome, receipt.reason,
                     receipt.health.platform if receipt.health else None,
                     str(receipt.request_id), receipt.policy_version),
                )
                if result.rowcount != 1:
                    raise ReceiptError("Receipt was not pending.")
        except sqlite3.Error as exc:
            raise ReceiptError("Unable to finalize receipt; no result returned.") from exc


_MANIFEST = Manifest(WORKSPACE_HEALTH, "Workspace Health Check", ("linux", "windows"))


def run_health_mission(
    proposal: Proposal,
    current_selection: Callable[[], WorkspaceSelection | None],
    ledger: ReceiptLedger,
    *,
    cancelled: Callable[[], bool] = lambda: False,
    _inspector: Callable[[WorkspaceSelection], HealthResult] | None = None,
    _commit_guard: Callable[[], AbstractContextManager[None]] = nullcontext,
) -> Receipt:
    """Gate a fixed read-only handler; return only after receipt persistence.

    Selections are supplied by a trusted host, not the requested input.
    Recheck immediately before dispatch and before releasing findings. This
    narrows revocation races but is not an atomic native authority boundary.
    Cancellation is cooperative; no hard timeout or process isolation yet.
    """
    ledger.reserve(proposal)

    def finish(outcome: Outcome, reason: str, health: HealthResult | None = None) -> Receipt:
        receipt = Receipt(proposal.request_id, outcome, reason, health=health)
        ledger.finish(receipt)
        return receipt

    try:
        if cancelled():
            return finish(Outcome.CANCELLED, "cancelled")
        selected = current_selection()
        decision = evaluate(proposal, selected.grant if selected else None)
        if not decision.allowed:
            return finish(Outcome.DENIED, decision.reason)
        if selected is None:
            return finish(Outcome.DENIED, "no_grant")

        # The trusted selection owns the path; the proposal contains no path.
        # Never intentionally put the audit journal inside inspected content.
        # A host-issued identity already has a validated absolute path;
        # filesystem inspection and identity rechecks belong to the child.
        scope_path = selected.path if selected.identity is not None else selected.path.resolve()
        if ledger.path.is_relative_to(scope_path):
            return finish(Outcome.DENIED, "ledger_inside_workspace")
        if cancelled():
            return finish(Outcome.CANCELLED, "cancelled")
        if current_selection() != selected:
            return finish(Outcome.DENIED, "selection_changed")

        # Only trusted host code supplies the internal isolated inspector.
        health = (_inspector(selected) if _inspector is not None
                  else run_inspection(_MANIFEST, selected.path))
        # A production host's lock linearizes the final success receipt
        # with in-memory selection/revocation. Existing standalone callers
        # still have only the original cooperative check.
        with _commit_guard():
            if cancelled():
                return finish(Outcome.CANCELLED, "cancelled")
            if current_selection() != selected:
                return finish(Outcome.DENIED, "selection_changed")
            return finish(Outcome.COMPLETE, "inspection_complete", health)
    except ReceiptError:
        # Do not report a successful mission when the ledger failed.
        raise
    except WorkerAbort as exc:
        return finish(exc.outcome, exc.reason)
    except (RegistryError, OSError):
        return finish(Outcome.FAILED, "inspection_failed")
    except Exception:
        # Host callback failures must not disclose paths or exception content.
        return finish(Outcome.FAILED, "host_failure")
