"""Fixed, path-free proof protocol for an inherited anonymous pipe.

A fresh session key authenticates a single request transcript; it does not
attest a runtime that has already been given that key.
"""
from __future__ import annotations

import hmac
import json
from uuid import UUID

PREFIX = b"atlas-broker-v1\0"
CONFINED_PREFIX = b"atlas-broker-v2\0"
WINDOWS_PREFIX = b"atlas-broker-v3\0"
KEY_BYTES = 32
REQUEST_LIMIT = 256
MAX_FRAME = len(PREFIX) + KEY_BYTES + REQUEST_LIMIT
_PROOF_DOMAINS = {PREFIX: b"atlas-worker-proof-v1\0",
                  CONFINED_PREFIX: b"atlas-worker-proof-v2\0",
                  WINDOWS_PREFIX: b"atlas-worker-proof-v3\0"}


def proof_for_frame(frame: bytes) -> bytes:
    """Parse the bounded canonical frame and return only its HMAC-SHA256 proof."""
    if (type(frame) is not bytes or not frame.startswith(tuple(_PROOF_DOMAINS))
            or not len(PREFIX) + KEY_BYTES < len(frame) <= MAX_FRAME):
        raise ValueError("Invalid broker frame.")
    offset = len(PREFIX) + KEY_BYTES
    key, request = frame[len(PREFIX):offset], frame[offset:]
    data = json.loads(request.decode("ascii"))
    if type(data) is not dict or set(data) != {"version", "request_id", "operation"}:
        raise ValueError("Invalid broker request.")
    if (type(data["version"]) is not int or data["version"] != 1
            or type(data["request_id"]) is not str
            or data["operation"] != "workspace-health"):
        raise ValueError("Invalid broker operation.")
    request_id = UUID(data["request_id"])
    canonical = json.dumps({"version": 1, "request_id": str(request_id),
                            "operation": "workspace-health"},
                           separators=(",", ":")).encode("ascii")
    # Exact canonical bytes reject duplicate fields, alternative UUID forms,
    # whitespace, and all extra data without a second parser.
    if request != canonical:
        raise ValueError("Noncanonical broker request.")
    return hmac.digest(key, _PROOF_DOMAINS[frame[:len(PREFIX)]] + request, "sha256")
