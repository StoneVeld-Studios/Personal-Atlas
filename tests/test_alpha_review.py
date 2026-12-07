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
