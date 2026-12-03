"""Security contract and read-only execution tests for the trusted registry."""
from __future__ import annotations

import json
import tempfile
import unittest
from dataclasses import replace
from pathlib import Path
from unittest.mock import patch

from atlas_core.registry import RegistryError, host_platform, parse_manifest, run_inspection


MANIFEST = Path(__file__).resolve().parents[1] / "scripts" / "workspace-health.json"


class RegistryTests(unittest.TestCase):
    def setUp(self) -> None:
        self.raw = MANIFEST.read_text(encoding="utf-8")
        self.data = json.loads(self.raw)

    def test_valid_inspection_does_not_change_contents(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            note = root / "note.md"
            note.write_text("# Example", encoding="utf-8")
            result = run_inspection(parse_manifest(self.raw), root)
            self.assertTrue(result.readable_directory)
            self.assertEqual(result.platform, host_platform())
            self.assertEqual(note.read_text(encoding="utf-8"), "# Example")
            self.assertEqual(list(root.iterdir()), [note])

    def test_unknown_id(self) -> None:
        self.data["id"] = "../../arbitrary"
        with self.assertRaises(RegistryError):
            parse_manifest(json.dumps(self.data))

    def test_command_injection_field(self) -> None:
        self.data["command"] = "arbitrary"
        with self.assertRaises(RegistryError):
            parse_manifest(json.dumps(self.data))

    def test_no_write_escalation(self) -> None:
        self.data["operation"] = "write"
        with self.assertRaises(RegistryError):
            parse_manifest(json.dumps(self.data))

    def test_duplicate_fields(self) -> None:
        with self.assertRaises(RegistryError):
            parse_manifest('{"id":"one","id":"two"}')

    def test_malformed_or_large_manifest(self) -> None:
        for raw in ("[", "[]", " " * 8193):
            with self.subTest(raw=raw[:20]), self.assertRaises(RegistryError):
                parse_manifest(raw)

    def test_boolean_version_rejected(self) -> None:
        self.data["schema_version"] = True
        with self.assertRaises(RegistryError):
            parse_manifest(json.dumps(self.data))

    def test_altered_platforms(self) -> None:
        self.data["platforms"].append("macos")
        with self.assertRaises(RegistryError):
            parse_manifest(json.dumps(self.data))

    def test_missing_workspace(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            with self.assertRaises(RegistryError):
                run_inspection(parse_manifest(self.raw), Path(directory) / "missing")

    def test_file_is_not_workspace(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            file = Path(directory) / "note.md"
            file.touch()
            with self.assertRaises(RegistryError):
                run_inspection(parse_manifest(self.raw), file)

    def test_symlink_workspace_rejected(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            target = root / "actual"
            target.mkdir()
            link = root / "link"
            try:
                link.symlink_to(target, target_is_directory=True)
            except OSError:
                self.skipTest("Symlink creation is unavailable for this user.")
            with self.assertRaises(RegistryError):
                run_inspection(parse_manifest(self.raw), link)

    def test_handmade_descriptor_rejected(self) -> None:
        manifest = replace(parse_manifest(self.raw), title="Impersonated")
        with self.assertRaises(RegistryError):
            run_inspection(manifest, Path("."))

    def test_platform_mapping(self) -> None:
        with patch("atlas_core.registry.sys.platform", "win32"):
            self.assertEqual(host_platform(), "windows")
        with patch("atlas_core.registry.sys.platform", "darwin"):
            with self.assertRaises(RegistryError):
                host_platform()


if __name__ == "__main__":
    unittest.main()
