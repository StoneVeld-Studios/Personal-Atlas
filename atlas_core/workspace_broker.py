"""One-shot path-free workspace broker candidate for a trusted local host.

This is not an IPC transport or a caller-authentication layer. The embedding
host must bind each instance to its already-authorized isolated worker.
"""
from __future__ import annotations

import json
import threading
import time
from collections.abc import Callable

from .cause_kernel import Proposal, WORKSPACE_HEALTH, evaluate
from .directory_access import probe_directory
from .health_mission import Outcome, WorkerAbort
from .registry import host_platform
from .workspace_authority import WorkspaceAuthority


_BROKER_LIFETIME_NS = 5_000_000_000


class WorkspaceBroker:
    """One fixed metadata operation for one host-approved request."""

    def __init__(self, authority: WorkspaceAuthority, proposal: Proposal, *,
                 cancelled: Callable[[], bool] = lambda: False) -> None:
        self._deadline_ns = time.monotonic_ns() + _BROKER_LIFETIME_NS
        self._authority = authority
        self._cancelled = cancelled
        self._lock = threading.Lock()
        self._used = False
        with authority.commit_guard():
            selection = authority.snapshot()
            if cancelled():
                raise WorkerAbort(Outcome.CANCELLED, "cancelled")
            self._check_deadline()
            decision = evaluate(proposal, selection.grant if selection else None)
            if not decision.allowed:
                raise WorkerAbort(Outcome.DENIED, decision.reason.value)
            if selection is None or selection.identity is None:
                raise WorkerAbort(Outcome.DENIED, "selection_changed")
            self._selection = selection
            self._request = json.dumps({
                "version": 1, "request_id": str(proposal.request_id),
                "operation": WORKSPACE_HEALTH,
            }, separators=(",", ":")).encode("ascii")

    @property
    def request(self) -> bytes:
        """Canonical fixed request; no path, identity, token or file data."""
        return self._request

    def remaining_seconds(self) -> float:
        """Report the remaining one-shot lifetime; never extend it."""
        remaining = self._deadline_ns - time.monotonic_ns()
        if remaining <= 0:
            raise WorkerAbort(Outcome.FAILED, "worker_timeout")
        return remaining / 1_000_000_000

    def _check_deadline(self) -> None:
        """A monotonic deadline is independent of wall-clock changes."""
        self.remaining_seconds()

    def _check_active(self) -> None:
        if self._cancelled():
            raise WorkerAbort(Outcome.CANCELLED, "cancelled")
        self._check_deadline()
        if self._authority.snapshot() != self._selection:
            raise WorkerAbort(Outcome.DENIED, "selection_changed")

    def respond(self, request: bytes) -> bytes:
        """Consume once, check the selected directory, and return fixed metadata.

        The opaque request ID is a correlation value, not a bearer credential.
        Even an invalid attempt consumes this broker instance. Only the
        trusted host can construct another session, with ledger replay checks.
        """
        with self._lock:
            if self._used:
                raise WorkerAbort(Outcome.FAILED, "worker_failed")
            self._used = True
        if type(request) is not bytes or len(request) > 256 or request != self._request:
            raise WorkerAbort(Outcome.FAILED, "worker_failed")
        try:
            with self._authority.commit_guard():
                self._check_active()
            # The worker never supplies a filesystem path. The host opens
            # only the selected directory, using its recorded native identity.
            identity = self._selection.identity
            if identity is None:
                raise WorkerAbort(Outcome.DENIED, "selection_changed")
            probe_directory(self._selection.path, identity)
            with self._authority.commit_guard():
                self._check_active()
                return json.dumps({"status": "ok", "platform": host_platform()},
                                  separators=(",", ":")).encode("ascii")
        except WorkerAbort:
            raise
        except Exception as exc:
            # Keep native paths and exception messages out of the response.
            raise WorkerAbort(Outcome.FAILED, "worker_failed") from exc
