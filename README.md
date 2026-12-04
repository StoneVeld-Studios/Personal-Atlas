# Personal-Atlas

A local-first programmable workspace powered by a modular script engine.
Personal Atlas is a working title.

## Mission 002 — foundation

Target desktop systems: Linux and Windows. Development: Arch Linux/WSL.
Architecture: Tauri 2, React/TypeScript, Rust, Python 3.12+, SQLite,
Markdown (first document format). The Linux native shell has been launched successfully. The editor has passed Linux create/save/restart persistence acceptance and
remains a development preview pending Windows GUI acceptance.

- `src/`: React navigation shell and local Markdown source editor.
- `src-tauri/`: native shell with bounded local document/recovery commands; no general shell, file, SQL or network API exposed.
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
executing HTML, or navigating to arbitrary files or websites. Internal page links
are supported. Delete remains pending.

Atlas stores its database as `atlas.sqlite3` in Tauri's OS-specific application
data directory for `za.co.stoneveldstudios.personal-atlas`. Linux and Windows
have separate local databases. No cloud synchronization or encryption at rest
is provided. Keep sensitive or irreplaceable documents out of this development
preview until backup and recovery have been verified. The current native input
safety limit is 4 MiB of UTF-8 Markdown per page and 200 title characters.

Native Rust tests: `cargo test --manifest-path src-tauri/Cargo.toml`.

Markdown preview tests: `npm test`.

## Atlas Discovery

- Open **Find** in the header or press **Ctrl+P** (Cmd+P on macOS). Search
  saved titles and body text, with optional notebook scope. Results are
  limited to the first 100, with title matches first. SQLite literal search
  currently folds ASCII case; non-ASCII case matching is exact.
- **Quick capture** begins a new page and focuses Title. Pending drafts
  are never replaced. Mark a saved page with the star to favourite it;
  favourites are visible in Horizon and Find.
- Set an optional nickname in Gateway to personalise the Horizon universe.
  Nickname and favourite IDs are local UI preferences, not part of the
  database backup; existing preferences remain compatible.
- In Write, select text (optional) and choose **Link page** to insert
  Markdown such as `[Engine notes](atlas:page/7)`. Preview opens the
  resolved saved page, provided the current draft is clean. Generated links
  remain valid after renaming or moving their target within the same database.
  A standard relative link such as `[Engine notes](Engine%20notes.md)` resolves
  only to a uniquely matching saved page title. No arbitrary filesystem,
  external website or network navigation is enabled.
- Single-page Markdown export preserves the original link text. Atlas ID links
  are local to this database and are not portable to another Markdown reader
  or unrelated database; a linked notebook export and backlinks remain future work.

## Genesis I — Living Universe

From Horizon choose **Enter Universe**. Every saved notebook is a planet;
Markdown pages orbit as moons, and loose pages are comets. Select a destination
to travel there, then select a moon and choose **Open in Page**. The compact
Universe search locates saved titles and notebook names across all sectors and
orbits (the global Find still searches saved body text). Equal titles show
their notebook for disambiguation. New page and notebook management reuse
the existing draft-safe editor. Return to Horizon to switch to the overview.

Explore moves the camera only; no file is moved or edited by navigating.
Pause motion or the existing reduced-motion preference stops orbital travel
and animation; system reduced-motion is also respected. Empty notebooks
remain visible; sector and orbit pagination keep dense workspaces navigable.
All visuals are procedural and offline; decorative stars are not stored files.

Genesis I is a read-only visual projection of the existing Markdown library.
Image nebulae, code belts, jump-link wormholes, task markers and trusted-worker
probes are planned, not simulated as working file types or execution. No storage
migration, new native permissions or external dependencies are introduced.

### Genesis I — Workspace polish

Open saved pages are now vertical session tabs in the workspace sidebar.
Closing a tab does not delete its saved page; dirty drafts still prevent
switching or closing the current document. Focus hides the sidebar and
secondary controls; Show tools reveals document and formatting controls
without exiting Focus. Save remains available in the compact Focus view.
Loose pages drift as individual comets with seeded dust and mist, without
an artificial planet, centre nucleus or orbital ring. The loose-page label,
search and navigator still allow inspection of the full collection.

### Genesis I — Wandering comets and page actions

Every return to Universe advances the visual phase of loose comets, even
when continuous motion is paused. Refreshing does not advance that phase;
nothing in the database is changed. Select a moon or comet in the map or
Navigator to open it, rename it, or move/assign it. Rename opens the existing
title field; save explicitly. Move/assign opens the existing notebook
destination chooser; confirm the move there. Dirty draft protection applies
before either action. Page IDs remain stable.

Desktop shortcuts are a planned cross-platform installation feature, not
implemented here. Linux and Windows remain target platforms.

### Atlas visual language

App controls now share a local, scalable SVG icon family. Familiar text labels
remain, including the page and formatting actions; icon-only close/favourite
and camera controls keep their accessible names. Actual inserted symbols and
document link text are never decorated or changed. Planet, moon and comet
glyphs identify the same things in the Navigator, legend and page lists.

### Genesis II — Jump routes (Wormholes)

Select a saved moon or comet and choose **Inspect Jump routes** to discover
outgoing links from its saved Markdown. The inspector lists real destinations
throughout the Universe, including other regions and loose pages; select one
to travel there without opening or editing its document. Cyan dashed routes
and rings identify rendered targets, and unresolved local links are counted.
Only the selected saved body is read. No database changes, new permissions
or background indexing are required.
