"""Ordinary Linux host credential admission shared with runtime verification."""
from __future__ import annotations

import os
import sys


class HostCredentialError(ValueError):
    """The current process cannot establish an ordinary host identity."""


def check_linux_host_credentials() -> int:
    """Reject root, saved elevated identity, set-ID execution and capabilities."""
    if sys.platform != "linux":
        raise HostCredentialError("Linux host credentials unavailable.")
    try:
        real, effective, saved = os.getresuid()
        if not real or real != effective or real != saved:
            raise HostCredentialError("Protected runtime requires an ordinary host user.")
        groups = os.getresgid()
        if len(set(groups)) != 1 or groups[0] == 0 or 0 in os.getgroups():
            raise HostCredentialError("Protected runtime requires an ordinary host group.")
        with open("/proc/self/status", "r", encoding="ascii") as stream:
            status = stream.read(65537)
        if len(status) > 65536:
            raise HostCredentialError("Unable to establish host credentials.")
        capabilities = {line.split(":", 1)[0]: int(line.split(":", 1)[1].strip(), 16)
                        for line in status.splitlines()
                        if line.startswith(("CapEff:", "CapPrm:", "CapAmb:", "CapInh:"))}
        if set(capabilities) != {"CapEff", "CapPrm", "CapAmb", "CapInh"} or any(capabilities.values()):
            raise HostCredentialError("Protected runtime requires an unprivileged host.")
        return real
    except HostCredentialError:
        raise
    except (OSError, ValueError) as exc:
        raise HostCredentialError("Unable to establish host credentials.") from exc
