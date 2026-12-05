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
            curl = Path(os.environ["SystemRoot"]) / "System32" / "curl.exe"
            flags = ("-q", "--noproxy", "*", "--max-time", "3", "--silent")
            # curl's documented file protocol opens and reads real files;
            # output is an actual file, not a possibly restricted NUL device.
            system_source = curl.as_uri()
            for url in (source.as_uri(), system_source):
                result = subprocess.run(
                    [str(curl), *flags, "--output", str(target), url],
                    capture_output=True, timeout=10, check=False,
                )
                self.assertEqual(result.returncode, 0, result.stderr)
                target.unlink()
            # The same isolated process can read a shared OS executable
            # and write its own container storage (positive control).
            self.assertEqual(_run_diagnostic("curl.exe", (
                *flags, "--output", "@profile-output", system_source)), 0)
            # 37: cannot read local file; 23: cannot write output file.
            self.assertEqual(_run_diagnostic("curl.exe", (
                *flags, "--output", "@profile-output", source.as_uri())), 37)
            self.assertEqual(_run_diagnostic("curl.exe", (
                *flags, "--output", str(target), system_source)), 23)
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
