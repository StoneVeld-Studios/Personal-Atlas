"""Ordinary-user desktop lifecycle and exact receipt contract, no dispatch."""
from __future__ import annotations

import multiprocessing
import os
import sqlite3
import sys
import tempfile
import unittest
from contextlib import closing
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

from atlas_core.cause_kernel import Proposal
from atlas_core.desktop_host import desktop_host
from atlas_core.health_mission import MissionError, Outcome, Receipt, ReceiptLedger, ReplayError
from atlas_core.host_credentials import HostCredentialError, check_linux_host_credentials
from atlas_core.host_storage import HostStorageError, _ordinary_user
from atlas_core.mission_host import HostBusy
from atlas_core.registry import HealthResult, host_platform
from atlas_core.windows_installation import WindowsInstallationError, _check_private_ace


def _crashed_desktop(root: Path, proposal: Proposal) -> None:
    """Leave a committed reservation under a real desktop-owner lease."""
    with desktop_host(root):
        ReceiptLedger(root / "mission-host" / "health-host.sqlite3").reserve(proposal)
        os._exit(0)


class AdmissionTests(unittest.TestCase):
    def test_privilege_refusal_precedes_directory_creation(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory).resolve()
            with patch("atlas_core.host_storage._ordinary_user", side_effect=HostCredentialError("refused")):
                with self.assertRaises(HostStorageError):
                    with desktop_host(root):
                        self.fail("Privileged host admitted")
            self.assertFalse((root / "mission-host").exists())

    def test_native_credential_gate(self) -> None:
        try:
            _ordinary_user()
        except (ValueError, MissionError):
            if os.environ.get("ATLAS_REQUIRE_ORDINARY_HOST") == "1":
                self.fail("Required ordinary-user desktop fixture was refused")
            with tempfile.TemporaryDirectory() as directory:
                root = Path(directory).resolve()
                with self.assertRaises(HostStorageError):
                    with desktop_host(root):
                        self.fail("Privileged host admitted")
                self.assertFalse((root / "mission-host").exists())

    def test_windows_private_acl_policy(self) -> None:
        user = "S-1-5-21-1-2-3-1001"
        for sid in (user, "S-1-5-18", "S-1-5-32-544", "S-1-3-4"):
            _check_private_ace(0, 3, sid, user)
        _check_private_ace(0, 8, "S-1-3-0", user)
        for sid in ("S-1-1-0", "S-1-5-32-545", "S-1-3-0", "S-1-5-21-1-2-3-1002"):
            with self.assertRaises(WindowsInstallationError):
                _check_private_ace(0, 0, sid, user)

    @unittest.skipUnless(sys.platform == "linux", "Linux credential policy")
    def test_root_groups_and_capabilities_refused(self) -> None:
        from io import StringIO
        with patch("os.getresuid", return_value=(1000, 1000, 1000)), patch("os.getresgid", return_value=(1000, 1000, 1000)):
            with patch("os.getgroups", return_value=[0]), self.assertRaises(HostCredentialError):
                check_linux_host_credentials()
            with patch("os.getgroups", return_value=[1000]), patch("builtins.open", return_value=StringIO(
                "CapEff:\t0\nCapPrm:\t0\nCapAmb:\t0\nCapInh:\t1\n"
            )), self.assertRaises(HostCredentialError):
                check_linux_host_credentials()


