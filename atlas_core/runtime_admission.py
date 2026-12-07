"""Trusted application release pins for worker-runtime admission evidence.

Never load policy from a candidate bundle, user preferences, IPC, environment
variables or downloaded metadata. The application package carrying this code
must itself be authenticated before it can act as a trust anchor.
"""
from __future__ import annotations

import hashlib
import hmac
from dataclasses import dataclass
from pathlib import Path

from .runtime_manifest import (
    ManifestError, host_target, signing_message, verify_protected_runtime,
    verify_windows_loader_candidate,
)
from .windows_host_token import WindowsHostTokenError, check_windows_host_token

_TARGETS = frozenset({"linux-x86_64", "linux-arm64", "win32-x86_64", "win32-arm64"})


@dataclass(frozen=True, slots=True)
class _ReleasePin:
    target: str
    release: int
    public_key: bytes
    manifest_sha256: bytes


# Release engineering must add an independently reviewed public key and exact
# manifest digest to the authenticated application build. No production key
# or release has been approved. Tests patch this private constant in-process
# with ephemeral pins; there is deliberately no runtime configuration loader.
_RELEASE_PINS: tuple[_ReleasePin, ...] = ()


@dataclass(frozen=True, slots=True)
class RuntimeEvidence:
    """Content-free admission result, not a capability or permission to execute."""
    target: str
    release: int
    file_count: int
    manifest_sha256: str


def _pin_for(target: str) -> _ReleasePin:
    """Refuse ambiguous, placeholder or malformed application policy."""
    if type(_RELEASE_PINS) is not tuple or len(_RELEASE_PINS) > len(_TARGETS):
        raise ManifestError("Invalid application release policy.")
    seen: set[str] = set()
    selected = None
    for pin in _RELEASE_PINS:
        if (type(pin) is not _ReleasePin or type(pin.target) is not str
                or pin.target not in _TARGETS or pin.target in seen
                or type(pin.release) is not int or not 1 <= pin.release <= 2**53 - 1
                or type(pin.public_key) is not bytes or len(pin.public_key) != 32
                or not any(pin.public_key)
                or type(pin.manifest_sha256) is not bytes or len(pin.manifest_sha256) != 32
                or not any(pin.manifest_sha256)):
            raise ManifestError("Invalid application release policy.")
        seen.add(pin.target)
        if pin.target == target:
            selected = pin
    if selected is None:
        raise ManifestError("No approved runtime release for this application target.")
    return selected


def admit_installed_runtime(root: Path, manifest: bytes, signature: bytes) -> RuntimeEvidence:
    """Check a worker candidate at a trusted native install root, without launch.

    The caller supplies the candidate and detached metadata, never its own
    verification key or acceptable release. Admission must be repeated by a
    future trusted launcher; this evidence is neither a file lock nor a token.
    """
    target = host_target()
    pin = _pin_for(target)
    # Bound input and reject substitution before inspecting the installation.
    signing_message(manifest)
    if type(signature) is not bytes or len(signature) != 64:
        raise ManifestError("Invalid runtime signature size.")
    if not hmac.compare_digest(hashlib.sha256(manifest).digest(), pin.manifest_sha256):
        raise ManifestError("Runtime manifest does not match the approved release.")
    if target.startswith("linux-"):
        verified = verify_protected_runtime(
            root, manifest, signature, trusted_public_key=pin.public_key,
            expected_release=pin.release,
        )
    elif target.startswith("win32-"):
        try:
            user = check_windows_host_token()
            verified = verify_windows_loader_candidate(
                root, manifest, signature, trusted_public_key=pin.public_key,
                expected_release=pin.release,
            )
            if check_windows_host_token() != user:
                raise ManifestError("Windows host identity changed during admission.")
        except WindowsHostTokenError as exc:
            raise ManifestError("Ordinary Windows host required.") from exc
    else:
        raise ManifestError("Unsupported runtime target.")
    return RuntimeEvidence(verified.target, verified.release, verified.file_count,
                           verified.manifest_sha256)
