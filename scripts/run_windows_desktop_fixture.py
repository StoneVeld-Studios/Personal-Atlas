"""Run only in a disposable ordinary-user Windows CI process."""
from __future__ import annotations

import os
import sys
import tempfile
import unittest
from pathlib import Path

# -I isolates Python from ambient import paths. The trusted CI copy is explicit.
root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root))

from scripts.prepare_desktop_ledger_fixture import prepare


def main() -> None:
    if sys.platform != "win32" or len(sys.argv) != 2:
        raise SystemExit("Windows fixture only.")
    data = root / "data"
    tempfile.tempdir = str(data)
    os.environ["ATLAS_REQUIRE_ORDINARY_HOST"] = "1"
    runtime = Path(sys.argv[1]).resolve(strict=True)
    if (runtime.parent != Path(os.environ["ProgramFiles"]).resolve()
            or not runtime.name.startswith("atlas-runtime-admission-test.")):
        raise SystemExit("Protected disposable runtime fixture required.")
    os.environ["ATLAS_WINDOWS_ADMISSION_ROOT"] = str(runtime)
    suite = unittest.defaultTestLoader.discover(str(root / "tests"), pattern="test_desktop_host.py")
    suite.addTests(unittest.defaultTestLoader.discover(str(root / "tests"), pattern="test_runtime_admission.py"))
    with (data / "fixture.log").open("x", encoding="utf-8") as log:
        result = unittest.TextTestRunner(stream=log, verbosity=2).run(suite)
        if not result.wasSuccessful():
            raise SystemExit(1)
        target = data / "interop"
        target.mkdir(mode=0o700)
        try:
            prepare(target)
        except Exception:
            import traceback
            traceback.print_exc(file=log)
            raise
    (data / "success").touch(exist_ok=False)


if __name__ == "__main__":
    main()
