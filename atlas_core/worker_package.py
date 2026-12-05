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
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

from .directory_access import directory_identity
from .health_mission import Outcome, WorkerAbort
from .isolated_worker import _decode_response
from .registry import HealthResult
from .worker_entry import MAX_REQUEST
from .workspace_authority import WorkspaceSelection

MAX_ARCHIVE = 65_536
_MEMBERS = ("atlas_core/__init__.py", "atlas_core/directory_access.py",
            "atlas_core/worker_entry.py")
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


def smoke_probe(archive: Path, expected_sha256: str, interpreter: Path,
                selection: WorkspaceSelection, *, staging_root: Path,
                timeout_seconds: float = 5.0) -> HealthResult:
    """Run verified worker bytes using a trusted absolute Python interpreter.

    The caller must trust the interpreter and OS, stage outside the workspace,
    and supply a digest from an independent trusted build. No renderer access.
    """
    try:
        if (not interpreter.is_absolute() or not interpreter.is_file()
                or selection.identity is None
                or type(timeout_seconds) not in (float, int)
                or not math.isfinite(timeout_seconds)
                or not 0.001 <= timeout_seconds <= 30):
            raise ValueError("Invalid launch binding.")
        # Trusted runtime, package and scratch storage cannot come from the
        # inspected workspace. Resolve aliases before applying the boundary.
        workspace = selection.path.resolve(strict=True)
        if workspace != selection.path:
            raise ValueError("Invalid selected workspace.")
        directory_identity(staging_root)
        for path in (archive, interpreter, staging_root):
            if (not path.is_absolute() or path != path.resolve(strict=True)
                    or path.is_relative_to(workspace)):
                raise ValueError("Launch material must be outside the workspace.")
        data = verify_archive(archive, expected_sha256)
        request = json.dumps({"version": 1, "path": str(selection.path),
                              "device": selection.identity.device,
                              "inode": selection.identity.inode},
                             separators=(",", ":")).encode("utf-8")
        if len(request) > MAX_REQUEST:
            raise ValueError("Request exceeds limit.")
        # Stage the verified bytes, not the original path (which may change).
        # The private temp directory is not a same-user adversary boundary.
        with tempfile.TemporaryDirectory(prefix="atlas-worker-", dir=staging_root) as directory:
            staged = Path(directory) / "worker.pyz"
            with staged.open("xb") as stream:
                stream.write(data)
            # No inherited PATH, PYTHONPATH, loader variables, or application
            # secrets; Windows needs SystemRoot for normal runtime startup.
            env = {key: os.environ[key] for key in ("SystemRoot", "WINDIR")
                   if os.name == "nt" and key in os.environ}
            result = subprocess.run(
                [str(interpreter), "-I", "-S", "-B", str(staged)],
                input=request, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                cwd=directory, env=env, shell=False, timeout=timeout_seconds,
                check=False,
            )
        if result.returncode != 0:
            raise ValueError("Worker failed.")
        return _decode_response(result.stdout)
    except subprocess.TimeoutExpired as exc:
        raise WorkerAbort(Outcome.FAILED, "worker_timeout") from exc
    except (OSError, ValueError, RuntimeError) as exc:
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
