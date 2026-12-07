"""Build and smoke-test a deterministic, minimal trusted worker candidate.

This is a development launch harness, not a production runtime or OS sandbox.
The existing mission host is deliberately not connected to it.
"""
from __future__ import annotations

import argparse
import hashlib
import hmac
import io
import json
import math
import os
import re
import secrets
import subprocess
import sys
import tempfile
import zipfile
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from pathlib import Path

from .broker_protocol import CONFINED_PREFIX, KEY_BYTES, PREFIX, proof_for_frame
from .cause_kernel import Proposal
from .directory_access import directory_identity
from .health_mission import Outcome, WorkerAbort
from .isolated_worker import _decode_response
from .registry import HealthResult
from .worker_entry import MAX_REQUEST
from .workspace_authority import WorkspaceAuthority, WorkspaceSelection
from .workspace_broker import WorkspaceBroker
from .worker_supervisor import _supervise, check_authorization

MAX_ARCHIVE = 65_536
MAX_RUNTIME = 128 * 1024 * 1024
_MEMBERS = ("atlas_core/__init__.py", "atlas_core/directory_access.py",
            "atlas_core/worker_entry.py", "atlas_core/linux_confinement.py",
            "atlas_core/broker_protocol.py")
_MAIN = b"from atlas_core.worker_entry import main\nraise SystemExit(main())\n"


def build_archive(source_root: Path) -> bytes:
    """Use an explicit source allowlist and stable ZIP metadata/line endings."""
    contents = {"__main__.py": _MAIN}
    for name in _MEMBERS:
        contents[name] = (source_root / name).read_text(encoding="utf-8").encode("utf-8")
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", compression=zipfile.ZIP_STORED) as archive:
        for name, data in sorted(contents.items()):
            info = zipfile.ZipInfo(name, (1980, 1, 1, 0, 0, 0))
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            archive.writestr(info, data)
    result = buffer.getvalue()
    if len(result) > MAX_ARCHIVE:
        raise ValueError("Worker archive exceeds limit.")
    return result


def verify_archive(path: Path, expected_sha256: str) -> bytes:
    """Return exactly the bytes verified against a separately trusted digest."""
    if type(expected_sha256) is not str or not re.fullmatch(r"[0-9a-f]{64}", expected_sha256):
        raise ValueError("Invalid trusted digest.")
    with path.open("rb") as stream:
        data = stream.read(MAX_ARCHIVE + 1)
    if not data or len(data) > MAX_ARCHIVE:
        raise ValueError("Invalid worker archive size.")
    if not hmac.compare_digest(hashlib.sha256(data).hexdigest(), expected_sha256):
        raise ValueError("Worker archive integrity check failed.")
    return data


def verify_runtime(path: Path, expected_sha256: str) -> None:
    """Check the selected interpreter file against a separately trusted hash.

    This does not attest its loader, DLLs, shared libraries, or standard library.
    """
    if type(expected_sha256) is not str or not re.fullmatch(r"[0-9a-f]{64}", expected_sha256):
        raise ValueError("Invalid runtime digest.")
    if not path.is_file():
        raise ValueError("Runtime must be a regular file.")
    digest = hashlib.sha256()
    total = 0
    with path.open("rb") as stream:
        while chunk := stream.read(1024 * 1024):
            total += len(chunk)
            if total > MAX_RUNTIME:
                raise ValueError("Runtime exceeds limit.")
            digest.update(chunk)
    if not total or not hmac.compare_digest(digest.hexdigest(), expected_sha256):
        raise ValueError("Runtime integrity check failed.")


@contextmanager
def _stage_launch(archive: Path, expected_sha256: str, interpreter: Path,
                  selection: WorkspaceSelection, *, staging_root: Path,
                  timeout_seconds: float) -> Iterator[tuple[list[str], Path, dict[str, str]]]:
    """Validate and stage the fixed launch contract outside the workspace."""
    if (not interpreter.is_absolute() or not interpreter.is_file()
            or selection.identity is None
            or type(timeout_seconds) not in (float, int)
            or not math.isfinite(timeout_seconds)
            or not 0.001 <= timeout_seconds <= 30):
        raise ValueError("Invalid launch binding.")
    workspace = selection.path.resolve(strict=True)
    if workspace != selection.path:
        raise ValueError("Invalid selected workspace.")
    directory_identity(staging_root)
    for path in (archive, interpreter, staging_root):
        if (not path.is_absolute() or path != path.resolve(strict=True)
                or path.is_relative_to(workspace)):
            raise ValueError("Launch material must be outside the workspace.")
    data = verify_archive(archive, expected_sha256)
    with tempfile.TemporaryDirectory(prefix="atlas-worker-", dir=staging_root) as directory:
        staged = Path(directory) / "worker.pyz"
        with staged.open("xb") as stream:
            stream.write(data)
        env = {key: os.environ[key] for key in ("SystemRoot", "WINDIR")
               if os.name == "nt" and key in os.environ}
        yield [str(interpreter), "-I", "-S", "-B", str(staged)], Path(directory), env


@contextmanager
def _prepare_launch(archive: Path, expected_sha256: str, interpreter: Path,
                    selection: WorkspaceSelection, *, staging_root: Path,
                    timeout_seconds: float, confined: bool = False) -> Iterator[tuple[list[str], bytes, Path, dict[str, str]]]:
    """Legacy path-bound development protocol, kept separate from the broker."""
    with _stage_launch(archive, expected_sha256, interpreter, selection,
                       staging_root=staging_root, timeout_seconds=timeout_seconds) as launch:
        assert selection.identity is not None
        request = json.dumps({"version": 2 if confined else 1, "path": str(selection.path),
                              "device": selection.identity.device,
                              "inode": selection.identity.inode},
                             separators=(",", ":")).encode("utf-8")
        if len(request) > MAX_REQUEST:
            raise ValueError("Request exceeds limit.")
        argv, cwd, env = launch
        yield argv, request, cwd, env


