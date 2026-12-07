"""CI-only: create content-free receipt evidence for the native reader test."""
from __future__ import annotations

import os
import sys
from pathlib import Path
from uuid import UUID

from atlas_core.cause_kernel import Proposal
from atlas_core.desktop_host import desktop_host
from atlas_core.health_mission import Outcome, Receipt, ReceiptLedger
from atlas_core.registry import HealthResult, host_platform


def prepare(root: Path) -> None:
    """Use the real ordinary host lease and schema, without launching a worker."""
    if not root.is_dir() or any(root.iterdir()):
        raise ValueError("Fixture must be a fresh empty directory.")
    ledger_path = root / "mission-host" / "health-host.sqlite3"
    scope = UUID(int=1)
    complete = Proposal(UUID(int=2), scope, 1)
    pending = Proposal(UUID(int=3), scope, 1)
    with desktop_host(root):
        ledger = ReceiptLedger(ledger_path)
        ledger.reserve(complete)
        ledger.finish(Receipt(complete.request_id, Outcome.COMPLETE, "inspection_complete",
                              health=HealthResult(True, host_platform())))
        ledger.reserve(pending)
    with desktop_host(root) as startup:
        if startup.recovered_count != 1:
            raise RuntimeError("Fixture recovery did not complete.")


def main() -> None:
    if os.environ.get("GITHUB_ACTIONS") != "true" or len(sys.argv) != 2:
        raise SystemExit("This command is restricted to CI fixtures.")
    prepare(Path(sys.argv[1]).resolve(strict=True))


if __name__ == "__main__":
    main()
