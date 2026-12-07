"""Linux-only confinement candidates for fixed health and broker workers.

Apply only inside a disposable, single-threaded child after imports and input.
Landlock restricts filesystem access; seccomp denies unneeded system calls.
The legacy directory profile permits metadata syscalls; the path-free
broker profile denies them. Neither attests pre-confinement startup.
"""
from __future__ import annotations

import ctypes
import errno
import os
import platform
import sys
from pathlib import Path

from .directory_access import DirectoryIdentity, directory_identity

_MIN_ABI = 5
_READ_DIR = 1 << 3
# ABI 5 includes all filesystem rights through device ioctl and TCP rights.
_FS_RIGHTS = (1 << 16) - 1
_TCP_RIGHTS = 3
_SCOPE_RIGHTS = 3
# These syscall numbers are common to the two explicitly supported 64-bit ABIs.
_CREATE, _ADD, _RESTRICT = 444, 445, 446
_PR_SET_NO_NEW_PRIVS = 38
_DENY = 0x00050000 | errno.EPERM
_ALLOW = 0x7FFF0000

# No file-content reads, sockets, process creation, execution, io_uring,
# ptrace, or namespace mutation. Metadata traversal and Python cleanup only.
_ALLOWED = (
    "openat", "open", "close", "fstat", "newfstatat", "stat", "lstat",
    "statx", "readlink", "readlinkat", "getdents64", "lseek", "fcntl",
    "dup", "dup2", "dup3", "mmap", "munmap", "mprotect", "mremap",
    "madvise", "brk", "futex", "clock_gettime", "gettimeofday", "getpid",
    "gettid", "rt_sigaction", "rt_sigprocmask", "rt_sigreturn", "sigaltstack",
    "exit", "exit_group",
)

# A proof-only child needs neither path lookup nor file or socket descriptors.
_BROKER_ALLOWED = (
    "close", "munmap", "mremap", "madvise", "brk",
    "futex", "clock_gettime", "gettimeofday", "getpid", "gettid",
    "rt_sigaction", "rt_sigprocmask", "rt_sigreturn", "sigaltstack",
    "exit", "exit_group",
)


class ConfinementUnavailable(RuntimeError):
    """Required native enforcement could not be established."""


class _Ruleset(ctypes.Structure):
    _fields_ = [("fs", ctypes.c_uint64), ("net", ctypes.c_uint64),
                ("scoped", ctypes.c_uint64)]


class _PathRule(ctypes.Structure):
    _pack_ = 1
    _fields_ = [("access", ctypes.c_uint64), ("parent_fd", ctypes.c_int32)]


class _ArgCompare(ctypes.Structure):
    _fields_ = [("arg", ctypes.c_uint), ("op", ctypes.c_int),
                ("datum_a", ctypes.c_uint64), ("datum_b", ctypes.c_uint64)]


def _libc() -> ctypes.CDLL:
    if (sys.platform != "linux" or platform.machine() not in ("x86_64", "aarch64")
            or ctypes.sizeof(ctypes.c_void_p) != 8):
        raise ConfinementUnavailable("Unsupported native platform.")
    libc = ctypes.CDLL(None, use_errno=True)
    libc.syscall.restype = ctypes.c_long
    libc.prctl.restype = ctypes.c_int
    return libc


def landlock_abi() -> int:
    """Query kernel support without changing the current process."""
    libc = _libc()
    abi = libc.syscall(ctypes.c_long(_CREATE), ctypes.c_void_p(), ctypes.c_size_t(0),
                       ctypes.c_uint(1))
    if abi < _MIN_ABI:
        raise ConfinementUnavailable("Required Landlock ABI unavailable.")
    return int(abi)


def _checked(result: int) -> None:
    if result < 0:
        raise ConfinementUnavailable("Native confinement setup failed.")


