"""Smoke-test the built Alpha executable and stage the exact CI candidate.

Only run on an ephemeral GitHub Actions runner, never on a personal machine.
The smoke check establishes native startup and fresh storage, not GUI rendering.
"""
from __future__ import annotations

from contextlib import closing

import hashlib
import os
from pathlib import Path
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import time

IDENTIFIER = "za.co.stoneveldstudios.inkveld-alpha"
LEGACY_IDENTIFIER = "za.co.stoneveldstudios.personal-atlas"


def check_empty_database(database: Path) -> None:
    """Verify the migrated empty database without modifying it."""
    with closing(sqlite3.connect(database.as_uri() + "?mode=ro", uri=True, timeout=1)) as connection:
        if connection.execute("PRAGMA user_version").fetchone() != (5,):
            raise RuntimeError("Alpha schema did not initialize to version 5.")
        for table in ("documents", "notebooks", "regions", "document_revisions"):
            # The four literal table names are controlled by this module.
            if connection.execute(f"SELECT count(*) FROM {table}").fetchone() != (0,):
                raise RuntimeError("Alpha storage is not empty.")
        if connection.execute(
            "SELECT generation, title, body FROM draft_recovery WHERE slot = 1"
        ).fetchone() != (0, None, None):
            raise RuntimeError("Alpha recovery slot is not empty.")


def smoke(binary: Path, data_home: Path, environment: dict[str, str]) -> None:
    """Require a fresh Alpha database and no newly created legacy directory."""
    alpha = data_home / IDENTIFIER
    legacy = data_home / LEGACY_IDENTIFIER
    if alpha.exists() or legacy.exists():
        raise RuntimeError("Smoke test requires fresh application directories.")
    process = subprocess.Popen([str(binary)], env=environment)
    try:
        deadline = time.monotonic() + 40
        database = alpha / "atlas.sqlite3"
        while time.monotonic() < deadline:
            if process.poll() is not None:
                raise RuntimeError(f"Alpha exited during startup ({process.returncode}).")
            if database.is_file():
                try:
                    check_empty_database(database)
                except (sqlite3.Error, RuntimeError):
                    # The application may still be running its migrations.
                    pass
                else:
                    time.sleep(2)
                    if process.poll() is not None or legacy.exists():
                        raise RuntimeError("Alpha startup or storage isolation failed.")
                    return
            time.sleep(0.25)
        raise RuntimeError("Alpha did not initialize isolated storage in 40 seconds.")
    finally:
        if process.poll() is None:
            process.terminate()
            try:
                process.wait(timeout=10)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait(timeout=10)


def main() -> None:
    if os.environ.get("GITHUB_ACTIONS") != "true":
        raise RuntimeError("Run this smoke check only on disposable CI runners.")
    root = Path(__file__).resolve().parents[1]
    output = Path(os.environ["RUNNER_TEMP"]).resolve() / "inkveld-alpha-review"
    suffix = ".exe" if os.name == "nt" else ""
    binary = root / "src-tauri" / "target" / "debug" / f"inkveld-alpha{suffix}"
    if not binary.is_file():
        raise RuntimeError("Expected native Alpha binary was not built.")
    environment = dict(os.environ)
    with tempfile.TemporaryDirectory(prefix="inkveld-alpha-smoke-") as temp:
        if sys.platform == "linux":
            temp_root = Path(temp).resolve()
            for variable, name in (
                ("XDG_DATA_HOME", "data"), ("XDG_CONFIG_HOME", "config"),
                ("XDG_CACHE_HOME", "cache"),
            ):
                directory = temp_root / name
                directory.mkdir(mode=0o700)
                environment[variable] = str(directory)
            data_home = Path(environment["XDG_DATA_HOME"])
        elif sys.platform == "win32":
            # Tauri uses the Windows roaming application data directory.
            data_home = Path(os.environ["APPDATA"]).resolve()
        else:
            raise RuntimeError("Unsupported Alpha review target.")
        smoke(binary, data_home, environment)
    output.mkdir()
    candidate = output / binary.name
    shutil.copy2(binary, candidate)
    shutil.copy2(root / "docs" / "alpha-review.md", output / "ALPHA-REVIEW.md")
    shutil.copy2(root / "docs" / "phase2-build04-review.md", output / "PHASE2-REVIEW.md")
    # Record the exact dependency manifests used by this candidate without
    # adding private workspace data to the staged artifact.
    locks = [root / "package-lock.json", root / "src-tauri" / "Cargo.lock"]
    lock_digests = []
    for lock in locks:
        with lock.open("rb") as stream:
            lock_digests.append(f"{hashlib.file_digest(stream, 'sha256').hexdigest()}  {lock.relative_to(root).as_posix()}")
    (output / "DEPENDENCY-SHA256.txt").write_text("\n".join(lock_digests) + "\n", encoding="ascii")
    with candidate.open("rb") as stream:
        digest = hashlib.file_digest(stream, "sha256").hexdigest()
    (output / "SHA256SUMS.txt").write_text(f"{digest}  {candidate.name}\n", encoding="ascii")
    (output / "BUILD.txt").write_text(
        f"Development review only\nCommit: {os.environ['GITHUB_SHA']}\n"
        f"Run: {os.environ['GITHUB_RUN_ID']}\nTarget: {sys.platform}\n", encoding="ascii"
    )
    print("Alpha native startup and empty isolated storage confirmed; candidate staged.")


if __name__ == "__main__":
    main()