class DesktopLifecycleTests(unittest.TestCase):
    def setUp(self) -> None:
        try:
            _ordinary_user()
        except (ValueError, MissionError):
            if os.environ.get("ATLAS_REQUIRE_ORDINARY_HOST") == "1" or (sys.platform == "linux" and os.environ.get("GITHUB_ACTIONS") == "true"):
                self.fail("Required ordinary-user desktop fixture was refused")
            self.skipTest("Current process is not an admitted ordinary host")
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name).resolve()
        self.directory = self.root / "mission-host"
        self.ledger = self.directory / "health-host.sqlite3"

    def rows(self) -> list[tuple]:
        with closing(sqlite3.connect(self.ledger)) as conn:
            return conn.execute("SELECT * FROM health_receipts ORDER BY rowid").fetchall()

    def test_fixed_path_exclusive_lifetime_and_no_execution(self) -> None:
        with desktop_host(self.root) as startup:
            self.assertEqual(startup.recovered_count, 0)
            self.assertFalse(hasattr(startup, "run"))
            self.assertEqual(set(p.name for p in self.directory.iterdir()),
                             {"health-host.lock", "health-host.sqlite3"})
            self.assertEqual(self.rows(), [])
            with self.assertRaises(HostBusy):
                with desktop_host(self.root):
                    self.fail("Second owner admitted")
        with desktop_host(self.root) as startup:
            self.assertEqual(startup.recovered_count, 0)
        self.assertEqual(self.rows(), [])
        if sys.platform == "linux":
            self.assertEqual(self.directory.stat().st_mode & 0o777, 0o700)
            for path in self.directory.iterdir():
                self.assertEqual(path.stat().st_mode & 0o777, 0o600)

    def test_crash_recovers_only_pending_and_preserves_replay_protection(self) -> None:
        complete, pending = (Proposal(uuid4(), uuid4(), 1) for _ in range(2))
        with desktop_host(self.root):
            ledger = ReceiptLedger(self.ledger)
            ledger.reserve(complete)
            ledger.finish(Receipt(complete.request_id, Outcome.COMPLETE, "inspection_complete",
                                  health=HealthResult(True, host_platform())))
        before = self.rows()[0]
        child = multiprocessing.get_context("spawn").Process(target=_crashed_desktop, args=(self.root, pending))
        child.start()
        try:
            child.join(15)
            self.assertFalse(child.is_alive())
            self.assertEqual(child.exitcode, 0)
            self.assertEqual(self.rows()[1][4:], ("pending", "reserved", None))
            with desktop_host(self.root) as startup:
                self.assertEqual(startup.recovered_count, 1)
                self.assertEqual(self.rows()[0], before)
                self.assertEqual(self.rows()[1][4:], ("failed", "interrupted", None))
                with self.assertRaises(ReplayError):
                    ReceiptLedger(self.ledger).reserve(pending)
            with desktop_host(self.root) as startup:
                self.assertEqual(startup.recovered_count, 0)
        finally:
            if child.is_alive():
                child.kill()
                child.join()
            child.close()

    def test_bad_schema_and_incompatible_pending_are_not_rewritten(self) -> None:
        with desktop_host(self.root):
            pass
        proposal = Proposal(uuid4(), uuid4(), 1)
        ReceiptLedger(self.ledger).reserve(proposal)
        with closing(sqlite3.connect(self.ledger)) as conn, conn:
            conn.execute("UPDATE health_receipts SET policy_version=2")
        previous = self.rows()
        with self.assertRaises(MissionError):
            with desktop_host(self.root):
                self.fail("Unsupported receipt accepted")
        self.assertEqual(self.rows(), previous)
        with closing(sqlite3.connect(self.ledger)) as conn, conn:
            conn.execute("UPDATE health_receipts SET policy_version=1")
            conn.execute("CREATE TRIGGER unexpected AFTER UPDATE ON health_receipts BEGIN SELECT 1; END")
        before = self.ledger.read_bytes()
        with self.assertRaises(MissionError):
            with desktop_host(self.root):
                self.fail("Unexpected schema accepted")
        self.assertEqual(self.ledger.read_bytes(), before)
        with closing(sqlite3.connect(self.ledger)) as conn, conn:
            conn.execute("DROP TRIGGER unexpected")
        with desktop_host(self.root) as startup:
            self.assertEqual(startup.recovered_count, 1)

    def test_wal_and_hardlink_refusal(self) -> None:
        with desktop_host(self.root):
            pass
        with closing(sqlite3.connect(self.ledger)) as conn:
            self.assertEqual(conn.execute("PRAGMA journal_mode=WAL").fetchone(), ("wal",))
        before = self.ledger.read_bytes()
        with self.assertRaises(HostStorageError):
            with desktop_host(self.root):
                self.fail("WAL accepted")
        self.assertEqual(self.ledger.read_bytes(), before)
        with closing(sqlite3.connect(self.ledger)) as conn:
            conn.execute("PRAGMA journal_mode=DELETE")
        alias = self.root / "alias.sqlite3"
        os.link(self.ledger, alias)
        with self.assertRaises(HostStorageError):
            with desktop_host(self.root):
                self.fail("Hardlink accepted")
        self.assertEqual(self.ledger.read_bytes(), alias.read_bytes())

    @unittest.skipUnless(sys.platform == "win32", "native Windows ACL check")
    def test_broad_acl_rejected_without_repair(self) -> None:
        import subprocess
        with desktop_host(self.root):
            pass
        # The profile owner can change this disposable fixture. The host
        # must reject a non-user access grant, never silently repair it.
        subprocess.run(["icacls.exe", str(self.ledger), "/grant", "*S-1-1-0:(R)"],
                       check=True, capture_output=True)
        before = self.ledger.read_bytes()
        with self.assertRaises(HostStorageError):
            with desktop_host(self.root):
                self.fail("Public ledger ACL accepted")
        self.assertEqual(self.ledger.read_bytes(), before)

    @unittest.skipUnless(sys.platform == "linux", "POSIX permission and symlink checks")
    def test_unsafe_profile_and_file_permissions_refused_without_repair(self) -> None:
        self.directory.mkdir(mode=0o755)
        self.directory.chmod(0o755)
        with self.assertRaises(HostStorageError):
            with desktop_host(self.root):
                self.fail("Public profile accepted")
        self.assertEqual(self.directory.stat().st_mode & 0o777, 0o755)
        self.directory.chmod(0o700)
        outside = self.root / "outside"
        outside.write_text("untouched")
        self.ledger.symlink_to(outside)
        with self.assertRaises(HostStorageError):
            with desktop_host(self.root):
                self.fail("Linked ledger accepted")
        self.assertEqual(outside.read_text(), "untouched")
        self.ledger.unlink()
        with desktop_host(self.root):
            pass
        self.ledger.chmod(0o644)
        with self.assertRaises(HostStorageError):
            with desktop_host(self.root):
                self.fail("Public ledger accepted")
        self.assertEqual(self.ledger.stat().st_mode & 0o777, 0o644)


if __name__ == "__main__":
    unittest.main()
