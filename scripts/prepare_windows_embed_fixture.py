"""CI-only extraction of an independently authenticated CPython embed ZIP.

Called only after the workflow verifies the upstream Sigstore signature.
The output is a disposable test fixture, not a distributable product.
"""
from __future__ import annotations

import argparse
import os
import stat
import sys
import zipfile
from pathlib import Path

from atlas_core.windows_runtime_layout import INTERPRETER, PATH_POLICY, validate_layout
from atlas_core.worker_package import build_archive

_OMIT = frozenset({"pythonw.exe", "python.cat"})
_MAX_FILES = 128
_MAX_TOTAL = 100 * 1024 * 1024


def prepare(archive: Path, root: Path, source: Path) -> None:
    """Extract bounded, flat, known layout entries without ZIP path traversal."""
    if not root.is_dir() or any(root.iterdir()):
        raise ValueError("Fixture root must be an empty directory.")
    with zipfile.ZipFile(archive) as bundle:
        entries = bundle.infolist()
        if not 1 <= len(entries) <= _MAX_FILES:
            raise ValueError("Unexpected embedded archive entry count.")
        names: set[str] = set()
        kept: set[str] = set()
        total = 0
        for entry in entries:
            name = entry.filename
            mode = (entry.external_attr >> 16) & 0xFFFF
            if (entry.is_dir() or not name.isascii() or "/" in name or "\\" in name
                    or name in (".", "..") or ":" in name or name.casefold() in names
                    or stat.S_IFMT(mode) not in (0, stat.S_IFREG)
                    or entry.flag_bits & 1):
                raise ValueError("Unexpected embedded archive entry.")
            names.add(name.casefold())
            total += entry.file_size
            if total > _MAX_TOTAL:
                raise ValueError("Embedded archive exceeds fixture size limit.")
            # Exclude the unused GUI entrypoint and original distribution catalog.
            # The fixture is altered and uses its own signed inventory. Replace upstream startup
            # config with the application-owned, signed restricted config.
            if name not in _OMIT:
                kept.add("runtime/" + name)
        validate_layout(INTERPRETER, kept | {"worker.pyz"})
        runtime = root / "runtime"
        runtime.mkdir()
        for entry in entries:
            if entry.filename in _OMIT or entry.filename == "python312._pth":
                continue
            with (runtime / entry.filename).open("xb") as target:
                target.write(bundle.read(entry))
        (root / PATH_POLICY).write_bytes(b"python312.zip\n.\n")
        (root / "worker.pyz").write_bytes(build_archive(source))


def main() -> None:
    """Restrict the test command to a fresh CI-owned Program Files fixture."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("root", type=Path)
    args = parser.parse_args()
    root = args.root.resolve(strict=True)
    if (sys.platform != "win32" or os.environ.get("GITHUB_ACTIONS") != "true"
            or root.parent != Path(os.environ["ProgramFiles"]).resolve()
            or not root.name.startswith("atlas-runtime-test.")):
        raise SystemExit("This command is restricted to a disposable Windows CI fixture.")
    prepare(args.archive, root, Path(__file__).resolve().parents[1])


if __name__ == "__main__":
    main()
