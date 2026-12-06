"""Bounded asynchronous supervision for the fixed packaged worker candidate.

No renderer access. Process lifecycle control is not filesystem/network
confinement; a real platform sandbox remains a release gate.
"""
from __future__ import annotations

import asyncio
import os
import signal
from collections.abc import Callable
from pathlib import Path

from .health_mission import Outcome, WorkerAbort
from .isolated_worker import _decode_response
from .registry import HealthResult
from .windows_job import WindowsJob

_RESPONSE_LIMIT = 256
_POLL_SECONDS = 0.02
_STOP_SECONDS = 1.0


def check_authorization(still_authorized: Callable[[], bool],
                        cancelled: Callable[[], bool]) -> None:
    """Fail closed before dispatch, during execution and before return."""
    if cancelled():
        raise WorkerAbort(Outcome.CANCELLED, "cancelled")
    if not still_authorized():
        raise WorkerAbort(Outcome.DENIED, "selection_changed")


async def _read_response(reader: asyncio.StreamReader) -> bytes:
    """Consume at most one response plus one byte to detect overflow."""
    try:
        await reader.readexactly(_RESPONSE_LIMIT + 1)
    except asyncio.IncompleteReadError as exc:
        return exc.partial
    raise WorkerAbort(Outcome.FAILED, "worker_failed")


async def _send_request(writer: asyncio.StreamWriter, request: bytes) -> None:
    """Send bounded input and close the one-shot protocol's input stream."""
    try:
        writer.write(request)
        await writer.drain()
    finally:
        writer.close()
    await writer.wait_closed()


async def _stop(process: asyncio.subprocess.Process,
                reader: asyncio.StreamReader, *, kill: bool = True) -> None:
    """Kill the owned child, then drain discarded output and reap it."""
    if kill and process.returncode is None:
        try:
            if os.name == "posix":
                # The child is launched in its own session, never our group.
                os.killpg(process.pid, signal.SIGKILL)
            else:
                process.kill()
        except ProcessLookupError:
            pass

    # Close stdin after initiating termination, before awaiting pipe teardown.
    # In particular, Windows Proactor wait() can depend on pipe closure.
    if process.stdin is not None:
        process.stdin.close()

    async def discard() -> None:
        while await reader.read(4096):
            pass

    # Pipe transports may delay wait() until outstanding output is drained.
    # Bound cleanup; a broken runtime with escaping descendants is not safe
    # for production.
    try:
        await asyncio.wait_for(discard(), timeout=_STOP_SECONDS)
        await asyncio.wait_for(process.wait(), timeout=_STOP_SECONDS)
    except (TimeoutError, OSError) as exc:
        raise WorkerAbort(Outcome.FAILED, "worker_failed") from exc


async def _supervise(argv: list[str], request: bytes, *, cwd: Path,
                     env: dict[str, str], timeout_seconds: float,
                     still_authorized: Callable[[], bool],
                     cancelled: Callable[[], bool],
                     decode: Callable[[bytes], HealthResult] = _decode_response) -> HealthResult:
    """Internal transport; callers supply only the fixed trusted launch argv."""
    check_authorization(still_authorized, cancelled)
    loop = asyncio.get_running_loop()
    deadline = loop.time() + timeout_seconds
    process = await asyncio.create_subprocess_exec(
        *argv, stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.DEVNULL, cwd=cwd, env=env,
        close_fds=True, start_new_session=(os.name == "posix"),
        limit=_RESPONSE_LIMIT + 1,
    )
    assert process.stdin is not None and process.stdout is not None
    tasks: tuple[asyncio.Task, ...] = ()
    job: WindowsJob | None = None
    assigned = False
    complete = False
    try:
        # The fixed worker waits for EOF on stdin before processing. Do not
        # release its request until the native job has accepted the child.
        if os.name == "nt":
            job = WindowsJob()
            job.assign(process.pid)
            assigned = True
        send = asyncio.create_task(_send_request(process.stdin, request))
        read = asyncio.create_task(_read_response(process.stdout))
        exited = asyncio.create_task(process.wait())
        tasks = (send, read, exited)
        while True:
            check_authorization(still_authorized, cancelled)
            remaining = deadline - loop.time()
            if remaining <= 0:
                raise WorkerAbort(Outcome.FAILED, "worker_timeout")
            # Surface errors promptly, especially an oversized response.
            for task in tasks:
                if task.done():
                    task.result()
            if all(task.done() for task in tasks):
                if process.returncode != 0:
                    raise WorkerAbort(Outcome.FAILED, "worker_failed")
                result = decode(read.result())
                check_authorization(still_authorized, cancelled)
                if loop.time() >= deadline:
                    raise WorkerAbort(Outcome.FAILED, "worker_timeout")
                complete = True
                return result
            await asyncio.wait(
                [task for task in tasks if not task.done()],
                timeout=min(_POLL_SECONDS, remaining),
                return_when=asyncio.FIRST_COMPLETED,
            )
    except (OSError, RuntimeError) as exc:
        if isinstance(exc, WorkerAbort):
            raise
        raise WorkerAbort(Outcome.FAILED, "worker_failed") from exc
    finally:
        for task in tasks:
            if not task.done():
                task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
        job_closed = False
        try:
            if job is not None:
                job.close()
                job_closed = True
        finally:
            try:
                if not complete:
                    # A successfully closed job already terminated the child.
                    await _stop(process, process.stdout,
                                kill=not (assigned and job_closed))
            finally:
                process.stdin.close()
