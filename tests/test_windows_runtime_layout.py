"""Windows embedded Python layout and native NTFS stream acceptance tests."""
from __future__ import annotations

import os
import sys
import unittest
from pathlib import Path

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

from atlas_core.runtime_manifest import (
    ManifestError, build_manifest, signing_message, verify_bundle,
    verify_windows_installation_candidate, verify_windows_loader_candidate,
    verify_protected_runtime,
)
from atlas_core.windows_runtime_layout import (
    INTERPRETER, PATH_POLICY, WindowsRuntimeLayoutError,
    _REQUIRED, validate_layout, validate_path_policy,
)


def authorization(root: Path) -> dict:
    """Sign only disposable synthetic fixtures with an ephemeral test key."""
    manifest = build_manifest(root, interpreter=INTERPRETER, release=11)
    key = Ed25519PrivateKey.generate()
    return {"manifest": manifest, "signature": key.sign(signing_message(manifest)),
            "trusted_public_key": key.public_key().public_bytes_raw(),
            "expected_release": 11}


class WindowsRuntimeLayoutTests(unittest.TestCase):
    def test_flat_layout_accepts_signed_native_dependencies(self) -> None:
        validate_layout(INTERPRETER, _REQUIRED | {
            "runtime/python3.dll", "runtime/_socket.pyd", "runtime/LICENSE.txt",
        })

    def test_missing_or_unexpected_layout_rejected(self) -> None:
        for path in _REQUIRED:
            with self.subTest(path=path), self.assertRaises(WindowsRuntimeLayoutError):
                validate_layout(INTERPRETER, _REQUIRED - {path})
        for path in ("runtime/pythonw.exe", "runtime/pyvenv.cfg", "runtime/python._pth",
                     "runtime/site-packages/evil.pyd", "runtime/sitecustomize.py",
                     "runtime/other.zip", "runtime/Lib/os.py"):
            with self.subTest(path=path), self.assertRaises(WindowsRuntimeLayoutError):
                validate_layout(INTERPRETER, _REQUIRED | {path})
        with self.assertRaises(WindowsRuntimeLayoutError):
            validate_layout("runtime/python312.dll", _REQUIRED)

    def test_exact_startup_policy(self) -> None:
        validate_path_policy(b"python312.zip\n.\n")
        validate_path_policy(b"python312.zip\r\n.\r\n")
        for data in (b"python312.zip\n.\nimport site\n",
                     b"python312.zip\n..\n", b"python312.zip\nC:/Users/Public\n",
                     b"python312.zip\n.\nextra\n", b"\xef\xbb\xbfpython312.zip\n.\n",
                     b"python312.zip\n.\x00\n", b"python312.zip\n", b""):
            with self.subTest(data=data), self.assertRaises(WindowsRuntimeLayoutError):
                validate_path_policy(data)

    @unittest.skipIf(sys.platform == "win32", "non-Windows refusal")
    def test_non_windows_loader_candidate_refused(self) -> None:
        with self.assertRaises(ManifestError):
            verify_windows_loader_candidate(Path("."), b"", b"",
                                            trusted_public_key=b"", expected_release=11)

    @unittest.skipUnless(sys.platform == "win32" and os.environ.get("GITHUB_ACTIONS") == "true"
                         and os.environ.get("ATLAS_WINDOWS_LOADER_ROOT"),
                         "requires dedicated CI loader fixture")
    def test_native_signed_layout_and_named_stream_refusal(self) -> None:
        root = Path(os.environ["ATLAS_WINDOWS_LOADER_ROOT"]).resolve(strict=True)
        self.assertTrue(root.name.startswith("atlas-runtime-test."))
        self.assertEqual(root.parent, Path(os.environ["ProgramFiles"]).resolve())
        args = authorization(root)
        self.assertEqual(verify_windows_loader_candidate(root, **args).release, 11)
        # Named data streams do not affect the ordinary signed content.
        # Inspect the runtime file, nested directory and root independently.
        for path in (root / "worker.pyz", root / "runtime", root):
            with self.subTest(path=path):
                stream = str(path) + ":atlas-test-stream"
                with open(stream, "xb") as handle:
                    handle.write(b"synthetic alternate stream")
                try:
                    self.assertEqual(verify_bundle(root, **args).release, 11)
                    with self.assertRaisesRegex(ManifestError, "data stream"):
                        verify_windows_installation_candidate(root, **args)
                finally:
                    os.unlink(stream)
                self.assertEqual(verify_windows_loader_candidate(root, **args).release, 11)
        # A genuinely signed but unsafe startup configuration must also fail.
        policy = root / PATH_POLICY
        original = policy.read_bytes()
        try:
            policy.write_bytes(b"python312.zip\n.\nimport site\n")
            unsafe_args = authorization(root)
            self.assertEqual(verify_windows_installation_candidate(root, **unsafe_args).release, 11)
            with self.assertRaisesRegex(ManifestError, "startup path policy"):
                verify_windows_loader_candidate(root, **unsafe_args)
        finally:
            policy.write_bytes(original)
        self.assertEqual(verify_windows_loader_candidate(root, **args).release, 11)
        with self.assertRaises(ManifestError):
            verify_protected_runtime(root, **args)


if __name__ == "__main__":
    unittest.main()
