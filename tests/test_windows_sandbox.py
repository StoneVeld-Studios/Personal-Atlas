"""Native security acceptance using disposable fixtures, never user data."""
from __future__ import annotations

import os
import subprocess
import sys
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

from atlas_core.windows_sandbox import _run_diagnostic


@unittest.skipUnless(sys.platform == "win32", "requires native Windows")
class WindowsSandboxTests(unittest.TestCase):
    def test_verified_appcontainer_and_creation_time_job(self) -> None:
        self.assertEqual(_run_diagnostic("cmd.exe", ("exit /b 37",)), 37)

    def test_private_file_read_and_write_denied(self) -> None:
        with tempfile.TemporaryDirectory(prefix="atlas-sandbox-") as temp:
            root = Path(temp)
            source = root / "private.txt"
            target = root / "attempt.txt"
            source.write_text("synthetic-private-fixture\n", encoding="utf-8")
            cmd = Path(os.environ["SystemRoot"]) / "System32" / "cmd.exe"
            read = f'set /p ATLAS_PROBE=<"{source}" && exit /b 37 || exit /b 38'
            write = f'echo synthetic>"{target}" && exit /b 37 || exit /b 38'
            # Verify the same commands can succeed with the normal token.
            for command in (read, write):
                result = subprocess.run(
                    f'"{cmd}" /d /q /s /c "{command}"',
                    executable=str(cmd), capture_output=True, timeout=10, check=False,
                )
                self.assertEqual(result.returncode, 37, result.stderr)
            target.unlink()
            # A no-handle sandbox may not open the NUL device. Instead,
            # confirm the same read/write commands against its own profile
            # storage. Refuse to write unless the OS redirected LOCALAPPDATA.
            control = (
                r'if /i not "%LOCALAPPDATA:~-3%"=="\AC" exit /b 39 & '
                r'echo control>"%LOCALAPPDATA%\atlas-diagnostic.txt" && '
                r'set /p ATLAS_PROBE=<"%LOCALAPPDATA%\atlas-diagnostic.txt" '
                r'&& exit /b 37 || exit /b 38'
            )
            self.assertEqual(_run_diagnostic("cmd.exe", (control,)), 37)
            self.assertEqual(_run_diagnostic("cmd.exe", (read,)), 38)
            self.assertEqual(_run_diagnostic("cmd.exe", (write,)), 38)
            self.assertFalse(target.exists())
            self.assertEqual(source.read_text(encoding="utf-8"),
                             "synthetic-private-fixture\n")

    def test_network_loopback_denied(self) -> None:
        hits: list[str] = []

        class Handler(BaseHTTPRequestHandler):
            def do_GET(self) -> None:
                hits.append(self.path)
                self.send_response(204)
                self.end_headers()

            def log_message(self, *_args: object) -> None:
                pass

        with HTTPServer(("127.0.0.1", 0), Handler) as server:
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                url = f"http://127.0.0.1:{server.server_port}/fixture"
                args = ("-q", "--noproxy", "*", "--max-time", "3", "--silent", url)
                curl = Path(os.environ["SystemRoot"]) / "System32" / "curl.exe"
                result = subprocess.run([str(curl), *args], capture_output=True,
                                        timeout=10, check=False)
                self.assertEqual(result.returncode, 0, result.stderr)
                self.assertEqual(hits, ["/fixture"])
                self.assertEqual(_run_diagnostic("curl.exe", ("--version",)), 0)
                self.assertIn(_run_diagnostic("curl.exe", args), (7, 28))
                self.assertEqual(hits, ["/fixture"])
            finally:
                server.shutdown()
                thread.join(timeout=5)


@unittest.skipIf(sys.platform == "win32", "non-Windows refusal")
class UnsupportedSandboxTests(unittest.TestCase):
    def test_refuses_non_windows(self) -> None:
        with self.assertRaises(OSError):
            _run_diagnostic("cmd.exe", ("exit /b 37",))


if __name__ == "__main__":
    unittest.main()
