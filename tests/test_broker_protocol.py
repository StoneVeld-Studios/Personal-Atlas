"""Path-free proof and real supervised worker acceptance regressions."""
from __future__ import annotations

import hashlib
import hmac
import json
import secrets
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from atlas_core.broker_protocol import CONFINED_PREFIX, KEY_BYTES, PREFIX, WINDOWS_PREFIX, MAX_FRAME, proof_for_frame
from atlas_core.health_mission import Outcome, WorkerAbort
from atlas_core.registry import host_platform
from atlas_core.worker_package import build_archive, supervised_broker_probe
from atlas_core.worker_supervisor import _supervise
from atlas_core.workspace_authority import WorkspaceAuthority
from atlas_core.workspace_broker import WorkspaceBroker


class BrokerProtocolTests(unittest.TestCase):
    def test_exact_frame_and_domain_separation(self) -> None:
        request = b'{"version":1,"request_id":"12345678-1234-1234-1234-123456789012","operation":"workspace-health"}'
        key = bytes(range(KEY_BYTES))
        frame = PREFIX + key + request
        self.assertEqual(proof_for_frame(frame),
                         hmac.digest(key, b"atlas-worker-proof-v1\0" + request, "sha256"))
        self.assertNotEqual(proof_for_frame(frame), proof_for_frame(PREFIX + bytes(KEY_BYTES) + request))
        self.assertNotEqual(proof_for_frame(frame),
                            proof_for_frame(CONFINED_PREFIX + key + request))
        self.assertNotEqual(proof_for_frame(CONFINED_PREFIX + key + request),
                            proof_for_frame(WINDOWS_PREFIX + key + request))
        for invalid in (
            frame + b" ", frame.replace(b'"version":1', b'"version":true'),
            frame.replace(b'"version":1', b'"version":1,"version":1'),
            frame.replace(b'"operation":', b'"path":"secret","operation":'),
            frame.replace(b'workspace-health', b'read-file'),
            frame.replace(b'12345678-', b'1234567-'),
            PREFIX + key, b"x" * (MAX_FRAME + 1),
        ):
            with self.subTest(invalid=invalid), self.assertRaises(ValueError):
                proof_for_frame(invalid)


class BrokerTransportTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self) -> None:
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve()
        self.workspace = self.root / "private-workspace"
        self.workspace.mkdir()
        self.note = self.workspace / "private.md"
        self.note.write_text("synthetic content", encoding="utf-8")
        self.authority = WorkspaceAuthority()
        self.proposal = self.authority.select(self.workspace)
        self.artifact = self.root / "worker.pyz"
        self.artifact.write_bytes(build_archive(Path(__file__).resolve().parent.parent))
        self.digest = hashlib.sha256(self.artifact.read_bytes()).hexdigest()
        self.interpreter = Path(sys.executable).resolve()
        with self.interpreter.open("rb") as stream:
            self.runtime_digest = hashlib.file_digest(stream, "sha256").hexdigest()

    async def launch(self, *, cancelled=lambda: False, require_os_confinement=False):
        return await supervised_broker_probe(
            self.artifact, self.digest, self.interpreter, self.runtime_digest,
            self.authority, self.proposal, staging_root=self.root, cancelled=cancelled,
            require_os_confinement=require_os_confinement)

    async def test_real_child_private_pipe_only_and_host_metadata(self) -> None:
        key = secrets.token_bytes(KEY_BYTES)
        async def capture(argv, request, **kwargs):
            self.assertTrue(request.startswith(PREFIX + key))
            data = json.loads(request[len(PREFIX) + KEY_BYTES:])
            self.assertEqual(set(data), {"version", "request_id", "operation"})
            self.assertNotIn(str(self.workspace).encode(), request)
            self.assertNotIn(key.hex(), repr((argv, kwargs["env"])))
            result = await _supervise(argv, request, **kwargs)
            return result
        with patch("atlas_core.worker_package.secrets.token_bytes", return_value=key), \
                patch("atlas_core.worker_package._supervise", side_effect=capture):
            result = await self.launch()
        self.assertTrue(result.readable_directory)
        self.assertEqual(result.platform, host_platform())
        self.assertEqual(self.note.read_text(encoding="utf-8"), "synthetic content")

    async def test_invalid_or_replayed_proof_rejected_before_metadata_io(self) -> None:
        old_request = WorkspaceBroker(self.authority, self.proposal).request
        old_key = bytes(KEY_BYTES)
        old_proof = proof_for_frame(PREFIX + old_key + old_request)
        for invalid in (b"", b"x" * KEY_BYTES, old_proof, old_proof + b"x"):
            async def replay(_argv, _request, **kwargs):
                return kwargs["decode"](invalid)
            with patch("atlas_core.worker_package.secrets.token_bytes", return_value=b"z" * KEY_BYTES), \
                    patch("atlas_core.worker_package._supervise", side_effect=replay), \
                    patch("atlas_core.workspace_broker.probe_directory") as probe:
                with self.assertRaises(WorkerAbort):
                    await self.launch()
                probe.assert_not_called()

    async def test_revocation_before_valid_proof_denies_broker(self) -> None:
        async def revoke(_argv, request, **kwargs):
            self.authority.revoke()
            return kwargs["decode"](proof_for_frame(request))
        with patch("atlas_core.worker_package._supervise", side_effect=revoke), \
                patch("atlas_core.workspace_broker.probe_directory") as probe:
            with self.assertRaises(WorkerAbort) as failure:
                await self.launch()
            self.assertEqual(failure.exception.outcome, Outcome.DENIED)
            probe.assert_not_called()

    async def test_expired_proof_denied_before_metadata_io(self) -> None:
        with patch("atlas_core.workspace_broker.time.monotonic_ns", return_value=0) as now:
            async def expire(_argv, request, **kwargs):
                now.return_value = 5_000_000_000
                return kwargs["decode"](proof_for_frame(request))
            with patch("atlas_core.worker_package._supervise", side_effect=expire), \
                    patch("atlas_core.workspace_broker.probe_directory") as probe:
                with self.assertRaises(WorkerAbort) as failure:
                    await self.launch()
                self.assertEqual(failure.exception.reason, "worker_timeout")
                probe.assert_not_called()

    async def test_valid_proof_is_consumed_once_even_with_same_session(self) -> None:
        async def duplicate(_argv, request, **kwargs):
            proof = proof_for_frame(request)
            first = kwargs["decode"](proof)
            with self.assertRaises(WorkerAbort):
                kwargs["decode"](proof)
            return first
        with patch("atlas_core.worker_package._supervise", side_effect=duplicate), \
                patch("atlas_core.workspace_broker.probe_directory") as probe:
            self.assertTrue((await self.launch()).readable_directory)
            probe.assert_called_once()

    async def test_real_worker_refuses_noncanonical_broker_frame(self) -> None:
        request = WorkspaceBroker(self.authority, self.proposal).request
        result = subprocess.run(
            [str(self.interpreter), "-I", "-S", "-B", str(self.artifact)],
            input=PREFIX + bytes(KEY_BYTES) + request + b" ",
            capture_output=True, timeout=5, check=False)
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(result.stdout, b'{"status":"failed"}')
        self.assertEqual(result.stderr, b"")

    async def test_required_profile_refuses_unsupported_host_before_launch(self) -> None:
        with patch("atlas_core.worker_package.sys.platform", "win32"), \
                patch("atlas_core.worker_package._supervise") as launch:
            with self.assertRaises(WorkerAbort):
                await self.launch(require_os_confinement=True)
            launch.assert_not_called()

    async def test_confined_proof_cannot_be_downgraded(self) -> None:
        async def downgrade(_argv, frame, **kwargs):
            self.assertTrue(frame.startswith(CONFINED_PREFIX))
            return kwargs["decode"](proof_for_frame(PREFIX + frame[len(CONFINED_PREFIX):]))
        with patch("atlas_core.worker_package.sys.platform", "linux"), \
                patch("atlas_core.worker_package._supervise", side_effect=downgrade), \
                patch("atlas_core.workspace_broker.probe_directory") as probe:
            with self.assertRaises(WorkerAbort):
                await self.launch(require_os_confinement=True)
            probe.assert_not_called()

    async def test_prelaunch_cancellation_and_integrity_refuse_transmission(self) -> None:
        with patch("atlas_core.worker_package._supervise") as launch:
            with self.assertRaises(WorkerAbort) as failure:
                await self.launch(cancelled=lambda: True)
            self.assertEqual(failure.exception.outcome, Outcome.CANCELLED)
            self.runtime_digest = "0" * 64
            with self.assertRaises(WorkerAbort):
                await self.launch()
            launch.assert_not_called()


if __name__ == "__main__":
    unittest.main()
