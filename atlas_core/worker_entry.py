"""Fixed single-request worker entry point; no authority or ledger in package."""
from __future__ import annotations

import json
import sys
from pathlib import Path

from .broker_protocol import CONFINED_PREFIX, PREFIX, WINDOWS_PREFIX, proof_for_frame
from .directory_access import DirectoryIdentity, probe_directory
from .linux_confinement import apply_linux_broker_confinement, apply_linux_confinement

MAX_REQUEST = 32_768


def _unique(pairs: list[tuple[str, object]]) -> dict[str, object]:
    fields: dict[str, object] = {}
    for key, value in pairs:
        if key in fields:
            raise ValueError("Duplicate request field.")
        fields[key] = value
    return fields


def inspect_request(raw: bytes) -> dict[str, str]:
    """Validate an exact, bounded request from a trusted launch supervisor."""
    if len(raw) > MAX_REQUEST:
        raise ValueError("Request exceeds limit.")
    data = json.loads(raw.decode("utf-8"), object_pairs_hook=_unique)
    if type(data) is not dict or set(data) != {"version", "path", "device", "inode"}:
        raise ValueError("Invalid request fields.")
    if type(data["version"]) is not int or data["version"] not in (1, 2):
        raise ValueError("Invalid protocol version.")
    path, device, inode = data["path"], data["device"], data["inode"]
    if (type(path) is not str or not path or "\x00" in path
            or type(device) is not int or not 0 <= device < 2**64
            or type(inode) is not int or not 0 < inode < 2**128):
        raise ValueError("Invalid directory binding.")
    platform = {"linux": "linux", "win32": "windows"}.get(sys.platform)
    if platform is None:
        raise ValueError("Unsupported platform.")
    identity = DirectoryIdentity(device, inode)
    if data["version"] == 2:
        apply_linux_confinement(Path(path), identity)
    probe_directory(Path(path), identity)
    return {"status": "ok", "platform": platform}


def inspect_broker_frame(raw: bytes) -> bytes:
    """Apply the requested policy before validating/signing the proof frame."""
    if raw.startswith(CONFINED_PREFIX):
        apply_linux_broker_confinement()
    if raw.startswith(WINDOWS_PREFIX) and sys.platform != "win32":
        raise ValueError("Windows proof mode requires Windows.")
    return proof_for_frame(raw)


def main() -> int:
    """Read one bounded message and emit one privacy-preserving result."""
    try:
        if len(sys.argv) != 1:
            raise ValueError("Unexpected arguments.")
        raw = sys.stdin.buffer.read(MAX_REQUEST + 1)
        if raw.startswith((PREFIX, CONFINED_PREFIX, WINDOWS_PREFIX)):
            # This mode neither receives a workspace path nor opens it.
            proof = inspect_broker_frame(raw)
            sys.stdout.buffer.write(proof)
            sys.stdout.buffer.flush()
            return 0
        result = inspect_request(raw)
    except Exception:
        result = {"status": "failed"}
    sys.stdout.buffer.write(json.dumps(result, separators=(",", ":")).encode("ascii"))
    sys.stdout.buffer.flush()
    return 0 if result["status"] == "ok" else 1
