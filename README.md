# Personal-Atlas

A local-first programmable workspace powered by a modular script engine.
Personal Atlas is a working title.

## Mission 002 — foundation

Target desktop systems: Linux and Windows. Development: Arch Linux/WSL.
Architecture: Tauri 2, React/TypeScript, Rust, Python 3.12+, SQLite (planned),
Markdown (first document format). The native host and editor integration are
not yet validated or released.

- `src/`: React navigation shell; placeholders are explicitly identified.
- `src-tauri/`: minimal native shell; no shell, file, or network IPC exposed.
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
The frontend dependency lockfile is committed; the native Cargo lockfile and
Linux/Windows native compilation still require verification.
Do not run the development server on a public interface.
