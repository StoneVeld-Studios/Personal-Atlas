"""Trusted local mission host, isolated from the Atlas renderer.

A host-private ledger has one live owner; its fixed worker has no ledger or
authority. This layer will be called by a reviewed native adapter later.
"""
from __future__ import annotations

import asyncio
import os
import stat
import threading
from collections.abc import Callable
from pathlib import Path
from types import TracebackType
from typing import BinaryIO, Self

from .cause_kernel import Proposal
from .health_mission import MissionError, Receipt, ReceiptLedger, run_health_mission
from .isolated_worker import inspect_isolated
from .workspace_authority import SelectionError, WorkspaceAuthority, WorkspaceSelection, directory_identity
from .registry import HealthResult
from .host_storage import PrivateHostStorage, LOCK_FILE, LEDGER_FILE


class HostBusy(MissionError):
    """The mission ledger already has a live owner."""


class _HostLease:
    """Cross-platform nonblocking exclusive lock held for the host lifetime."""

    def __init__(self, path: Path) -> None:
        file: BinaryIO | None = None
        try:
            # Do not truncate the lock or acquire ownership through a manifest.
            flags = (os.O_CREAT | os.O_RDWR | getattr(os, "O_BINARY", 0)
                     | getattr(os, "O_NOFOLLOW", 0) | getattr(os, "O_NONBLOCK", 0))
            fd = os.open(path, flags, 0o600)
            try:
                file = os.fdopen(fd, "r+b")
            except BaseException:
                os.close(fd)
                raise
            info = os.fstat(file.fileno())
            if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1:
                raise OSError("Unexpected host lease object.")
            if os.name == "nt":
                import msvcrt
                # Windows byte-range locks may extend beyond EOF.
                file.seek(0)
                msvcrt.locking(file.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl
                fcntl.flock(file.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError as exc:
            if file is not None:
                file.close()
            raise HostBusy("Mission host lease is unavailable.") from exc
        self._file = file

    def close(self) -> None:
        # Closing the descriptor releases the OS lock on both platforms.
        if self._file is not None:
            self._file.close()
            self._file = None


class MissionHost:
    """Own one ledger, workspace selection, and one in-flight health mission.

    The embedding native host must supply an app-private existing data
    directory, not a renderer-controlled path. Concurrent callers are
    serialized; selection/revocation can occur while a child is running.
    """

    def __init__(self, data_directory: Path, *, _storage: PrivateHostStorage | None = None) -> None:
        directory_identity(data_directory)
        self._directory = data_directory
        self._run_lock = threading.Lock()
        self._closed = False
        self._authority = WorkspaceAuthority()
        if _storage is not None:
            if _storage.directory != data_directory:
                raise MissionError("Desktop storage identity mismatch.")
            _storage.validate()
        self._lease = _HostLease(data_directory / LOCK_FILE)
        try:
            if _storage is not None:
                _storage.create_ledger_file()
            self._ledger = ReceiptLedger(data_directory / LEDGER_FILE, _strict=_storage is not None)
            if _storage is not None:
                _storage.validate(header=True)
            # Only the live exclusive owner may recover orphaned reservations.
            # The old child has no ledger connection; any result is discarded.
            self.recovered_count = self._ledger.recover_interrupted()
        except BaseException:
            self._lease.close()
            raise

    def __enter__(self) -> Self:
        return self

    def __exit__(self, exc_type: type[BaseException] | None,
                 exc_value: BaseException | None, traceback: TracebackType | None) -> None:
        self.close()

    def _require_open(self) -> None:
        if self._closed:
            raise MissionError("Mission host is closed.")

    def select_workspace(self, path: Path) -> Proposal:
        """Select via trusted native code; no renderer is permitted yet."""
        with self._authority.commit_guard():
            self._require_open()
            if self._directory.is_relative_to(path) or path.is_relative_to(self._directory):
                raise SelectionError("Host data must be outside the workspace.")
            return self._authority.select(path)

    def request(self) -> Proposal:
        with self._authority.commit_guard():
            self._require_open()
            return self._authority.request()

    def revoke(self) -> None:
        with self._authority.commit_guard():
            self._require_open()
            self._authority.revoke()

    def run(self, proposal: Proposal, *, timeout_seconds: float = 5.0,
            cancelled: Callable[[], bool] = lambda: False) -> Receipt:
        """Run the only supported mission with a host-side child deadline."""
        def inspect(selection: WorkspaceSelection) -> HealthResult:
            return inspect_isolated(
                selection,
                still_authorized=lambda: self._authority.snapshot() == selection,
                cancelled=cancelled,
                timeout_seconds=timeout_seconds,
            )

        return self._run_reserved(proposal, inspect, cancelled)

    def _run_reserved(
        self, proposal: Proposal, inspector: Callable[[WorkspaceSelection], HealthResult],
        cancelled: Callable[[], bool],
    ) -> Receipt:
        """The sole host dispatch boundary: reserve, evaluate, run and persist."""
        with self._run_lock:
            with self._authority.commit_guard():
                self._require_open()
            return run_health_mission(
                proposal, self._authority.snapshot, self._ledger,
                cancelled=cancelled, _inspector=inspector,
                _commit_guard=self._authority.commit_guard,
            )

    def run_linux_broker_diagnostic(
        self, proposal: Proposal, *, archive: Path, archive_sha256: str,
        interpreter: Path, runtime_sha256: str,
        cancelled: Callable[[], bool] = lambda: False,
    ) -> Receipt:
        """Synchronous development host entry; require native Linux confinement.

        The trusted caller supplies the candidate and digests. These are not
        production trust anchors. Do not call from a running asyncio loop.
        """
        from .worker_package import supervised_broker_probe

        def inspect(_selection: WorkspaceSelection) -> HealthResult:
            # This call is reachable only after the committed reservation.
            # No weaker diagnostic mode is selectable through this host API.
            try:
                asyncio.get_running_loop()
            except RuntimeError:
                pass
            else:
                raise MissionError("Synchronous diagnostic requires a host thread.")
            return asyncio.run(supervised_broker_probe(
                archive, archive_sha256, interpreter, runtime_sha256,
                self._authority, proposal, staging_root=self._directory,
                cancelled=cancelled, require_os_confinement=True,
            ))

        return self._run_reserved(proposal, inspect, cancelled)

    def run_windows_broker_diagnostic(
        self, proposal: Proposal, *, root: Path, manifest: bytes, signature: bytes,
        trusted_public_key: bytes, expected_release: int,
        cancelled: Callable[[], bool] = lambda: False,
    ) -> Receipt:
        """Record the signed, AppContainer CI diagnostic; not production dispatch."""
        from .windows_native_launcher import run_embedded_broker_diagnostic

        def inspect(_selection: WorkspaceSelection) -> HealthResult:
            return run_embedded_broker_diagnostic(
                root, manifest, signature, trusted_public_key=trusted_public_key,
                expected_release=expected_release, authority=self._authority,
                proposal=proposal, cancelled=cancelled,
            )

        return self._run_reserved(proposal, inspect, cancelled)

    def close(self) -> None:
        """Wait for the bounded in-flight operation before releasing the lease."""
        with self._run_lock, self._authority.commit_guard():
            if not self._closed:
                self._authority.revoke()
                self._closed = True
                self._lease.close()
