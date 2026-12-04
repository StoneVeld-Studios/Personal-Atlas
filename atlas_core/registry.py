"""Strict manifest validation and allowlisted worker dispatch.

Manifest data cannot choose commands or import modules. This standalone
foundation is not yet connected to a native IPC interface.
"""
from __future__ import annotations

import json
import os
import stat
import sys
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Literal


class RegistryError(ValueError):
    """A request or manifest violates the trusted registry contract."""


@dataclass(frozen=True, slots=True)
class Manifest:
    """An immutable, validated descriptor for an installed handler."""

    id: str
    title: str
    platforms: tuple[str, ...]
    operation: Literal["inspect"] = "inspect"


@dataclass(frozen=True, slots=True)
class HealthResult:
    """Metadata only; no contents, secret values or machine paths."""

    readable_directory: bool
    platform: str


def host_platform() -> str:
    """Map supported host environments to stable platform identifiers."""
    if sys.platform.startswith("linux"):
        return "linux"
    if sys.platform == "win32":
        return "windows"
    raise RegistryError("Unsupported operating system.")


def inspect_workspace(workspace: Path) -> HealthResult:
    """Inspect the selected directory without reading or writing files."""
    try:
        # Resolve once; reject a symlink selected as the workspace root.
        if workspace.is_symlink() or workspace.is_junction():
            raise RegistryError("Select a real workspace directory.")
        path = workspace.resolve(strict=True)
        if not stat.S_ISDIR(path.stat().st_mode):
            raise RegistryError("Select a workspace directory.")
        # Open the directory for enumerability without reading file contents.
        with os.scandir(path):
            pass
    except OSError as exc:
        raise RegistryError("Workspace is unavailable or unreadable.") from exc
    return HealthResult(True, host_platform())


_TRUSTED: dict[str, tuple[Manifest, Callable[[Path], HealthResult]]] = {
    "workspace-health": (
        Manifest("workspace-health", "Workspace Health Check", ("linux", "windows")),
        inspect_workspace,
    ),
}
_FIELDS = {"schema_version", "id", "title", "operation", "platforms"}


def parse_manifest(raw: str) -> Manifest:
    """Accept only exact descriptors belonging to the installed registry."""
    if len(raw) > 8192:
        raise RegistryError("Manifest exceeds the size limit.")

    def unique_fields(pairs: list[tuple[str, object]]) -> dict[str, object]:
        result: dict[str, object] = {}
        for key, value in pairs:
            if key in result:
                raise RegistryError("Duplicate manifest field.")
            result[key] = value
        return result

    try:
        data = json.loads(raw, object_pairs_hook=unique_fields)
    except (json.JSONDecodeError, RecursionError) as exc:
        raise RegistryError("Invalid manifest JSON.") from exc
    if not isinstance(data, dict) or set(data) != _FIELDS:
        raise RegistryError("Invalid manifest fields.")
    if type(data["schema_version"]) is not int or data["schema_version"] != 1:
        raise RegistryError("Unsupported manifest version.")
    script_id = data["id"]
    if not isinstance(script_id, str) or script_id not in _TRUSTED:
        raise RegistryError("Unknown script ID.")
    expected, _ = _TRUSTED[script_id]
    if (
        data["title"] != expected.title
        or data["operation"] != expected.operation
        or data["platforms"] != list(expected.platforms)
    ):
        raise RegistryError("Manifest differs from trusted descriptor.")
    return expected


def run_inspection(manifest: Manifest, workspace: Path) -> HealthResult:
    """Dispatch only a trusted, immutable, supported inspection."""
    entry = _TRUSTED.get(manifest.id)
    if entry is None or manifest != entry[0]:
        raise RegistryError("Untrusted script descriptor.")
    if host_platform() not in manifest.platforms:
        raise RegistryError("Script is unsupported on this platform.")
    return entry[1](workspace)
