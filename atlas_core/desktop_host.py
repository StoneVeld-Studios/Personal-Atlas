"""Lifecycle-only desktop entry point; no native/renderer dispatch API."""
from __future__ import annotations

from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path

from .host_storage import PrivateHostStorage
from .mission_host import MissionHost


@dataclass(frozen=True, slots=True)
class StartupEvidence:
    """Content-free startup result, not an execution grant."""
    recovered_count: int


@contextmanager
def desktop_host(app_data: Path) -> Iterator[StartupEvidence]:
    """Hold the exclusive host lease for a trusted caller's lifetime.

    The caller must obtain app_data from the native application, not IPC.
    No worker is launched, no runtime is selected and no scope is granted.
    """
    storage = PrivateHostStorage.prepare(app_data)
    with MissionHost(storage.directory, _storage=storage) as host:
        yield StartupEvidence(host.recovered_count)
