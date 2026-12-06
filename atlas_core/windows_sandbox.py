"""Development-only native AppContainer launch and acceptance fixture.

No renderer or mission dispatch uses this module. The real Python worker
needs a protected distribution and brokered workspace handles first.
"""
from __future__ import annotations

import ctypes as c
import os
import subprocess
import uuid
from ctypes import wintypes as w
from pathlib import Path

from .windows_job import WindowsJob

_SECURITY_CAPABILITIES_ATTRIBUTE = 0x00020009
_JOB_LIST_ATTRIBUTE = 0x0002000D
_CREATE_FLAGS = 0x00080000 | 0x00000004 | 0x08000000 | 0x00000400
_TOKEN_QUERY = 0x0008
_TOKEN_IS_APPCONTAINER = 29
_TOKEN_CAPABILITIES = 30
_TOKEN_APPCONTAINER_SID = 31
_WAIT_OBJECT_0 = 0
_WAIT_TIMEOUT = 258
_ERROR_INSUFFICIENT_BUFFER = 122


class _SecurityCapabilities(c.Structure):
    _fields_ = [("AppContainerSid", c.c_void_p), ("Capabilities", c.c_void_p),
                ("CapabilityCount", w.DWORD), ("Reserved", w.DWORD)]


class _StartupInfo(c.Structure):
    _fields_ = [
        ("cb", w.DWORD), ("lpReserved", w.LPWSTR), ("lpDesktop", w.LPWSTR),
        ("lpTitle", w.LPWSTR), ("dwX", w.DWORD), ("dwY", w.DWORD),
        ("dwXSize", w.DWORD), ("dwYSize", w.DWORD), ("dwXCountChars", w.DWORD),
        ("dwYCountChars", w.DWORD), ("dwFillAttribute", w.DWORD),
        ("dwFlags", w.DWORD), ("wShowWindow", w.WORD), ("cbReserved2", w.WORD),
        ("lpReserved2", c.c_void_p), ("hStdInput", w.HANDLE),
        ("hStdOutput", w.HANDLE), ("hStdError", w.HANDLE),
    ]


class _StartupInfoEx(c.Structure):
    _fields_ = [("StartupInfo", _StartupInfo), ("lpAttributeList", c.c_void_p)]


class _ProcessInfo(c.Structure):
    _fields_ = [("hProcess", w.HANDLE), ("hThread", w.HANDLE),
                ("dwProcessId", w.DWORD), ("dwThreadId", w.DWORD)]


def _bind(dll, name: str, result, *args):
    fn = getattr(dll, name)
    fn.restype = result
    fn.argtypes = list(args)
    return fn


def _require(ok: bool) -> None:
    if not ok:
        raise c.WinError(c.get_last_error())


def _hresult(value: int) -> None:
    if value != 0:
        raise OSError(f"AppContainer profile operation failed: 0x{value & 0xffffffff:08x}")


class _ProcessNative:
    """Shared Win32 process creation bindings for development diagnostics."""

    def __init__(self) -> None:
        if os.name != "nt":
            raise OSError("Native process diagnostics require Windows.")
        kernel = c.WinDLL("kernel32", use_last_error=True)
        void, size, dword, handle = c.c_void_p, c.c_size_t, w.DWORD, w.HANDLE
        self.init_attributes = _bind(kernel, "InitializeProcThreadAttributeList",
                                     w.BOOL, void, dword, dword, c.POINTER(size))
        self.update_attribute = _bind(kernel, "UpdateProcThreadAttribute", w.BOOL,
                                      void, dword, size, void, size, void, void)
        self.delete_attributes = _bind(kernel, "DeleteProcThreadAttributeList",
                                       None, void)
        self.create_process = _bind(kernel, "CreateProcessW", w.BOOL, w.LPCWSTR,
                                    w.LPWSTR, void, void, w.BOOL, dword, void,
                                    w.LPCWSTR, c.POINTER(_StartupInfoEx),
                                    c.POINTER(_ProcessInfo))
        self.in_job = _bind(kernel, "IsProcessInJob", w.BOOL,
                            handle, handle, c.POINTER(w.BOOL))
        self.resume = _bind(kernel, "ResumeThread", dword, handle)
        self.wait = _bind(kernel, "WaitForSingleObject", dword, handle, dword)
        self.exit_code = _bind(kernel, "GetExitCodeProcess", w.BOOL,
                               handle, c.POINTER(dword))
        self.terminate = _bind(kernel, "TerminateProcess", w.BOOL, handle, dword)
        self.close = _bind(kernel, "CloseHandle", w.BOOL, handle)
        self.system_directory = _bind(kernel, "GetSystemDirectoryW", w.UINT,
                                      w.LPWSTR, w.UINT)


