# Personal-Atlas

A local-first programmable workspace powered by a modular script engine.
Personal Atlas is a working title.

## Mission 002 — foundation

Target desktop systems: Linux and Windows. Development: Arch Linux/WSL.
Architecture: Tauri 2, React/TypeScript, Rust, Python 3.12+, SQLite,
Markdown (first document format). The Linux native shell has been launched successfully. The editor has passed Linux create/save/restart persistence acceptance and
remains a development preview pending Windows GUI acceptance.

- `src/`: React navigation shell and local Markdown source editor.
- `src-tauri/`: native shell with five bounded document/recovery commands; no general shell, file, SQL or network API exposed.
- `atlas_core/`: independent trusted-worker contract and initial read-only
  workspace health check. Not yet linked to the webview.
- `scripts/`: trusted script manifests, not executable user-supplied commands.
- `docs/architecture.md`: approved direction and incremental acceptance gates.

Run the worker tests from the repository root:

    python3 -m unittest discover -s tests -v

For a Windows installation with Python on PATH use `py -3 -m unittest discover -s tests -v`.

Native development requires the platform prerequisites documented at
https://v2.tauri.app/start/prerequisites/. On Windows use native Node and the
MSVC Rust toolchain with WebView2; on Linux use WebKitGTK 4.1 and system build
dependencies. Use Node LTS, npm and Rust stable. Install project dependencies
with `npm ci`, then run `npm run build` and `npm run tauri dev`.
The frontend dependency lockfile is committed. Linux and Windows native
compilation and tests passed in CI; the native Cargo lockfile still needs
review and commitment before packaging.
Do not run the development server on a public interface.

## Local document preview

Open **Page**, enter a title and Markdown text, then explicitly choose **Save page**.
Saved pages can be reopened after restart. Existing saved revisions cannot be
overwritten by a stale editor; copy your draft before discarding and reopening.
Navigation preserves drafts. The editor checkpoints one unsaved draft locally
after a 300 ms pause, and restores it on the next visit to Page after restart.
Wait for **Draft recovery ready** before closing Atlas. This is not autosave of
the saved document: only **Save page** commits a revision. The last keystrokes
may be lost if the process exits before the checkpoint completes. If an
original page changed, recovery opens the text as a new page rather than
overwriting it. Markdown Preview renders formatting without loading images,
executing HTML, or opening links. Export, delete, historical restore, and
document links remain pending.

Atlas stores its database as `atlas.sqlite3` in Tauri's OS-specific application
data directory for `za.co.stoneveldstudios.personal-atlas`. Linux and Windows
have separate local databases. No cloud synchronization or encryption at rest
is provided. Keep sensitive or irreplaceable documents out of this development
preview until backup and recovery have been verified. The current native input
safety limit is 4 MiB of UTF-8 Markdown per page and 200 title characters.

Native Rust tests: `cargo test --manifest-path src-tauri/Cargo.toml`.

Markdown preview tests: `npm test`.