def smoke_probe(archive: Path, expected_sha256: str, interpreter: Path,
                selection: WorkspaceSelection, *, staging_root: Path,
                timeout_seconds: float = 5.0) -> HealthResult:
    """Legacy development smoke test, not the supervised launch path."""
    try:
        with _prepare_launch(archive, expected_sha256, interpreter, selection,
                             staging_root=staging_root, timeout_seconds=timeout_seconds) as launch:
            argv, request, cwd, env = launch
            result = subprocess.run(argv, input=request, stdout=subprocess.PIPE,
                                    stderr=subprocess.DEVNULL, cwd=cwd, env=env,
                                    shell=False, timeout=timeout_seconds, check=False)
        if result.returncode != 0:
            raise ValueError("Worker failed.")
        return _decode_response(result.stdout)
    except subprocess.TimeoutExpired as exc:
        raise WorkerAbort(Outcome.FAILED, "worker_timeout") from exc
    except (OSError, ValueError, RuntimeError) as exc:
        raise WorkerAbort(Outcome.FAILED, "worker_failed") from exc


async def supervised_probe(archive: Path, expected_sha256: str, interpreter: Path,
                           runtime_sha256: str, selection: WorkspaceSelection, *,
                           staging_root: Path, still_authorized: Callable[[], bool],
                           cancelled: Callable[[], bool],
                           require_os_confinement: bool = True,
                           timeout_seconds: float = 5.0) -> HealthResult:
    """Development candidate with runtime integrity and asynchronous revocation.

    The default requires the Linux confinement candidate; unavailable or
    unsupported backends fail closed. No renderer/production integration.
    """
    try:
        if type(require_os_confinement) is not bool:
            raise WorkerAbort(Outcome.FAILED, "worker_failed")
        if require_os_confinement and sys.platform != "linux":
            raise WorkerAbort(Outcome.FAILED, "worker_failed")
        check_authorization(still_authorized, cancelled)
        with _prepare_launch(archive, expected_sha256, interpreter, selection,
                             staging_root=staging_root, timeout_seconds=timeout_seconds,
                             confined=require_os_confinement) as launch:
            verify_runtime(interpreter, runtime_sha256)
            argv, request, cwd, env = launch
            return await _supervise(argv, request, cwd=cwd, env=env,
                                    timeout_seconds=timeout_seconds,
                                    still_authorized=still_authorized, cancelled=cancelled)
    except WorkerAbort:
        raise
    except Exception as exc:
        raise WorkerAbort(Outcome.FAILED, "worker_failed") from exc


async def supervised_broker_probe(archive: Path, expected_sha256: str, interpreter: Path,
                                  runtime_sha256: str, authority: WorkspaceAuthority,
                                  proposal: Proposal, *, staging_root: Path,
                                  cancelled: Callable[[], bool],
                                  require_os_confinement: bool = True) -> HealthResult:
    """Development-only path-free proof and one-shot host metadata inspection.

    The default requires the Linux proof-only profile; the other mode is
    an explicit development diagnostic. Neither is a production launch gate.
    """
    try:
        if (type(require_os_confinement) is not bool
                or (require_os_confinement and sys.platform != "linux")):
            raise WorkerAbort(Outcome.FAILED, "worker_failed")
        with authority.commit_guard():
            broker = WorkspaceBroker(authority, proposal, cancelled=cancelled)
            selection = authority.snapshot()
        if selection is None:
            raise WorkerAbort(Outcome.DENIED, "selection_changed")

        def active() -> bool:
            broker.remaining_seconds()
            return authority.snapshot() == selection

        check_authorization(active, cancelled)
        with _stage_launch(archive, expected_sha256, interpreter, selection,
                           staging_root=staging_root, timeout_seconds=5.0) as launch:
            verify_runtime(interpreter, runtime_sha256)
            check_authorization(active, cancelled)
            # The private child pipe is the bootstrap trust boundary. No key
            # in arguments, environment, disk, receipt or preferences.
            prefix = CONFINED_PREFIX if require_os_confinement else PREFIX
            frame = prefix + secrets.token_bytes(KEY_BYTES) + broker.request
            expected = proof_for_frame(frame)

            def decode(proof: bytes) -> HealthResult:
                if len(proof) != KEY_BYTES or not hmac.compare_digest(proof, expected):
                    raise WorkerAbort(Outcome.FAILED, "worker_failed")
                # Only the trusted parent accesses the authorized directory.
                return _decode_response(broker.respond(broker.request))

            argv, cwd, env = launch
            return await _supervise(argv, frame, cwd=cwd, env=env,
                                    timeout_seconds=broker.remaining_seconds(),
                                    still_authorized=active, cancelled=cancelled,
                                    decode=decode)
    except WorkerAbort:
        raise
    except Exception as exc:
        raise WorkerAbort(Outcome.FAILED, "worker_failed") from exc


def main() -> int:
    """Build a reviewable candidate and a diagnostic SHA-256 sidecar."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="new .pyz output path")
    args = parser.parse_args()
    data = build_archive(Path(__file__).resolve().parent.parent)
    digest = hashlib.sha256(data).hexdigest()
    # Refuse overwrite; build output and sidecar are not release trust anchors.
    with args.output.open("xb") as output:
        output.write(data)
    with args.output.with_suffix(".sha256").open("x", encoding="ascii") as sidecar:
        sidecar.write(digest + "\n")
    print(digest)
    return 0


if __name__ == "__main__":
    sys.exit(main())