def _seccomp_context(*, broker_only: bool) -> tuple[ctypes.CDLL, int]:
    """Prepare the native architecture-aware allowlist before restriction."""
    lib = ctypes.CDLL("libseccomp.so.2", use_errno=True)
    lib.seccomp_init.argtypes = [ctypes.c_uint32]
    lib.seccomp_init.restype = ctypes.c_void_p
    lib.seccomp_release.argtypes = [ctypes.c_void_p]
    lib.seccomp_release.restype = None
    lib.seccomp_syscall_resolve_name.argtypes = [ctypes.c_char_p]
    lib.seccomp_syscall_resolve_name.restype = ctypes.c_int
    lib.seccomp_rule_add_array.argtypes = [
        ctypes.c_void_p, ctypes.c_uint32, ctypes.c_int, ctypes.c_uint,
        ctypes.POINTER(_ArgCompare),
    ]
    lib.seccomp_rule_add_array.restype = ctypes.c_int
    lib.seccomp_load.argtypes = [ctypes.c_void_p]
    lib.seccomp_load.restype = ctypes.c_int
    context = lib.seccomp_init(_DENY)
    if not context:
        raise ConfinementUnavailable("Seccomp context unavailable.")
    try:
        for name in (_BROKER_ALLOWED if broker_only else _ALLOWED):
            number = lib.seccomp_syscall_resolve_name(name.encode("ascii"))
            # Some legacy syscall names do not exist on every supported ABI.
            if number >= 0:
                _checked(lib.seccomp_rule_add_array(context, _ALLOW, number, 0, None))
        if broker_only:
            import mmap
            # SCMP_CMP_MASKED_EQ = 7. Allow only anonymous, non-executable
            # mappings; a pre-opened file descriptor is not a read bypass.
            mapping = (_ArgCompare * 2)(
                _ArgCompare(2, 7, mmap.PROT_EXEC, 0),
                _ArgCompare(3, 7, mmap.MAP_ANONYMOUS, mmap.MAP_ANONYMOUS),
            )
            for name, comparisons in (
                (b"mmap", mapping),
                (b"mprotect", (_ArgCompare * 1)(_ArgCompare(2, 7, mmap.PROT_EXEC, 0))),
            ):
                number = lib.seccomp_syscall_resolve_name(name)
                _checked(number)
                _checked(lib.seccomp_rule_add_array(context, _ALLOW, number,
                                                   len(comparisons), comparisons))
        write = lib.seccomp_syscall_resolve_name(b"write")
        if write < 0:
            raise ConfinementUnavailable("Required output syscall unavailable.")
        # SCMP_CMP_EQ = 4; proof-only mode may write only its stdout pipe.
        for fd in ((1,) if broker_only else (1, 2)):
            comparison = _ArgCompare(0, 4, fd, 0)
            _checked(lib.seccomp_rule_add_array(context, _ALLOW, write, 1,
                                               ctypes.byref(comparison)))
        return lib, context
    except BaseException:
        lib.seccomp_release(context)
        raise


def apply_linux_confinement(path: Path, expected: DirectoryIdentity) -> None:
    """Irreversibly apply filesystem and syscall policy in the child only.

    Permit directory list access inside the selected tree, but no file-content
    access or mutation, networking, exec or process creation.
    """
    if directory_identity(path) != expected:
        raise ConfinementUnavailable("Workspace identity changed.")
    _apply_policy(path, expected)


def apply_linux_broker_confinement() -> None:
    """Deny filesystem, metadata, network and process access after startup."""
    _apply_policy(None, None)


def _apply_policy(path: Path | None, expected: DirectoryIdentity | None) -> None:
    """Share native setup; only the legacy path-bound profile adds a rule."""
    broker_only = path is None
    libc = _libc()
    abi = landlock_abi()
    lib, context = _seccomp_context(broker_only=broker_only)
    directory_fd = ruleset_fd = -1
    try:
        if path is not None:
            directory_fd = os.open(path, os.O_PATH | os.O_DIRECTORY | os.O_NOFOLLOW | os.O_CLOEXEC)
            info = os.fstat(directory_fd)
            if DirectoryIdentity(info.st_dev, info.st_ino) != expected:
                raise ConfinementUnavailable("Workspace identity changed.")
        ruleset = _Ruleset(_FS_RIGHTS, _TCP_RIGHTS, _SCOPE_RIGHTS if abi >= 6 else 0)
        # ABI 5 understands the first two u64 fields, ABI 6 adds scoped.
        size = 24 if abi >= 6 else 16
        ruleset_fd = int(libc.syscall(ctypes.c_long(_CREATE), ctypes.byref(ruleset),
                                     ctypes.c_size_t(size), ctypes.c_uint(0)))
        _checked(ruleset_fd)
        if not broker_only:
            rule = _PathRule(_READ_DIR, directory_fd)
            _checked(libc.syscall(ctypes.c_long(_ADD), ctypes.c_int(ruleset_fd),
                                  ctypes.c_int(1), ctypes.byref(rule), ctypes.c_uint(0)))
        _checked(libc.prctl(ctypes.c_int(_PR_SET_NO_NEW_PRIVS), ctypes.c_ulong(1),
                            ctypes.c_ulong(0), ctypes.c_ulong(0), ctypes.c_ulong(0)))
        _checked(libc.syscall(ctypes.c_long(_RESTRICT), ctypes.c_int(ruleset_fd),
                              ctypes.c_uint(0)))
        # An empty ruleset grants none of its handled rights.
        os.close(ruleset_fd)
        ruleset_fd = -1
        if directory_fd >= 0:
            os.close(directory_fd)
            directory_fd = -1
        _checked(lib.seccomp_load(context))
    finally:
        if ruleset_fd >= 0:
            os.close(ruleset_fd)
        if directory_fd >= 0:
            os.close(directory_fd)
        lib.seccomp_release(context)
