"""CI-only fixed embedded-runtime launch; never a production execution gate."""
from __future__ import annotations

import ctypes as c
import os
import subprocess
from ctypes import wintypes as w
from pathlib import Path

from .runtime_manifest import verify_windows_loader_candidate
from .windows_job import WindowsJob
from .windows_sandbox import (
    _CREATE_FLAGS, _ERROR_INSUFFICIENT_BUFFER, _JOB_LIST_ATTRIBUTE,
    _WAIT_OBJECT_0, _WAIT_TIMEOUT, _ProcessInfo, _ProcessNative,
    _StartupInfoEx, _bind, _require,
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


def run_embedded_diagnostic(root: Path, manifest: bytes, signature: bytes, *,
                            trusted_public_key: bytes, expected_release: int) -> None:
    """Verify and launch only the fixed CI compatibility probe, for ten seconds."""
    if (os.name != "nt" or os.environ.get("GITHUB_ACTIONS") != "true"
            or not os.environ.get("ATLAS_WINDOWS_EMBED_ROOT")
            or root != Path(os.environ["ATLAS_WINDOWS_EMBED_ROOT"])
            or root != root.resolve(strict=True)
            or root.parent != Path(os.environ["ProgramFiles"]).resolve(strict=True)
            or not root.name.startswith("atlas-runtime-test.")):
        raise OSError("Embedded launch requires the disposable Windows CI fixture.")
    verified = verify_windows_loader_candidate(
        root, manifest, signature, trusted_public_key=trusted_public_key,
        expected_release=expected_release)
    api = _LauncherNative()
    directory = c.create_unicode_buffer(32768)
    length = api.windows_directory(directory, len(directory))
    if not 0 < length < len(directory):
        raise OSError("Unable to resolve Windows directory.")
    # No inherited environment, handles, search path or workspace CWD.
    env = c.create_unicode_buffer(f"SystemRoot={directory.value}\0WINDIR={directory.value}\0\0")
    exe = str(verified.interpreter)
    command = c.create_unicode_buffer(subprocess.list2cmdline([exe, "-I", "-S", "-B", "-c", _PROBE]))
    job = WindowsJob()
    try:
        size = c.c_size_t()
        _require(not api.init_attributes(None, 2, 0, c.byref(size))
                 and c.get_last_error() == _ERROR_INSUFFICIENT_BUFFER)
        if not 0 < size.value <= 65536:
            raise OSError("Unexpected attribute list size.")
        attributes = c.create_string_buffer(size.value)
        _require(api.init_attributes(attributes, 2, 0, c.byref(size)))
        try:
            handles = (w.HANDLE * 1)(job.handle)
            policy = c.c_uint64(_IMAGE_CREATION_FLAGS)
            for kind, value in ((_JOB_LIST_ATTRIBUTE, handles), (_MITIGATION_ATTRIBUTE, policy)):
                _require(api.update_attribute(attributes, 0, kind, c.byref(value),
                                              c.sizeof(value), None, None))
            startup = _StartupInfoEx()
            startup.StartupInfo.cb = c.sizeof(startup)
            startup.lpAttributeList = c.cast(attributes, c.c_void_p)
            info = _ProcessInfo()
            _require(api.create_process(exe, command, None, None, False, _CREATE_FLAGS,
                                        env, str(verified.interpreter.parent),
                                        c.byref(startup), c.byref(info)))
            try:
                api.verify_suspended(info.hProcess, job, verified.interpreter)
                if api.resume(info.hThread) != 1:
                    raise OSError("Unexpected initial thread suspend count.")
                status = api.wait(info.hProcess, 10000)
                if status == _WAIT_TIMEOUT:
                    raise TimeoutError("Embedded runtime diagnostic timed out.")
                if status != _WAIT_OBJECT_0:
                    raise OSError("Embedded runtime diagnostic wait failed.")
                code = w.DWORD()
                _require(api.exit_code(info.hProcess, c.byref(code)))
                if code.value:
                    raise OSError(f"Embedded runtime diagnostic failed: {code.value}.")
            finally:
                try:
                    if api.wait(info.hProcess, 0) != _WAIT_OBJECT_0:
                        # Terminate directly even if the job membership check failed.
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
