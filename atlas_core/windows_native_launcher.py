"""CI-only fixed embedded-runtime launch; never a production execution gate."""
from __future__ import annotations

import ctypes as c
import hmac
import os
import secrets
import subprocess
import uuid
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from ctypes import wintypes as w
from pathlib import Path

from .broker_protocol import KEY_BYTES, WINDOWS_PREFIX, proof_for_frame
from .cause_kernel import Proposal
from .health_mission import Outcome, WorkerAbort
from .isolated_worker import _decode_response
from .registry import HealthResult
from .runtime_manifest import VerifiedRuntime, verify_windows_loader_candidate
from .workspace_authority import WorkspaceAuthority
from .workspace_broker import WorkspaceBroker
from .windows_job import WindowsJob
from .windows_sandbox import (
    _CREATE_FLAGS, _ERROR_INSUFFICIENT_BUFFER, _JOB_LIST_ATTRIBUTE,
    _WAIT_OBJECT_0, _WAIT_TIMEOUT, _ProcessInfo, _ProcessNative,
    _StartupInfoEx, _Native, _SecurityCapabilities, _SECURITY_CAPABILITIES_ATTRIBUTE,
    _bind, _hresult, _require,
)

_MITIGATION_ATTRIBUTE = 0x00020007
_IMAGE_LOAD_POLICY = 10
_IMAGE_CREATION_FLAGS = (1 << 52) | (1 << 56) | (1 << 60)
_REQUIRED_IMAGE_FLAGS = 0b111
# No caller-controlled script, user data, stdin or arbitrary arguments.
_PROBE = """
import os, sys, hashlib, ssl, sqlite3, socket, zlib
runtime = os.path.dirname(sys.executable)
normal = lambda path: os.path.normcase(os.path.normpath(path))
assert [normal(p) for p in sys.path] == [
    normal(os.path.join(runtime, "python312.zip")), normal(runtime)]
assert normal(os.getcwd()) == normal(runtime)
assert sys.flags.isolated and sys.flags.no_site and sys.flags.ignore_environment
assert "site" not in sys.modules
assert not any(name in os.environ for name in ("PATH", "PYTHONPATH", "PYTHONHOME"))
assert sys.version_info[:3] == (3, 12, 10)
"""


class _LauncherNative(_ProcessNative):
    def __init__(self) -> None:
        super().__init__()
        kernel = c.WinDLL("kernel32", use_last_error=True)
        self.windows_directory = _bind(kernel, "GetSystemWindowsDirectoryW", w.UINT,
                                       w.LPWSTR, w.UINT)
        self.mitigation = _bind(kernel, "GetProcessMitigationPolicy", w.BOOL,
                                w.HANDLE, c.c_int, c.c_void_p, c.c_size_t)
        self.image_name = _bind(kernel, "QueryFullProcessImageNameW", w.BOOL,
                                w.HANDLE, w.DWORD, w.LPWSTR, c.POINTER(w.DWORD))

    def verify_suspended(self, process: int, job: WindowsJob, expected: Path) -> None:
        """Refuse unless the OS reports the expected image, job and mitigations."""
        member = w.BOOL()
        _require(self.in_job(process, job.handle, c.byref(member)))
        flags = w.DWORD()
        _require(self.mitigation(process, _IMAGE_LOAD_POLICY, c.byref(flags), c.sizeof(flags)))
        name = c.create_unicode_buffer(32768)
        length = w.DWORD(len(name))
        _require(self.image_name(process, 0, name, c.byref(length)))
        if (not member.value or flags.value & _REQUIRED_IMAGE_FLAGS != _REQUIRED_IMAGE_FLAGS
                or Path(name.value) != expected):
            raise OSError("Suspended runtime launch policy rejected.")


class _AppContainerLauncher(_Native, _LauncherNative):
    """Combine token and image checks using the same native process bindings."""


_HANDLE_LIST_ATTRIBUTE = 0x00020002
_STARTF_USESTDHANDLES = 0x00000100


def _fixture_runtime(root: Path, manifest: bytes, signature: bytes, *,
                     trusted_public_key: bytes, expected_release: int) -> VerifiedRuntime:
    """Admit only the disposable signed CI fixture, never a user installation."""
    if (os.name != "nt" or os.environ.get("GITHUB_ACTIONS") != "true"
            or not os.environ.get("ATLAS_WINDOWS_EMBED_ROOT")
            or root != Path(os.environ["ATLAS_WINDOWS_EMBED_ROOT"])
            or root != root.resolve(strict=True)
            or root.parent != Path(os.environ["ProgramFiles"]).resolve(strict=True)
            or not root.name.startswith("atlas-runtime-test.")):
        raise OSError("Embedded launch requires the disposable Windows CI fixture.")
    return verify_windows_loader_candidate(
        root, manifest, signature, trusted_public_key=trusted_public_key,
        expected_release=expected_release)


