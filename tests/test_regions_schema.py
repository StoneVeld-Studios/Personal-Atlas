"""Exercise the actual additive SQL migration independently of the native toolchain."""
import sqlite3
import unittest
from contextlib import closing
from pathlib import Path
from tempfile import TemporaryDirectory

SCHEMAS = Path(__file__).resolve().parents[1] / "src-tauri" / "src"


class RegionSchemaTests(unittest.TestCase):
    def test_v4_migration_and_backup_preserve_existing_data(self) -> None:
        with TemporaryDirectory() as folder:
            source = Path(folder) / "atlas.sqlite3"
            backup = Path(folder) / "backup.sqlite3"
            with closing(sqlite3.connect(source)) as db:
                db.execute("PRAGMA foreign_keys = ON")
                for name in ("documents", "draft", "history", "notebooks"):
                    db.executescript((SCHEMAS / f"{name}_schema.sql").read_text())
                db.execute("INSERT INTO documents(id,title,body) VALUES (8,'Page','body')")
                db.execute("INSERT INTO document_revisions(document_id,revision,title,body,updated_at) VALUES (8,1,'Page','body','now')")
                db.execute("INSERT INTO notebooks(id,name) VALUES (2,'School')")
                db.execute("INSERT INTO document_notebooks VALUES (8,2)")
                db.execute("UPDATE draft_recovery SET generation=1,document_id=8,expected_revision=1,title='Page',body='unsaved draft' WHERE slot=1")
                tables = ("documents", "document_revisions", "draft_recovery", "notebooks", "document_notebooks")
                before = {table: db.execute(f"SELECT * FROM {table}").fetchall() for table in tables}
                db.commit()
                db.executescript("BEGIN IMMEDIATE;\n" + (SCHEMAS / "regions_schema.sql").read_text() + "\nCOMMIT;")
                self.assertEqual(db.execute("PRAGMA user_version").fetchone(), (5,))
                self.assertEqual(db.execute("SELECT * FROM notebook_regions").fetchall(), [])
                for table, rows in before.items():
                    self.assertEqual(db.execute(f"SELECT * FROM {table}").fetchall(), rows)
                db.execute("INSERT INTO regions VALUES (4,'Learning')")
                db.execute("INSERT INTO notebook_regions VALUES (2,4)")
                with self.assertRaises(sqlite3.IntegrityError):
                    db.execute("INSERT INTO regions VALUES (5,'learning')")
                with self.assertRaises(sqlite3.IntegrityError):
                    db.execute("INSERT INTO notebook_regions VALUES (99,4)")
                db.commit()
                db.execute("VACUUM INTO ?", (str(backup),))
            with closing(sqlite3.connect(backup)) as restored:
                self.assertEqual(restored.execute("PRAGMA integrity_check").fetchone(), ("ok",))
                self.assertEqual(restored.execute("PRAGMA foreign_key_check").fetchall(), [])
                self.assertEqual(restored.execute("SELECT * FROM notebook_regions").fetchall(), [(2, 4)])
                for table, rows in before.items():
                    self.assertEqual(restored.execute(f"SELECT * FROM {table}").fetchall(), rows)
