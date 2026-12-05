"""Native Windows job acceptance tests against disposable child processes."""
from __future__ import annotations

import subprocess
import sys
import unittest

from atlas_core.windows_job import WindowsJob


@unittest.skipUnless(sys.platform == "win32", "requires native Windows")
class WindowsJobTests(unittest.TestCase):
    def child(self, code: str) -> subprocess.Popen[bytes]:
        process = subprocess.Popen(
            [sys.executable, "-I", "-S", "-B", "-c",
             "import sys; sys.stdin.buffer.read();\n" + code],
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
        )
        self.addCleanup(self.cleanup_child, process)
        return process

    @staticmethod
    def cleanup_child(process: subprocess.Popen[bytes]) -> None:
        if process.poll() is None:
            process.kill()
        process.communicate(timeout=5)

    def test_active_process_limit_denies_descendant(self) -> None:
        process = self.child(
            "import subprocess\n"
            "try:\n"
            "    child = subprocess.Popen([sys.executable, '-I', '-S', '-c', 'pass'])\n"
            "except OSError:\n"
            "    print('DENIED')\n"
            "else:\n"
            "    child.wait(timeout=5)\n"
            "    print('DENIED' if child.returncode != 0 else 'ALLOWED')\n"
        )
        job = WindowsJob()
        self.addCleanup(job.close)
        job.assign(process.pid)
        stdout, stderr = process.communicate(input=b"{}", timeout=10)
        self.assertEqual(process.returncode, 0, stderr)
        self.assertEqual(stdout.strip(), b"DENIED")

    def test_close_kills_blocked_child(self) -> None:
        process = self.child("print('COMPLETED', flush=True)")
        job = WindowsJob()
        self.addCleanup(job.close)
        job.assign(process.pid)
        self.assertIsNone(process.poll())
        # stdin remains open: the child cannot complete its normal path.
        # Windows may report exit code zero for kill-on-close; termination
        # and absence of the completion marker are the relevant evidence.
        job.close()
        process.wait(timeout=10)
        assert process.stdout is not None
        self.assertEqual(process.stdout.read(), b"")
        job.close()  # Idempotent when already closed.


@unittest.skipIf(sys.platform == "win32", "non-Windows refusal")
class UnsupportedJobTests(unittest.TestCase):
    def test_non_windows_refuses(self) -> None:
        with self.assertRaises(OSError):
            WindowsJob()


if __name__ == "__main__":
    unittest.main()
