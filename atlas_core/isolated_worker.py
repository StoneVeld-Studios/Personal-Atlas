"""A fixed metadata-only child process; no shell, arbitrary commands or ledger.

The parent alone owns authority and decides whether a result may be delivered.
Process separation and a deadline are not an OS sandbox.
"""
from __future__ import annotations

import json
import math
import multiprocessing
import os
import time
from collections.abc import Callable
from multiprocessing.connection import Connection
from multiprocessing.process import BaseProcess

from .health_mission import Outcome, WorkerAbort
from .registry import HealthResult, host_platform
from .workspace_authority import WorkspaceSelection, directory_identity, DirectoryIdentity

_MAX_RESPONSE = 256
_POLL_INTERVAL = 0.025
_STOP_GRACE = 0.5


def _inspect_bound(selection: WorkspaceSelection) -> HealthResult:
    """Check the selected identity, then only directory enumerability."""
    expected = selection.identity
    path = selection.path
    if expected is None or directory_identity(path) != expected:
        raise ValueError("Workspace identity changed.")
    platform = host_platform()
    if platform == "linux":
        # The actual opened descriptor must be the originally identified
        # directory; no file names or contents are consumed.
        fd = os.open(path, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
        try:
            opened = os.fstat(fd)
            if DirectoryIdentity(opened.st_dev, opened.st_ino) != expected:
                raise ValueError("Workspace identity changed.")
            with os.scandir(fd):
                pass
        finally:
            os.close(fd)
    else:
        # Windows Python lacks descriptor-based scandir. Recheck before and
        # after the path-based opening; a native handle is still a release gate.
        with os.scandir(path):
            pass
    if directory_identity(path) != expected:
        raise ValueError("Workspace identity changed.")
    return HealthResult(True, platform)


def _worker_entry(output: Connection, selection: WorkspaceSelection) -> None:
    """Send only a fixed schema over a one-way pipe; never serialize exceptions."""
    try:
        result = _inspect_bound(selection)
        payload = {"status": "ok", "platform": result.platform}
    except Exception:
        payload = {"status": "failed"}
    try:
        output.send_bytes(json.dumps(payload, separators=(",", ":")).encode("ascii"))
    except (OSError, EOFError):
        pass
    finally:
        output.close()


def _decode_response(raw: bytes) -> HealthResult:
    """Reject malformed, unexpected or non-ASCII child output."""
    def unique_fields(pairs: list[tuple[str, object]]) -> dict[str, object]:
        fields: dict[str, object] = {}
        for key, value in pairs:
            if key in fields:
                raise ValueError("Duplicate response field.")
            fields[key] = value
        return fields

    try:
        if len(raw) > _MAX_RESPONSE:
            raise ValueError("Response exceeds limit.")
        payload = json.loads(raw.decode("ascii"), object_pairs_hook=unique_fields)
    except (UnicodeError, ValueError, RecursionError) as exc:
        raise WorkerAbort(Outcome.FAILED, "worker_failed") from exc
    if (
        type(payload) is not dict
        or set(payload) != {"status", "platform"}
        or payload["status"] != "ok"
        or payload["platform"] != host_platform()
    ):
        raise WorkerAbort(Outcome.FAILED, "worker_failed")
    return HealthResult(True, payload["platform"])


def _stop(process: BaseProcess) -> None:
    """Reap the known child on every path, escalating termination if needed."""
    if process.pid is None:
        return
    if process.is_alive():
        process.terminate()
        process.join(_STOP_GRACE)
    if process.is_alive():
        process.kill()
        process.join(_STOP_GRACE)
    if process.is_alive():
        raise WorkerAbort(Outcome.FAILED, "worker_failed")
    process.join()
    process.close()


def inspect_isolated(
    selection: WorkspaceSelection,
    *,
    still_authorized: Callable[[], bool],
    cancelled: Callable[[], bool],
    timeout_seconds: float = 5.0,
) -> HealthResult:
    """Spawn the fixed worker and enforce a deadline and revocation polling.

    Only trusted callers choose the timeout and selection. Runtime startup,
    termination grace and host-side ledger I/O are not within the child
    deadline. The renderer has no access to this interface.
    """
    if (
        type(timeout_seconds) not in (int, float)
        or not math.isfinite(timeout_seconds)
        or not 0.001 <= timeout_seconds <= 30.0
        or selection.identity is None
    ):
        raise WorkerAbort(Outcome.FAILED, "worker_failed")
    # Always spawn, rather than inherit the parent's open database or handles
    # through fork. The target is compiled-in Python source, not user input.
    context = multiprocessing.get_context("spawn")
    reader, writer = context.Pipe(duplex=False)
    process = context.Process(target=_worker_entry, args=(writer, selection), daemon=True)
    try:
        deadline = time.monotonic() + timeout_seconds
        process.start()
        writer.close()
        while True:
            if cancelled():
                raise WorkerAbort(Outcome.CANCELLED, "cancelled")
            if not still_authorized():
                raise WorkerAbort(Outcome.DENIED, "selection_changed")
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                raise WorkerAbort(Outcome.FAILED, "worker_timeout")
            if reader.poll(min(_POLL_INTERVAL, remaining)):
                # The child writes one tiny complete pipe message; no
                # pickle is used to deserialize its response.
                raw = reader.recv_bytes(maxlength=_MAX_RESPONSE)
                # A successful message is not sufficient: the worker must
                # exit normally before the deadline and still be authorized.
                while process.is_alive():
                    if cancelled():
                        raise WorkerAbort(Outcome.CANCELLED, "cancelled")
                    if not still_authorized():
                        raise WorkerAbort(Outcome.DENIED, "selection_changed")
                    remaining = deadline - time.monotonic()
                    if remaining <= 0:
                        raise WorkerAbort(Outcome.FAILED, "worker_timeout")
                    process.join(min(_POLL_INTERVAL, remaining))
                if process.exitcode != 0:
                    raise WorkerAbort(Outcome.FAILED, "worker_failed")
                if time.monotonic() >= deadline:
                    raise WorkerAbort(Outcome.FAILED, "worker_timeout")
                if cancelled():
                    raise WorkerAbort(Outcome.CANCELLED, "cancelled")
                if not still_authorized():
                    raise WorkerAbort(Outcome.DENIED, "selection_changed")
                return _decode_response(raw)
            if not process.is_alive():
                # A child may exit just before the pipe reports ready.
                if not reader.poll():
                    raise WorkerAbort(Outcome.FAILED, "worker_failed")
    except WorkerAbort:
        raise
    except (OSError, EOFError, ValueError, RuntimeError) as exc:
        raise WorkerAbort(Outcome.FAILED, "worker_failed") from exc
    finally:
        reader.close()
        writer.close()
        _stop(process)
