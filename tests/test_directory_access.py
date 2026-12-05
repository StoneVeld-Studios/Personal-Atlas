"""Native handle checks and deterministic replacement regressions."""
from __future__ import annotations

import os
import tempfile
import unittest
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from unittest.mock import patch

from atlas_core.directory_access import DirectoryIdentity, open_directory
from atlas_core.isolated_worker import _inspect_bound
from atlas_core.workspace_authority import WorkspaceAuthority, directory_identity


class DirectoryAccessTests(unittest.TestCase):
    def setUp(self) -> None:
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve()
        self.workspace = self.root / "workspace"
        self.workspace.mkdir()

    def test_native_identity_is_stable_and_distinguishes_directories(self) -> None:
        other = self.root / "other"
        other.mkdir()
        with open_directory(self.workspace) as first, open_directory(other) as second:
            self.assertEqual(first, directory_identity(self.workspace))
            self.assertNotEqual(first, second)
            self.assertGreater(first.inode, 0)

    def test_empty_and_unicode_directory(self) -> None:
        directory = self.workspace / "notes-éléphant-雪"
        directory.mkdir()
        authority = WorkspaceAuthority()
        authority.select(directory)
        selection = authority.snapshot()
        self.assertIsNotNone(selection)
        self.assertTrue(_inspect_bound(selection).readable_directory)

    def test_regular_file_and_missing_directory_rejected(self) -> None:
        file = self.root / "document.md"
        file.write_text("private content", encoding="utf-8")
        for path in (file, self.root / "missing"):
            with self.subTest(path=path), self.assertRaises(OSError):
                with open_directory(path):
                    self.fail("Non-directory was accepted.")

    def test_relative_and_parent_traversal_rejected(self) -> None:
        for path in (Path("workspace"), self.workspace / ".."):
            with self.subTest(path=path), self.assertRaises(ValueError):
                with open_directory(path):
                    self.fail("Invalid path was accepted.")

    def test_replacement_between_precheck_and_open_detected(self) -> None:
        authority = WorkspaceAuthority()
        authority.select(self.workspace)
        selection = authority.snapshot()
        self.assertIsNotNone(selection)

        @contextmanager
        def replace_at_open(path: Path) -> Iterator[DirectoryIdentity]:
            self.workspace.rename(self.root / "previous")
            self.workspace.mkdir()
            with open_directory(path) as actual:
                yield actual

        calls = 0

        def intercept(path: Path):
            nonlocal calls
            calls += 1
            return replace_at_open(path) if calls == 2 else open_directory(path)

        with patch("atlas_core.directory_access.open_directory", intercept):
            with self.assertRaisesRegex(ValueError, "identity changed"):
                _inspect_bound(selection)

    def test_replacement_while_native_handle_is_open_detected(self) -> None:
        authority = WorkspaceAuthority()
        authority.select(self.workspace)
        selection = authority.snapshot()
        self.assertIsNotNone(selection)

        @contextmanager
        def replace_after_open(path: Path) -> Iterator[DirectoryIdentity]:
            with open_directory(path) as actual:
                self.workspace.rename(self.root / "previous")
                self.workspace.mkdir()
                yield actual

        calls = 0

        def intercept(path: Path):
            nonlocal calls
            calls += 1
            return replace_after_open(path) if calls == 2 else open_directory(path)

        with patch("atlas_core.directory_access.open_directory", intercept):
            with self.assertRaisesRegex(ValueError, "identity changed"):
                _inspect_bound(selection)

    def test_linked_leaf_rejected_by_native_open(self) -> None:
        link = self.root / "alias"
        try:
            link.symlink_to(self.workspace, target_is_directory=True)
        except OSError:
            self.skipTest("Directory symlinks unavailable.")
        with self.assertRaises(OSError):
            with open_directory(link):
                self.fail("Native open followed a linked leaf.")

    @unittest.skipUnless(os.name == "posix", "Linux directory traversal")
    def test_linux_native_open_does_not_follow_linked_ancestor(self) -> None:
        nested = self.workspace / "nested"
        nested.mkdir()
        link = self.root / "alias"
        link.symlink_to(self.workspace, target_is_directory=True)
        with self.assertRaises(OSError):
            with open_directory(link / "nested"):
                self.fail("Descriptor traversal followed a linked ancestor.")

    @unittest.skipUnless(os.name == "nt", "Windows native handles")
    def test_windows_worker_does_not_use_path_based_scandir(self) -> None:
        authority = WorkspaceAuthority()
        authority.select(self.workspace)
        selection = authority.snapshot()
        self.assertIsNotNone(selection)
        with patch("os.scandir", side_effect=AssertionError("Path enumeration")):
            self.assertTrue(_inspect_bound(selection).readable_directory)


if __name__ == "__main__":
    unittest.main()