@contextmanager
def _suspended(api: _LauncherNative, verified: VerifiedRuntime, args: list[str], *,
               sid: c.c_void_p | None = None,
               child_handles: tuple[int, int] | None = None) -> Iterator[_ProcessInfo]:
    """Create the fixed child and verify its OS-enforced policy before yielding."""
    directory = c.create_unicode_buffer(32768)
    length = api.windows_directory(directory, len(directory))
    if not 0 < length < len(directory):
        raise OSError("Unable to resolve Windows directory.")
    values = {"SystemRoot": directory.value, "WINDIR": directory.value}
    if sid is not None:
        # AppContainer setup needs these OS profile variables, not credentials.
        values.update({key: os.environ[key] for key in ("LOCALAPPDATA", "TEMP", "TMP", "USERPROFILE")})
    env = c.create_unicode_buffer("\0".join(f"{k}={v}" for k, v in sorted(values.items())) + "\0\0")
    exe = str(verified.interpreter)
    command = c.create_unicode_buffer(subprocess.list2cmdline([exe, "-I", "-S", "-B", *args]))
    job = WindowsJob()
    try:
        handles = (w.HANDLE * 1)(job.handle)
        policy = c.c_uint64(_IMAGE_CREATION_FLAGS)
        entries = [(_JOB_LIST_ATTRIBUTE, handles), (_MITIGATION_ATTRIBUTE, policy)]
        if sid is not None:
            entries.append((_SECURITY_CAPABILITIES_ATTRIBUTE, _SecurityCapabilities(sid, None, 0, 0)))
        if child_handles is not None:
            entries.append((_HANDLE_LIST_ATTRIBUTE, (w.HANDLE * 2)(*child_handles)))
        size = c.c_size_t()
        count = len(entries)
        _require(not api.init_attributes(None, count, 0, c.byref(size))
                 and c.get_last_error() == _ERROR_INSUFFICIENT_BUFFER)
        if not 0 < size.value <= 65536:
            raise OSError("Unexpected attribute list size.")
        attributes = c.create_string_buffer(size.value)
        _require(api.init_attributes(attributes, count, 0, c.byref(size)))
        try:
            for kind, value in entries:
                _require(api.update_attribute(attributes, 0, kind, c.byref(value),
                                              c.sizeof(value), None, None))
            startup = _StartupInfoEx()
            startup.StartupInfo.cb = c.sizeof(startup)
            startup.lpAttributeList = c.cast(attributes, c.c_void_p)
            if child_handles is not None:
                startup.StartupInfo.dwFlags = _STARTF_USESTDHANDLES
                startup.StartupInfo.hStdInput = child_handles[0]
                # Merge stderr into the bounded proof pipe; any diagnostics
                # contaminate the proof and are rejected, never logged.
                startup.StartupInfo.hStdOutput = startup.StartupInfo.hStdError = child_handles[1]
            info = _ProcessInfo()
            _require(api.create_process(exe, command, None, None, child_handles is not None,
                                        _CREATE_FLAGS, env, str(verified.interpreter.parent),
                                        c.byref(startup), c.byref(info)))
            try:
                api.verify_suspended(info.hProcess, job, verified.interpreter)
                if sid is not None:
                    if not isinstance(api, _AppContainerLauncher):
                        raise OSError("Missing AppContainer verifier.")
                    api.verify(info.hProcess, sid, job)
                yield info
            finally:
                try:
                    if api.wait(info.hProcess, 0) != _WAIT_OBJECT_0:
                        if not api.terminate(info.hProcess, 1):
                            _require(api.wait(info.hProcess, 0) == _WAIT_OBJECT_0)
                        if api.wait(info.hProcess, 5000) != _WAIT_OBJECT_0:
                            raise OSError("Embedded runtime diagnostic did not terminate.")
                finally:
                    try:
                        _require(api.close(info.hThread))
                    finally:
                        _require(api.close(info.hProcess))
        finally:
            api.delete_attributes(attributes)
    finally:
        job.close()


def _resume(api: _LauncherNative, info: _ProcessInfo) -> None:
    if api.resume(info.hThread) != 1:
        raise OSError("Unexpected initial thread suspend count.")


def _exit_ok(api: _LauncherNative, info: _ProcessInfo) -> None:
    code = w.DWORD()
    _require(api.exit_code(info.hProcess, c.byref(code)))
    if code.value:
        raise OSError(f"Embedded runtime diagnostic failed: {code.value}.")


