"""Exact application pins and native protected-install admission; no execution."""
from __future__ import annotations

import hashlib
import json
import os
import shutil
import sys
import tempfile
import unittest
from dataclasses import replace
from pathlib import Path
from unittest.mock import patch

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

from atlas_core.runtime_admission import _ReleasePin, admit_installed_runtime
from atlas_core.runtime_manifest import (
    MAX_MANIFEST, ManifestError, VerifiedRuntime, build_manifest, host_target, signing_message,
)
from atlas_core.windows_host_token import WindowsHostTokenError

_RELEASE = 19
_POLICY = "atlas_core.runtime_admission._RELEASE_PINS"


def signed_fixture(root: Path, *, release: int = _RELEASE,
                   key: Ed25519PrivateKey | None = None) -> tuple[_ReleasePin, bytes, bytes]:
    key = key or Ed25519PrivateKey.generate()
    interpreter = "runtime/python.exe" if sys.platform == "win32" else "runtime/python"
    manifest = build_manifest(root, interpreter=interpreter, release=release)
    pin = _ReleasePin(host_target(), release, key.public_key().public_bytes_raw(),
                      hashlib.sha256(manifest).digest())
    return pin, manifest, key.sign(signing_message(manifest))


class RuntimeAdmissionTests(unittest.TestCase):
    def setUp(self) -> None:
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name).resolve()
        runtime = self.root / "runtime"
        runtime.mkdir()
        self.interpreter = runtime / ("python.exe" if sys.platform == "win32" else "python")
        self.interpreter.write_bytes(b"synthetic interpreter")
        self.interpreter.chmod(0o755)
        (self.root / "worker.pyz").write_bytes(b"synthetic worker")
        if sys.platform == "win32":
            for name in ("python312.dll", "python312.zip", "vcruntime140.dll"):
                (runtime / name).write_bytes(b"synthetic dependency")
            (runtime / "python312._pth").write_bytes(b"python312.zip\n.\n")
        self.key = Ed25519PrivateKey.generate()
        self.pin, self.manifest, self.signature = signed_fixture(self.root, key=self.key)

    def test_default_denies_even_genuinely_signed_candidate(self) -> None:
        with patch.dict(os.environ, {"ATLAS_RUNTIME_RELEASE": str(_RELEASE),
                                     "ATLAS_RUNTIME_PUBLIC_KEY": self.pin.public_key.hex()}):
            with patch("atlas_core.runtime_manifest._inventory") as inventory:
                with self.assertRaisesRegex(ManifestError, "No approved runtime"):
                    admit_installed_runtime(self.root, self.manifest, self.signature)
                inventory.assert_not_called()

    def test_policy_validation_refuses_duplicates_placeholder_and_wrong_target(self) -> None:
        for pins in ((self.pin, self.pin), (replace(self.pin, release=True),),
                     (replace(self.pin, public_key=bytes(32)),),
                     (replace(self.pin, manifest_sha256=bytes(32)),),
                     (replace(self.pin, target="unknown"),), [self.pin]):
            with self.subTest(pins=pins), patch(_POLICY, pins):
                with self.assertRaisesRegex(ManifestError, "Invalid application release policy"):
                    admit_installed_runtime(self.root, self.manifest, self.signature)
        other = "win32-arm64" if self.pin.target != "win32-arm64" else "linux-x86_64"
        with patch(_POLICY, (replace(self.pin, target=other),)):
            with self.assertRaisesRegex(ManifestError, "No approved runtime"):
                admit_installed_runtime(self.root, self.manifest, self.signature)

    def test_older_newer_and_same_release_resigned_candidates_rejected(self) -> None:
        with patch(_POLICY, (self.pin,)), patch("atlas_core.runtime_manifest._inventory") as inventory:
            for release in (_RELEASE - 1, _RELEASE + 1):
                # A valid signature from the very same key is insufficient.
                manifest = self.manifest.replace(b'"release":19', f'"release":{release}'.encode())
                signature = self.key.sign(signing_message(manifest))
                with self.assertRaisesRegex(ManifestError, "approved release"):
                    admit_installed_runtime(self.root, manifest, signature)
            # Different bytes, same release and signer.
            alternate = json.loads(self.manifest)
            alternate["files"]["worker.pyz"]["sha256"] = hashlib.sha256(b"alternate worker").hexdigest()
            changed = json.dumps(alternate, sort_keys=True, separators=(",", ":")).encode("ascii")
            with self.assertRaisesRegex(ManifestError, "approved release"):
                admit_installed_runtime(self.root, changed, self.key.sign(signing_message(changed)))
            inventory.assert_not_called()

    def test_bounds_and_no_caller_authority(self) -> None:
        with patch(_POLICY, (self.pin,)):
            for manifest, signature in ((b"x" * (MAX_MANIFEST + 1), self.signature),
                                        (self.manifest, b"short")):
                with self.assertRaises(ManifestError):
                    admit_installed_runtime(self.root, manifest, signature)
            with self.assertRaises(TypeError):
                admit_installed_runtime(self.root, self.manifest, self.signature,
                                        trusted_public_key=self.pin.public_key)  # type: ignore[call-arg]

    def test_wrong_signer_refused_before_bundle_io(self) -> None:
        signature = Ed25519PrivateKey.generate().sign(signing_message(self.manifest))
        with patch(_POLICY, (self.pin,)), patch("atlas_core.runtime_manifest._inventory") as inventory:
            # Credential evidence is tested natively below. Only bypass the
            # current CI process's host credentials to inspect signature order.
            with patch("atlas_core.runtime_manifest.check_linux_host_credentials"), patch(
                "atlas_core.runtime_admission.check_windows_host_token", return_value="fixture"
            ):
                with self.assertRaisesRegex(ManifestError, "signature rejected"):
                    admit_installed_runtime(self.root, self.manifest, signature)
            inventory.assert_not_called()

    def test_windows_branch_requires_token_before_and_after_loader(self) -> None:
        target = "win32-x86_64"
        pin = replace(self.pin, target=target)
        evidence = VerifiedRuntime(self.root, self.interpreter, self.root / "worker.pyz",
                                   _RELEASE, target, 2, self.pin.manifest_sha256.hex())
        with patch(_POLICY, (pin,)), patch("atlas_core.runtime_admission.host_target", return_value=target), patch(
            "atlas_core.runtime_admission.verify_windows_loader_candidate", return_value=evidence
        ) as loader, patch("atlas_core.runtime_admission.check_windows_host_token") as token:
            token.side_effect = WindowsHostTokenError("elevated")
            with self.assertRaises(ManifestError):
                admit_installed_runtime(self.root, self.manifest, self.signature)
            loader.assert_not_called()
            token.side_effect = ("user1", "user2")
            with self.assertRaisesRegex(ManifestError, "identity changed"):
                admit_installed_runtime(self.root, self.manifest, self.signature)
            token.side_effect = ("user1", "user1")
            result = admit_installed_runtime(self.root, self.manifest, self.signature)
            self.assertEqual(result.target, target)
            self.assertFalse(hasattr(result, "root"))
            self.assertFalse(hasattr(result, "interpreter"))
            loader.assert_called_with(self.root, self.manifest, self.signature,
                                      trusted_public_key=pin.public_key, expected_release=pin.release)

    @unittest.skipUnless(os.environ.get("ATLAS_PROTECTED_TEST_ROOT") and sys.platform == "linux",
                         "requires protected Linux CI fixture")
    def test_native_linux_exact_release_and_writable_twin(self) -> None:
        root = Path(os.environ["ATLAS_PROTECTED_TEST_ROOT"]).resolve(strict=True)
        bad = Path(os.environ["ATLAS_UNPROTECTED_TEST_ROOT"]).resolve(strict=True)
        pin, manifest, signature = signed_fixture(root)
        with patch(_POLICY, (pin,)):
            result = admit_installed_runtime(root, manifest, signature)
            self.assertEqual(result.release, _RELEASE)
            self.assertEqual(result.manifest_sha256, pin.manifest_sha256.hex())
            with self.assertRaises(ManifestError):
                admit_installed_runtime(bad, manifest, signature)

    @unittest.skipUnless(os.environ.get("ATLAS_WINDOWS_ADMISSION_ROOT") and sys.platform == "win32",
                         "requires real ordinary Windows CI process")
    def test_native_windows_exact_release_and_writable_twin(self) -> None:
        root = Path(os.environ["ATLAS_WINDOWS_ADMISSION_ROOT"]).resolve(strict=True)
        pin, manifest, signature = signed_fixture(root)
        with patch(_POLICY, (pin,)):
            result = admit_installed_runtime(root, manifest, signature)
            self.assertEqual(result.release, _RELEASE)
            self.assertEqual(result.manifest_sha256, pin.manifest_sha256.hex())
            twin = self.root / "writable"
            shutil.copytree(root, twin)
            with self.assertRaises(ManifestError):
                admit_installed_runtime(twin, manifest, signature)


if __name__ == "__main__":
    unittest.main()
