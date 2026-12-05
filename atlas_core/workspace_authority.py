"""Trusted-host workspace selection; not a renderer command or an OS sandbox."""
from __future__ import annotations

import threading
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path
from uuid import uuid4

from .cause_kernel import Proposal, ScopeGrant
from .directory_access import DirectoryIdentity, SelectionError, directory_identity


@dataclass(frozen=True, slots=True)
class WorkspaceSelection:
    """A host-issued grant bound to a chosen directory and optional identity."""
    grant: ScopeGrant
    path: Path
    identity: DirectoryIdentity | None = None


class WorkspaceAuthority:
    """In-memory authority owned by trusted host code.

    Paths do not originate in worker proposals. Selection and revocation
    are serialized, and every selection has a fresh scope identity.
    """

    def __init__(self) -> None:
        self._lock = threading.RLock()
        self._generation = 0
        self._selected: WorkspaceSelection | None = None

    def select(self, path: Path) -> Proposal:
        """Bind a host-selected real directory and issue the first request."""
        identity = directory_identity(path)
        with self._lock:
            self._generation += 1
            grant = ScopeGrant(uuid4(), self._generation, True)
            self._selected = WorkspaceSelection(grant, path, identity)
            return Proposal(uuid4(), grant.scope_id, grant.generation)

    def request(self) -> Proposal:
        """Issue a new request ID for the currently active scope."""
        with self._lock:
            selected = self._selected
            if selected is None or not selected.grant.active:
                raise SelectionError("No active workspace selection.")
            return Proposal(uuid4(), selected.grant.scope_id, selected.grant.generation)

    def snapshot(self) -> WorkspaceSelection | None:
        """Read in-memory authority without doing I/O during worker polling."""
        with self._lock:
            return self._selected

    @contextmanager
    def commit_guard(self) -> Iterator[None]:
        """Serialize final receipt commit against selection and revocation."""
        with self._lock:
            yield

    def revoke(self) -> None:
        """Invalidate the selection, including in-flight worker delivery."""
        with self._lock:
            selected = self._selected
            if selected is not None:
                self._selected = WorkspaceSelection(
                    ScopeGrant(selected.grant.scope_id, selected.grant.generation, False),
                    selected.path, selected.identity,
                )