def run_embedded_diagnostic(root: Path, manifest: bytes, signature: bytes, *,
                            trusted_public_key: bytes, expected_release: int) -> None:
    """Verify and launch only the fixed CI compatibility probe, for ten seconds."""
    verified = _fixture_runtime(root, manifest, signature, trusted_public_key=trusted_public_key,
                                expected_release=expected_release)
    api = _LauncherNative()
    with _suspended(api, verified, ["-c", _PROBE]) as info:
        _resume(api, info)
        status = api.wait(info.hProcess, 10000)
        if status == _WAIT_TIMEOUT:
            raise TimeoutError("Embedded runtime diagnostic timed out.")
        if status != _WAIT_OBJECT_0:
            raise OSError("Embedded runtime diagnostic wait failed.")
        _exit_ok(api, info)


@contextmanager
def _profile(api: _AppContainerLauncher) -> Iterator[c.c_void_p]:
    """Own a fresh zero-capability profile for this disposable CI child."""
    name = "Stoneveld.Atlas.Broker." + uuid.uuid4().hex
    sid = c.c_void_p()
    _hresult(api.create_profile(name, name, "Disposable Atlas broker test", None, 0, c.byref(sid)))
    try:
        yield sid
    finally:
        try:
            if api.free_sid(sid):
                raise OSError("AppContainer SID cleanup failed.")
        finally:
            _hresult(api.delete_profile(name))


def run_embedded_broker_diagnostic(
    root: Path, manifest: bytes, signature: bytes, *, trusted_public_key: bytes,
    expected_release: int, authority: WorkspaceAuthority, proposal: Proposal,
    cancelled: Callable[[], bool],
) -> HealthResult:
    """CI-only signed AppContainer worker; no workspace path or generic command."""
    verified = _fixture_runtime(root, manifest, signature, trusted_public_key=trusted_public_key,
                                expected_release=expected_release)
    import msvcrt
    api = _AppContainerLauncher()
    kernel = c.WinDLL("kernel32", use_last_error=True)
    peek = _bind(kernel, "PeekNamedPipe", w.BOOL, w.HANDLE, c.c_void_p, w.DWORD,
                 c.c_void_p, c.POINTER(w.DWORD), c.c_void_p)

    def check_active() -> float:
        if cancelled():
            raise WorkerAbort(Outcome.CANCELLED, "cancelled")
        if authority.snapshot() != selection:
            raise WorkerAbort(Outcome.DENIED, "selection_changed")
        return broker.remaining_seconds()

    with authority.commit_guard():
        broker = WorkspaceBroker(authority, proposal, cancelled=cancelled)
        selection = authority.snapshot()
    if selection is None or root.is_relative_to(selection.path) or selection.path.is_relative_to(root):
        raise WorkerAbort(Outcome.DENIED, "selection_changed")
    descriptors: set[int] = set()

    def close_fd(fd: int) -> None:
        descriptors.remove(fd)
        os.close(fd)

    try:
        check_active()
        with _profile(api) as sid:
            child_in, parent_in = os.pipe()
            descriptors.update((child_in, parent_in))
            parent_out, child_out = os.pipe()
            descriptors.update((parent_out, child_out))
            for fd in (child_in, child_out):
                os.set_inheritable(fd, True)
            handles = (msvcrt.get_osfhandle(child_in), msvcrt.get_osfhandle(child_out))
            with _suspended(api, verified, [str(verified.worker)], sid=sid, child_handles=handles) as info:
                close_fd(child_in)
                close_fd(child_out)
                check_active()
                frame = WINDOWS_PREFIX + secrets.token_bytes(KEY_BYTES) + broker.request
                expected = proof_for_frame(frame)
                # The frame is much smaller than the anonymous pipe buffer.
                # Send once, only after the suspended native checks passed.
                if os.write(parent_in, frame) != len(frame):
                    raise OSError("Incomplete broker request.")
                close_fd(parent_in)
                check_active()
                _resume(api, info)
                while True:
                    remaining = check_active()
                    status = api.wait(info.hProcess, max(1, min(20, int(remaining * 1000))))
                    if status == _WAIT_OBJECT_0:
                        break
                    if status != _WAIT_TIMEOUT:
                        raise OSError("Broker worker wait failed.")
                _exit_ok(api, info)
                check_active()
                available = w.DWORD()
                _require(peek(msvcrt.get_osfhandle(parent_out), None, 0, None, c.byref(available), None))
                if available.value != KEY_BYTES:
                    raise OSError("Unexpected worker proof length.")
                proof = os.read(parent_out, KEY_BYTES)
                if not hmac.compare_digest(proof, expected):
                    raise OSError("Worker proof rejected.")
                check_active()
            # No metadata I/O until the child and OS handles are gone.
        return _decode_response(broker.respond(broker.request))
    finally:
        for fd in tuple(descriptors):
            close_fd(fd)
