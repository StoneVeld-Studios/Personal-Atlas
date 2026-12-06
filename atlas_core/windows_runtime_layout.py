"""Strict Windows CPython 3.12 embedded-runtime layout diagnostic.

A signed layout is not a proof of native DLL resolution or execution safety.
"""
from __future__ import annotations

import re
from collections.abc import Collection

INTERPRETER = "runtime/python.exe"
PATH_POLICY = "runtime/python312._pth"
_REQUIRED = frozenset({
    "worker.pyz", INTERPRETER, PATH_POLICY, "runtime/python312.dll",
    "runtime/python312.zip", "runtime/vcruntime140.dll",
})
_NATIVE_DEPENDENCY = re.compile(r"runtime/[A-Za-z0-9_][A-Za-z0-9_.-]*\.(?:dll|pyd)")


class WindowsRuntimeLayoutError(ValueError):
    """The candidate does not match the selected embedded-runtime policy."""


def validate_layout(interpreter: str, paths: Collection[str]) -> None:
    """Admit only a flat signed CPython 3.12 runtime with one entrypoint."""
    if interpreter != INTERPRETER or not _REQUIRED.issubset(paths):
        raise WindowsRuntimeLayoutError("Required Windows embedded runtime files missing.")
    for path in paths:
        if (path not in _REQUIRED and path != "runtime/LICENSE.txt"
                and not _NATIVE_DEPENDENCY.fullmatch(path)):
            raise WindowsRuntimeLayoutError("Unexpected Windows embedded runtime file.")


def validate_path_policy(data: bytes) -> None:
    """Allow only the protected stdlib archive and runtime directory.

    The canonical file contains no import site, absolute paths, traversal,
    additional directories, comments or encoding ambiguity.
    """
    if data not in (b"python312.zip\n.\n", b"python312.zip\r\n.\r\n"):
        raise WindowsRuntimeLayoutError("Unsafe Windows Python startup path policy.")
