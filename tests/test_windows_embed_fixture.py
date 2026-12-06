"""Portable tests of the CI fixture extraction contract."""
from __future__ import annotations

import tempfile
import unittest
import zipfile
from pathlib import Path

from scripts.prepare_windows_embed_fixture import prepare

_SOURCE = Path(__file__).resolve().parents[1]
_FILES = {"python.exe": b"fixture", "python312.dll": b"fixture",
          "python312.zip": b"fixture", "vcruntime140.dll": b"fixture",
          "python312._pth": b"import site", "pythonw.exe": b"excluded",
          "python.cat": b"distributor catalog"}


class EmbedFixtureTests(unittest.TestCase):
    def test_expected_transform(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            archive, output = root / "embed.zip", root / "output"
            output.mkdir()
            with zipfile.ZipFile(archive, "w") as bundle:
                for name, content in _FILES.items():
                    bundle.writestr(name, content)
            prepare(archive, output, _SOURCE)
            self.assertFalse((output / "runtime/pythonw.exe").exists())
            self.assertFalse((output / "runtime/python.cat").exists())
            self.assertEqual((output / "runtime/python312._pth").read_bytes(),
                             b"python312.zip\n.\n")
            self.assertTrue((output / "worker.pyz").is_file())

    def test_reject_path_traversal_and_case_collision(self) -> None:
        for invalid in ("../outside.dll", "PYTHON.EXE", "nested/extra.dll"):
            with self.subTest(invalid=invalid), tempfile.TemporaryDirectory() as directory:
                root = Path(directory)
                archive, output = root / "embed.zip", root / "output"
                output.mkdir()
                with zipfile.ZipFile(archive, "w") as bundle:
                    for name, content in _FILES.items():
                        bundle.writestr(name, content)
                    bundle.writestr(invalid, b"unexpected")
                with self.assertRaises(ValueError):
                    prepare(archive, output, _SOURCE)
                self.assertEqual(list(output.iterdir()), [])

    def test_nonempty_destination_refused(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "keep").write_bytes(b"unchanged")
            with self.assertRaises(ValueError):
                prepare(root / "missing.zip", root, _SOURCE)
            self.assertEqual((root / "keep").read_bytes(), b"unchanged")


if __name__ == "__main__":
    unittest.main()
