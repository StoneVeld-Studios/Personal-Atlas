"""CI-only genuine embedded Python and native module path observation."""
from __future__ import annotations

import concurrent.futures
import ctypes as c
import json
import os
import subprocess
import sys
import tempfile
import unittest
from ctypes import wintypes as w
from pathlib import Path
from dataclasses import replace
from unittest.mock import patch

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

from atlas_core.runtime_manifest import (
    ManifestError, build_manifest, signing_message, verify_protected_runtime,
    verify_windows_loader_candidate,
)
from atlas_core.windows_host_token import _bind, _require
from atlas_core.health_mission import Outcome, ReplayError, WorkerAbort
from atlas_core.mission_host import MissionHost
from atlas_core.windows_native_launcher import run_embedded_broker_diagnostic, run_embedded_diagnostic
from atlas_core.workspace_authority import WorkspaceAuthority

# Fixed diagnostic program, not a general runtime command or worker dispatch.
_PROBE = """
import ctypes, hashlib, json, socket, sqlite3, ssl, sys, zlib
print(json.dumps({
    "version": list(sys.version_info[:3]),
    "executable": sys.executable,
    "path": sys.path,
    "isolated": sys.flags.isolated,
    "no_site": sys.flags.no_site,
    "ignore_environment": sys.flags.ignore_environment,
    "site_loaded": "site" in sys.modules,
    "hashlib": hashlib.__file__,
}), flush=True)
sys.stdin.buffer.read(1)
"""


