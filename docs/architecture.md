# Mission 002 — Linux and Windows foundation

## Approved direction

Gateway → Atlas workspace (Horizon, Page, Connections, Workshop) → Script
Command Centre (Jobs, Missions, Ledger). Local-first; Markdown is the first
document format. Tauri, React/TypeScript and Rust form the native boundary;
Python 3.12+ performs trusted, bounded worker operations; SQLite persistence
is planned. Linux and Windows share application logic; only OS adapters
vary. No macOS build target in this mission. The name remains provisional.

## Security boundaries

The renderer is untrusted as a source of authority. No generic command,
shell, arbitrary file or remote network API is exposed by the foundation.
The trusted registry validates manifests with exact known fields, refuses
unknown IDs and rejects privilege expansion. Only compiled-in registered
handlers execute. Never load a Python module, subprocess command, or
executor from a mutable manifest. The initial health check reads only
metadata for an explicitly selected real directory; it does not traverse
files, modify documents or send data. Native workspace selection,
cancellation/timeouts, external worker isolation, durable job state, and
authorization must be implemented before exposing execution to the UI.

The eventual document pipeline: inspect → propose formatting → preview →
explicit apply → undo using a verified snapshot. No worker may silently
write a file. Restrict writes to a user-selected workspace; check path
containment, links and concurrent edits at actual write time. Never store
personal data/secrets in Git or expose a network listener.

## Vertical slice and initial catalogue

1. Gateway and settings; workspace navigation.
2. Markdown edit, atomic save and reopen with conflict handling.
3. Trusted manifest registry and worker invocation boundary.
4. Command Centre, job history and explicit preview/apply/undo.
5. Initial scripts: Workspace Health Check, Dependency Inspector,
   Document Statistics, Heading Inspector, Reference Validator,
   Whitespace Formatter, Heading Normaliser, Table of Contents Generator,
   Document Snapshot, Document Restore.

This increment contains navigation placeholders and the first registered
read-only worker. The other nine scripts, editor, SQLite, worker IPC,
snapshot/restore, visual acceptance and packaging remain future work.

## Verification gates

- Standard-library Python worker tests on Linux and Windows.
- Review the committed npm lockfile; create and verify the Cargo lockfile before packaging.
- Build/typecheck React, compile Tauri on native Windows and Linux, test
  actual GUI on both. WSLg may exercise Linux only; it is not Windows proof.
- Verify denied IPC, no access outside an explicitly chosen workspace,
  malformed manifests, safe failures and absence of secrets in logs.
- Test document format, reopen, crash recovery and undo before users rely
  on the editor. No release until acceptance is documented.

Native prerequisites and installers: https://v2.tauri.app/start/prerequisites/

## Initial checkpoint evidence

13 Python unit tests passed on Linux (Python 3.12); TypeScript and Vite production build passed using Node 24. Native Rust toolchain and GUI execution have not been verified. CI is configured for Python and frontend checks on Linux and Windows. No release or installer is published.