class _Native(_ProcessNative):
    def __init__(self) -> None:
        super().__init__()
        kernel = c.WinDLL("kernel32", use_last_error=True)
        security = c.WinDLL("advapi32", use_last_error=True)
        profiles = c.WinDLL("userenv", use_last_error=True)
        ole = c.WinDLL("ole32", use_last_error=True)
        void, dword, handle = c.c_void_p, w.DWORD, w.HANDLE
        self.create_profile = _bind(profiles, "CreateAppContainerProfile", c.c_int32,
                                    w.LPCWSTR, w.LPCWSTR, w.LPCWSTR, void, dword,
                                    c.POINTER(void))
        self.delete_profile = _bind(profiles, "DeleteAppContainerProfile", c.c_int32,
                                    w.LPCWSTR)
        self.free_sid = _bind(security, "FreeSid", void, void)
        self.sid_string = _bind(security, "ConvertSidToStringSidW", w.BOOL,
                                void, c.POINTER(void))
        self.profile_path = _bind(profiles, "GetAppContainerFolderPath", c.c_int32,
                                  w.LPCWSTR, c.POINTER(void))
        self.local_free = _bind(kernel, "LocalFree", void, void)
        self.task_free = _bind(ole, "CoTaskMemFree", None, void)
        self.equal_sid = _bind(security, "EqualSid", w.BOOL, void, void)
        self.open_token = _bind(security, "OpenProcessToken", w.BOOL,
                                handle, dword, c.POINTER(handle))
        self.token_info = _bind(security, "GetTokenInformation", w.BOOL,
                                handle, c.c_int, void, dword, c.POINTER(dword))

    def profile_output(self, sid: c.c_void_p) -> str:
        """Resolve an output file only inside the new disposable profile."""
        sid_text = c.c_void_p()
        _require(self.sid_string(sid, c.byref(sid_text)))
        try:
            folder = c.c_void_p()
            _hresult(self.profile_path(c.wstring_at(sid_text), c.byref(folder)))
            try:
                path = Path(c.wstring_at(folder)).resolve(strict=True)
                packages = (Path(os.environ["LOCALAPPDATA"]) / "Packages").resolve(strict=True)
                if not path.is_relative_to(packages) or path == packages:
                    raise OSError("Unexpected AppContainer storage path.")
                return str(path / "atlas-diagnostic.bin")
            finally:
                self.task_free(folder)
        finally:
            if self.local_free(sid_text):
                raise OSError("SID string cleanup failed.")

    def token_buffer(self, token: int, kind: int):
        size = w.DWORD()
        _require(not self.token_info(token, kind, None, 0, c.byref(size))
                 and c.get_last_error() == _ERROR_INSUFFICIENT_BUFFER)
        if not 0 < size.value <= 65536:
            raise OSError("Unexpected token information size.")
        buffer = c.create_string_buffer(size.value)
        _require(self.token_info(token, kind, buffer, size, c.byref(size)))
        return buffer

    def verify(self, process: int, sid: c.c_void_p, job: WindowsJob) -> None:
        """Confirm the security token and job before any user-mode execution."""
        token = w.HANDLE()
        _require(self.open_token(process, _TOKEN_QUERY, c.byref(token)))
        try:
            is_container = self.token_buffer(token, _TOKEN_IS_APPCONTAINER)
            capabilities = self.token_buffer(token, _TOKEN_CAPABILITIES)
            actual_sid = self.token_buffer(token, _TOKEN_APPCONTAINER_SID)
            if (w.DWORD.from_buffer(is_container).value != 1
                    or w.DWORD.from_buffer(capabilities).value != 0
                    or not self.equal_sid(c.c_void_p.from_buffer(actual_sid), sid)):
                raise OSError("Unexpected AppContainer identity or capabilities.")
        finally:
            _require(self.close(token))
        member = w.BOOL()
        _require(self.in_job(process, job.handle, c.byref(member)))
        if not member.value:
            raise OSError("Child is not in the requested job.")