def native_modules(pid: int) -> tuple[Path, set[Path]]:
    """Observe the child process's loaded images from the parent using PSAPI."""
    kernel = c.WinDLL("kernel32", use_last_error=True)
    psapi = c.WinDLL("psapi", use_last_error=True)
    h, d = w.HANDLE, w.DWORD
    open_process = _bind(kernel, "OpenProcess", h, d, w.BOOL, d)
    close = _bind(kernel, "CloseHandle", w.BOOL, h)
    system_directory = _bind(kernel, "GetSystemDirectoryW", w.UINT, w.LPWSTR, w.UINT)
    enumerate_modules = _bind(psapi, "EnumProcessModulesEx", w.BOOL,
                              h, c.POINTER(h), d, c.POINTER(d), d)
    module_name = _bind(psapi, "GetModuleFileNameExW", d, h, h, w.LPWSTR, d)
    system = c.create_unicode_buffer(32768)
    length = system_directory(system, len(system))
    if not 0 < length < len(system):
        raise OSError("Cannot resolve Windows system directory.")
    process = open_process(0x0400 | 0x0010, False, pid)
    _require(bool(process))
    try:
        modules = (h * 1024)()
        needed = d()
        _require(enumerate_modules(process, modules, c.sizeof(modules), c.byref(needed), 3))
        if not 0 < needed.value <= c.sizeof(modules) or needed.value % c.sizeof(h):
            raise OSError("Unexpected native module enumeration size.")
        paths: set[Path] = set()
        for module in modules[:needed.value // c.sizeof(h)]:
            name = c.create_unicode_buffer(32768)
            length = module_name(process, module, name, len(name))
            if not 0 < length < len(name) - 1:
                raise OSError("Cannot resolve loaded module path.")
            paths.add(Path(name.value).resolve(strict=True))
        return Path(system.value).resolve(strict=True), paths
    finally:
        _require(close(process))


@unittest.skipUnless(sys.platform == "win32" and os.environ.get("GITHUB_ACTIONS") == "true"
                     and os.environ.get("ATLAS_WINDOWS_EMBED_ROOT"),
                     "requires independently authenticated CPython embed CI fixture")
class EmbeddedRuntimeTests(unittest.TestCase):
    def test_native_suspended_launcher(self) -> None:
        root = Path(os.environ["ATLAS_WINDOWS_EMBED_ROOT"]).resolve(strict=True)
        key = Ed25519PrivateKey.generate()
        manifest = build_manifest(root, interpreter="runtime/python.exe", release=12)
        args = {"manifest": manifest, "signature": key.sign(signing_message(manifest)),
                "trusted_public_key": key.public_key().public_bytes_raw(),
                "expected_release": 12}
        # Bad signature must not even initialize the launch adapter.
        with patch("atlas_core.windows_native_launcher._LauncherNative") as native:
            with self.assertRaises(ManifestError):
                run_embedded_diagnostic(root, **(args | {"signature": bytes(64)}))
            native.assert_not_called()
        # A native policy failure must terminate the suspended child.
        with patch("atlas_core.windows_native_launcher._LauncherNative.verify_suspended",
                   side_effect=OSError("injected policy refusal")):
            with self.assertRaisesRegex(OSError, "injected policy refusal"):
                run_embedded_diagnostic(root, **args)
        with patch.dict(os.environ, {"PYTHONPATH": "decoy", "PYTHONHOME": "decoy",
                                     "PATH": "decoy"}):
            run_embedded_diagnostic(root, **args)
        self.assertEqual(verify_windows_loader_candidate(root, **args).release, 12)
        with self.assertRaises(ManifestError):
            verify_protected_runtime(root, **args)

    def test_appcontainer_authenticated_broker(self) -> None:
        root = Path(os.environ["ATLAS_WINDOWS_EMBED_ROOT"]).resolve(strict=True)
        key = Ed25519PrivateKey.generate()
        manifest = build_manifest(root, interpreter="runtime/python.exe", release=12)
        args = {"manifest": manifest, "signature": key.sign(signing_message(manifest)),
                "trusted_public_key": key.public_key().public_bytes_raw(),
                "expected_release": 12}
        with tempfile.TemporaryDirectory(prefix="atlas-broker-private-") as directory:
            workspace = Path(directory).resolve()
            note = workspace / "private.md"
            note.write_text("synthetic private content", encoding="utf-8")
            authority = WorkspaceAuthority()
            proposal = authority.select(workspace)
            options = {"authority": authority, "proposal": proposal, "cancelled": lambda: False}
            with patch("atlas_core.windows_native_launcher._AppContainerLauncher") as native:
                with self.assertRaises(ManifestError):
                    run_embedded_broker_diagnostic(root, **(args | {"signature": bytes(64)}), **options)
                native.assert_not_called()
            # Refuse a failed token check before minting/transmitting any key.
            with patch("atlas_core.windows_native_launcher._AppContainerLauncher.verify",
                       side_effect=OSError("injected token refusal")), \
                    patch("atlas_core.windows_native_launcher.secrets.token_bytes") as mint, \
                    patch("atlas_core.workspace_broker.probe_directory") as probe:
                with self.assertRaisesRegex(OSError, "injected token refusal"):
                    run_embedded_broker_diagnostic(root, **args, **options)
                mint.assert_not_called()
                probe.assert_not_called()
            with patch("atlas_core.windows_native_launcher.proof_for_frame", return_value=bytes(32)), \
                    patch("atlas_core.workspace_broker.probe_directory") as probe:
                with self.assertRaisesRegex(OSError, "Worker proof rejected"):
                    run_embedded_broker_diagnostic(root, **args, **options)
                probe.assert_not_called()
            result = run_embedded_broker_diagnostic(root, **args, **options)
            self.assertTrue(result.readable_directory)
            self.assertEqual(result.platform, "windows")
            self.assertEqual(note.read_text(encoding="utf-8"), "synthetic private content")
            with patch("atlas_core.windows_native_launcher._suspended") as launch:
                with self.assertRaises(WorkerAbort) as failure:
                    run_embedded_broker_diagnostic(root, **args, **(options | {"cancelled": lambda: True}))
                self.assertEqual(failure.exception.outcome, Outcome.CANCELLED)
                launch.assert_not_called()
        self.assertEqual(verify_windows_loader_candidate(root, **args).release, 12)

    def test_ledger_backed_appcontainer_broker(self) -> None:
        root = Path(os.environ["ATLAS_WINDOWS_EMBED_ROOT"]).resolve(strict=True)
        signing_key = Ed25519PrivateKey.generate()
        manifest = build_manifest(root, interpreter="runtime/python.exe", release=12)
        args = {"root": root, "manifest": manifest,
                "signature": signing_key.sign(signing_message(manifest)),
                "trusted_public_key": signing_key.public_key().public_bytes_raw(),
                "expected_release": 12}
        key = b"synthetic-session-key-32-bytes!!"
        with tempfile.TemporaryDirectory(prefix="atlas-broker-ledger-") as directory:
            base = Path(directory).resolve()
            workspace, data = base / "workspace", base / "data"
            workspace.mkdir()
            data.mkdir()
            note = workspace / "private.md"
            note.write_text("synthetic private note", encoding="utf-8")
            with MissionHost(data) as host:
                request = host.select_workspace(workspace)
                with patch("atlas_core.windows_native_launcher.secrets.token_bytes", return_value=key):
                    receipt = host.run_windows_broker_diagnostic(request, **args)
                self.assertEqual(receipt.outcome, Outcome.COMPLETE, receipt.reason)
                self.assertEqual(receipt.health.platform, "windows")
                with self.assertRaises(ReplayError):
                    host.run_windows_broker_diagnostic(request, **args)
            with MissionHost(data) as host:
                fresh = replace(host.select_workspace(workspace), request_id=request.request_id)
                with patch("atlas_core.windows_native_launcher.run_embedded_broker_diagnostic") as launch:
                    with self.assertRaises(ReplayError):
                        host.run_windows_broker_diagnostic(fresh, **args)
                    launch.assert_not_called()
            raw = (data / "health-host.sqlite3").read_bytes()
            for private in (key, key.hex().encode(), str(workspace).encode(),
                            b"synthetic private note"):
                self.assertNotIn(private, raw)
            self.assertEqual(note.read_text(encoding="utf-8"), "synthetic private note")

    def test_signed_embedded_runtime_and_observed_dependencies(self) -> None:
        root = Path(os.environ["ATLAS_WINDOWS_EMBED_ROOT"]).resolve(strict=True)
        self.assertEqual(root.parent, Path(os.environ["ProgramFiles"]).resolve())
        self.assertTrue(root.name.startswith("atlas-runtime-test."))
        key = Ed25519PrivateKey.generate()
        manifest = build_manifest(root, interpreter="runtime/python.exe", release=12)
        args = {"manifest": manifest, "signature": key.sign(signing_message(manifest)),
                "trusted_public_key": key.public_key().public_bytes_raw(),
                "expected_release": 12}
        verified = verify_windows_loader_candidate(root, **args)
        self.assertEqual(verified.release, 12)
        runtime = root / "runtime"
        signed_images = {root / name for name in json.loads(manifest)["files"]
                         if name.lower().endswith((".exe", ".dll", ".pyd"))}
        with tempfile.TemporaryDirectory(prefix="atlas-loader-decoy-") as directory:
            decoy = Path(directory).resolve()
            for name in ("hashlib.py", "sitecustomize.py"):
                (decoy / name).write_text("raise RuntimeError('unexpected module search')\n",
                                         encoding="ascii")
            env = {key: os.environ[key] for key in ("SystemRoot", "WINDIR")
                   if key in os.environ}
            env.update(PYTHONPATH=str(decoy), PYTHONHOME=str(decoy), PATH=str(decoy))
            with subprocess.Popen(
                [str(verified.interpreter), "-I", "-S", "-B", "-c", _PROBE],
                cwd=decoy, env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                stderr=subprocess.PIPE, creationflags=subprocess.CREATE_NO_WINDOW,
            ) as process:
                self.assertIsNotNone(process.stdout)
                with concurrent.futures.ThreadPoolExecutor(max_workers=1) as executor:
                    try:
                        line = executor.submit(process.stdout.readline, 16385).result(timeout=15)
                        self.assertTrue(0 < len(line) <= 16384, "No bounded probe response.")
                        evidence = json.loads(line)
                        self.assertEqual(evidence["version"], [3, 12, 10])
                        self.assertEqual(Path(evidence["executable"]).resolve(), verified.interpreter)
                        self.assertEqual([Path(path).resolve() for path in evidence["path"]],
                                         [runtime / "python312.zip", runtime])
                        self.assertEqual([evidence[k] for k in ("isolated", "no_site",
                                                               "ignore_environment")], [1, 1, 1])
                        self.assertFalse(evidence["site_loaded"])
                        self.assertTrue(Path(evidence["hashlib"]).is_relative_to(runtime / "python312.zip"))
                        system, modules = native_modules(process.pid)
                        self.assertIn(verified.interpreter, modules)
                        self.assertIn(runtime / "python312.dll", modules)
                        self.assertIn(runtime / "_ssl.pyd", modules)
                        self.assertIn(runtime / "_socket.pyd", modules)
                        self.assertIn(runtime / "_sqlite3.pyd", modules)
                        for module in modules:
                            self.assertTrue(module in signed_images or module.is_relative_to(system),
                                            f"Unexpected loaded image: {module.name}")
                        process.communicate(input=b"x", timeout=10)
                        self.assertEqual(process.returncode, 0)
                    finally:
                        if process.poll() is None:
                            process.kill()
                            process.wait(timeout=10)
        self.assertEqual(verify_windows_loader_candidate(root, **args).release, 12)
        with self.assertRaises(ManifestError):
            verify_protected_runtime(root, **args)


if __name__ == "__main__":
    unittest.main()
