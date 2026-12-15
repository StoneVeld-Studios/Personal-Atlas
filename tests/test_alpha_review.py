"""Check the isolated Alpha smoke-test guard and read-only schema validation."""
from contextlib import closing
from pathlib import Path
import sqlite3
import tempfile
import unittest

from scripts.check_alpha_build import IDENTIFIER, check_empty_database, smoke

SCHEMAS = Path(__file__).resolve().parents[1] / "src-tauri" / "src"


class AlphaReviewTests(unittest.TestCase):
    def test_empty_schema_is_accepted_and_saved_document_is_rejected(self) -> None:
        with tempfile.TemporaryDirectory() as folder:
            database = Path(folder).resolve() / "atlas.sqlite3"
            with closing(sqlite3.connect(database)) as connection:
                for schema in ("documents", "draft", "history", "notebooks", "regions"):
                    connection.executescript((SCHEMAS / f"{schema}_schema.sql").read_text())
                check_empty_database(database)
                connection.execute("INSERT INTO documents(title, body) VALUES ('Test', 'Retain me')")
                connection.commit()
                with self.assertRaisesRegex(RuntimeError, "not empty"):
                    check_empty_database(database)
                self.assertEqual(connection.execute("SELECT body FROM documents").fetchone(), ("Retain me",))

    def test_smoke_refuses_to_launch_against_existing_alpha_data(self) -> None:
        with tempfile.TemporaryDirectory() as folder:
            data = Path(folder)
            (data / IDENTIFIER).mkdir()
            with self.assertRaisesRegex(RuntimeError, "fresh"):
                smoke(data / "nonexistent", data, {})

    def test_build04_uses_locked_dependencies_and_windows_only_packaging(self) -> None:
        import tomllib

        root = SCHEMAS.parents[1]
        manifest = tomllib.loads((root / "src-tauri" / "Cargo.toml").read_text(encoding="utf-8"))
        lock = tomllib.loads((root / "src-tauri" / "Cargo.lock").read_text(encoding="utf-8"))
        package = next(item for item in lock["package"] if item["name"] == manifest["package"]["name"])
        self.assertEqual(package["version"], manifest["package"]["version"])
        names = {item.split()[0] for item in package["dependencies"]}
        for group in ("dependencies", "build-dependencies", "dev-dependencies"):
            self.assertTrue(set(manifest[group]).issubset(names))
        workflow = (root / ".github" / "workflows" / "foundation.yml").read_text(encoding="utf-8")
        self.assertIn("os: [ubuntu-latest, windows-latest]", workflow)
        self.assertIn("cargo +stable test --locked", workflow)
        self.assertIn("--config src-tauri/tauri.alpha.conf.json -- --locked", workflow)
        self.assertIn("npm audit --package-lock-only --ignore-scripts --audit-level=high", workflow)
        for step in (
            "Build isolated Inkveld Alpha review candidate",
            "Smoke-test Windows Alpha startup and fresh storage",
            "Upload development review candidate (not a release)",
        ):
            block = workflow.split(f"      - name: {step}\n", 1)[1].split("      - name:", 1)[0]
            self.assertIn("runner.os == 'Windows'", block)
        self.assertNotIn("Smoke-test Linux Alpha startup", workflow)
