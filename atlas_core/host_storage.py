"""Fixed desktop host storage, checked before the sole receipt owner starts."""
from __future__ import annotations

import os
import stat
import sys
from dataclasses import dataclass
from pathlib import Path

from .directory_access import DirectoryIdentity, directory_identity
from .health_mission import MissionError
from .host_credentials import check_linux_host_credentials
from .windows_host_token import check_windows_host_token
from .windows_installation import check_windows_acl, check_windows_volume

HOST_DIRECTORY = "mission-host"
LEDGER_FILE = "health-host.sqlite3"
LOCK_FILE = "health-host.lock"


class HostStorageError(MissionError):
    """The private desktop host cannot safely initialize."""


def _ordinary_user() -> int | str:
    if sys.platform == "linux":
        return check_linux_host_credentials()
    if sys.platform == "win32":
        if sys.version_info < (3, 12, 4):
            raise HostStorageError("Private Windows directory creation requires a supported Python patch release.")
        return check_windows_host_token()
    raise HostStorageError("Unsupported desktop host platform.")


def _check(path: Path, user: int | str, *, directory: bool, private: bool = True) -> None:
    info = path.lstat()
    expected = stat.S_ISDIR if directory else stat.S_ISREG
    if (not expected(info.st_mode) or getattr(info, "st_file_attributes", 0) & 0x400
            or (not directory and info.st_nlink != 1)):
        raise HostStorageError("Unexpected host storage object.")
    if isinstance(user, int):
        mask = 0o077 if private else 0o022
        if info.st_uid != user or info.st_mode & mask:
            raise HostStorageError("Host storage permissions are not private.")
    else:
        check_windows_acl(path, directory=directory, private_user=user)


@dataclass(frozen=True, slots=True)
class PrivateHostStorage:
    """Trusted native caller supplies the pre-existing absolute app data root.

    No renderer-supplied path, no permission repair and no privilege changes.
    The OS, native parent directory and other same-user code remain trusted.
    """
    root: Path
    directory: Path
    user: int | str
    root_identity: DirectoryIdentity
    identity: DirectoryIdentity

    @classmethod
    def prepare(cls, app_data: Path) -> PrivateHostStorage:
        try:
            user = _ordinary_user()
            root_identity = directory_identity(app_data)
            if isinstance(user, str):
                check_windows_volume(app_data)
            _check(app_data, user, directory=True, private=False)
            directory = app_data / HOST_DIRECTORY
            # 0700 is applied at creation, not after a permissive creation.
            directory.mkdir(mode=0o700, exist_ok=True)
            identity = directory_identity(directory)
            storage = cls(app_data, directory, user, root_identity, identity)
            storage.validate()
            return storage
        except (OSError, ValueError, MissionError) as exc:
            raise HostStorageError("Private desktop host storage unavailable.") from exc

    def validate(self, *, header: bool = False) -> None:
        """Recheck the profile and fixed SQLite/lease files under the owner lease."""
        try:
            if (_ordinary_user() != self.user or directory_identity(self.root) != self.root_identity
                    or directory_identity(self.directory) != self.identity):
                raise HostStorageError("Host identity changed.")
            _check(self.root, self.user, directory=True, private=False)
            _check(self.directory, self.user, directory=True)
            for name in (LOCK_FILE, LEDGER_FILE, LEDGER_FILE + "-journal",
                         LEDGER_FILE + "-wal", LEDGER_FILE + "-shm"):
                path = self.directory / name
                try:
                    path.lstat()
                except FileNotFoundError:
                    continue
                if name.endswith(("-wal", "-shm")):
                    raise HostStorageError("Unsupported host journal mode.")
                _check(path, self.user, directory=False)
            # Refuse WAL-mode headers even if the sidecar files are absent.
            ledger = self.directory / LEDGER_FILE
            if header and ledger.exists() and ledger.stat().st_size:
                with ledger.open("rb") as stream:
                    header = stream.read(100)
                if len(header) != 100 or header[:16] != b"SQLite format 3\x00" or header[18:20] != b"\x01\x01":
                    raise HostStorageError("Unsupported host ledger header.")
        except (OSError, ValueError, MissionError) as exc:
            raise HostStorageError("Private desktop host storage unavailable.") from exc

    def create_ledger_file(self) -> None:
        """Under the host lease, create a private empty file if absent."""
        self.validate(header=True)
        path = self.directory / LEDGER_FILE
        flags = os.O_CREAT | os.O_EXCL | os.O_RDWR | getattr(os, "O_NOFOLLOW", 0) | getattr(os, "O_BINARY", 0)
        try:
            fd = os.open(path, flags, 0o600)
        except FileExistsError:
            pass
        else:
            os.close(fd)
        self.validate(header=True)