def _run_diagnostic(program: str, args: tuple[str, ...], *, timeout_ms: int = 10000) -> int:
    """Run a test-only system executable in a disposable zero-capability profile.

    No inherited handles, shell search, arbitrary executable path, or fallback.
    The calling test owns all input arguments; never expose this to the UI.
    """
    if program not in ("cmd.exe", "curl.exe") or not 1 <= timeout_ms <= 30000:
        raise ValueError("Invalid diagnostic launch.")
    api = _Native()
    directory = c.create_unicode_buffer(32768)
    length = api.system_directory(directory, len(directory))
    if not 0 < length < len(directory):
        raise OSError("Unable to resolve the system directory.")
    exe = str(Path(directory.value) / program)
    if program == "cmd.exe":
        if len(args) != 1:
            raise ValueError("Expected one fixed test command.")
        # cmd /s /c strips the outer quotes; its inner path quoting is not
        # the standard C-runtime argv quoting used by list2cmdline.
        line = subprocess.list2cmdline([exe]) + ' /d /q /s /c "' + args[0] + '"'
    else:
        line = ""  # Resolve private output after profile creation.
    # Windows needs the real user profile paths to construct its redirected
    # AppContainer environment. Pass only these OS bootstrap variables,
    # never the full broker environment or credentials.
    keys = ("LOCALAPPDATA", "SystemRoot", "TEMP", "TMP", "USERPROFILE", "WINDIR")
    values = {key: os.environ[key] for key in keys}
    environment = c.create_unicode_buffer(
        "\0".join(f"{key}={value}" for key, value in values.items()) + "\0\0"
    )
    name = "Stoneveld.Atlas.Diagnostic." + uuid.uuid4().hex
    sid = c.c_void_p()
    _hresult(api.create_profile(name, name, "Disposable Atlas security test", None,
                                0, c.byref(sid)))
    try:
        if program == "curl.exe":
            resolved = tuple(api.profile_output(sid) if arg == "@profile-output" else arg
                             for arg in args)
            line = subprocess.list2cmdline([exe, *resolved])
        command = c.create_unicode_buffer(line)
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
                capabilities = _SecurityCapabilities(sid, None, 0, 0)
                handles = (w.HANDLE * 1)(job.handle)
                _require(api.update_attribute(attributes, 0, _SECURITY_CAPABILITIES_ATTRIBUTE,
                                              c.byref(capabilities), c.sizeof(capabilities),
                                              None, None))
                _require(api.update_attribute(attributes, 0, _JOB_LIST_ATTRIBUTE,
                                              handles, c.sizeof(handles), None, None))
                startup = _StartupInfoEx()
                startup.StartupInfo.cb = c.sizeof(startup)
                startup.lpAttributeList = c.cast(attributes, c.c_void_p)
                info = _ProcessInfo()
                _require(api.create_process(exe, command, None, None, False, _CREATE_FLAGS,
                                            environment, directory.value,
                                            c.byref(startup), c.byref(info)))
                try:
                    api.verify(info.hProcess, sid, job)
                    if api.resume(info.hThread) != 1:
                        raise OSError("Unexpected initial thread suspend count.")
                    status = api.wait(info.hProcess, timeout_ms)
                    if status == _WAIT_TIMEOUT:
                        raise TimeoutError("AppContainer diagnostic timed out.")
                    if status != _WAIT_OBJECT_0:
                        raise OSError("AppContainer diagnostic wait failed.")
                    code = w.DWORD()
                    _require(api.exit_code(info.hProcess, c.byref(code)))
                    return code.value
                finally:
                    try:
                        if api.wait(info.hProcess, 0) != _WAIT_OBJECT_0:
                            # Closing the job kills even a still-suspended child.
                            job.close()
                            if api.wait(info.hProcess, 5000) != _WAIT_OBJECT_0:
                                raise OSError("AppContainer process did not terminate.")
                    finally:
                        try:
                            _require(api.close(info.hThread))
                        finally:
                            _require(api.close(info.hProcess))
            finally:
                api.delete_attributes(attributes)
        finally:
            job.close()
    finally:
        try:
            if api.free_sid(sid):
                raise OSError("AppContainer SID cleanup failed.")
        finally:
            _hresult(api.delete_profile(name))
