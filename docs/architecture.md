# Mission 002 — Linux and Windows foundation

## Approved direction

Gateway → Atlas workspace (Horizon, Page, Connections, Workshop) → Script
Command Centre (Jobs, Missions, Ledger). Local-first; Markdown is the first
document format. Tauri, React/TypeScript and Rust form the native boundary;
Python 3.12+ performs trusted, bounded worker operations; SQLite persistence
is implemented in the document preview. Linux and Windows share application logic; only OS adapters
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

The initial increment contained navigation placeholders and the first registered
read-only worker. The subsequent document increment adds SQLite and a Markdown
source editor. The other nine scripts, worker IPC, snapshot/restore, and
packaging remain future work.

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

## Document storage increment

- A fixed, app-private SQLite file, with schema version 1 and transactional
  saves, stores Markdown source, title, revision and UTC update timestamp.
- The main local webview is granted only list/get/save document commands via an
  explicit Tauri application manifest. There is no arbitrary path, SQL, shell,
  network, or Python worker invocation from the renderer.
- Stale revisions fail without overwriting saved data. No unsaved-draft
  restoration or historical undo is implemented yet.
- Six native Rust tests cover creation, exact text round trips, input rejection,
  SQL metacharacters, schema versions, and persistence across database reopen.
  CI now requests native compilation and tests on Linux and Windows.
- Native UI acceptance: create a page, save, reopen, edit/save, restart and
  confirm the saved body, including Unicode and Markdown syntax. Verify that
  navigating away retains unsaved drafts and dirty pages cannot be replaced
  accidentally. Use test data; do not store irreplaceable documents yet.

Linux shell launch and layout verified by Leon on 3 December 2026.
On 3 December 2026, Linux UI acceptance confirmed that a test page was created,
saved, and remained listed after closing and relaunching Atlas. The manual
restart check passed. GitHub Actions run 47118030956 passed the Linux and Windows
native test matrix, including all six document tests and the 13 Python tests.
https://github.com/StoneVeld-Studios/Personal-Atlas/actions/runs/47118030956
Windows GUI launch, manual dirty-draft/conflict handling, crash recovery, and
backup/restore remain unverified or unimplemented; this is not a release.
