# Personal-Atlas

A local-first programmable workspace powered by a modular script engine.
Personal Atlas is a working title.

## Mission 002 — foundation

Target desktop systems: Linux and Windows. Development: Arch Linux/WSL.
Architecture: Tauri 2, React/TypeScript, Rust, Python 3.12+, SQLite,
Markdown (first document format). The Linux native shell has been launched successfully. The editor has passed Linux create/save/restart persistence acceptance and
remains a development preview pending Windows GUI acceptance.

- `src/`: React navigation shell and local Markdown source editor.
- `src-tauri/`: native shell with bounded document/recovery/protection/organisation/search commands; no general shell, file, SQL or network API exposed.
- `atlas_core/`: independent trusted-worker contract and initial read-only
  workspace health check. Not yet linked to the webview.
- `scripts/`: trusted script manifests and the development launcher; no executable user-supplied commands.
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
executing HTML, or navigating to arbitrary files or websites. Page → Tools provides revision history, verified SQLite backup, UTF-8 Markdown import and export. Internal page links are supported; deletion remains pending.

Atlas stores its database as `atlas.sqlite3` in Tauri's OS-specific application
data directory for `za.co.stoneveldstudios.personal-atlas`. Linux and Windows
have separate local databases. No cloud synchronization or encryption at rest
is provided. Keep sensitive or irreplaceable documents out of this development
preview until backup and recovery have been verified. The current native input
safety limit is 4 MiB of UTF-8 Markdown per page and 200 title characters.

Native Rust tests: `cargo test --manifest-path src-tauri/Cargo.toml`.

Markdown preview tests: `npm test`.

## Document protection

The schema 3 history migration retains the current version of each existing page; every subsequent
save records another revision. For an earlier revision, open **Page → Tools →
Revision history**, select it, inspect the restored draft and choose **Save
page** to make it the newest version. Discard returns to the current saved
page. Never assume earlier versions from before the migration are available.

**Create backup** creates a verified SQLite snapshot under the app data
directory's `backups/` folder. **Export Markdown** writes a saved version to
`exports/`; the status shows the full destination path. **Import Markdown**
reads a selected UTF-8 Markdown file into a new draft. Save it explicitly.
No source file or prior export is overwritten.

Backups are local and unencrypted. Keep a copy on separate trusted storage.
The in-place database restore workflow is not implemented: retain the original
database and use a separate recovery copy instead. No installer is published.

## Atlas 10+ workspace

Gateway offers **Essential**, **Explorer** and **Advanced** workspace levels.
Essential starts with Horizon and Page; Explorer adds Connections; Advanced
shows all five sections. Choose any level and a text size from 100–200%.
These are local presentation preferences, not age gates or security settings.
All levels share the same saved pages. Essential and Explorer offer simple
writing-format buttons and approachable tool labels. All levels ask before
discarding unsaved changes. No age or personal profile is collected.

The internal Atlas 10+ usability standard is documented in
`docs/architecture.md`. Live usability and accessibility acceptance remain
pending; the current app is a development preview.

## Personal notebooks

Use **Page → Notebooks** to open the floating notebook inspector. Select
All pages, Loose pages or a notebook to see its page list. Use **New** to
create a notebook. Save a page first, select the destination, and choose
**Move current page here**. Loose pages allows unfiling without deleting
the page. The quick saved-page picker always offers all saved pages. Schema 4 preserves
all content, history and drafts, and stores notebook membership separately.
Creating a page does not automatically assign it to a notebook. Notebook
membership persists locally and is included in database backups.

## Emoji and symbols

In Page → Write, select **Symbols**, search or choose a category, and select
a character to insert at the writing cursor. The picker is offline and
works independently of operating-system emoji shortcuts. Save and Preview
work as usual. Emoji appearance depends on installed system fonts.

## Linux startup troubleshooting

The normal `npm run tauri dev` command now automatically applies WebKit compatibility settings on WSL only. To try the original manual per-process workaround on Linux, close Atlas and stop its dev process first:

```bash
WEBKIT_DISABLE_DMABUF_RENDERER=1 WEBKIT_DISABLE_COMPOSITING_MODE=1 npm run tauri dev
```

To temporarily disable the automatic WSL defaults, run `ATLAS_WSL_COMPAT=0 npm run tauri dev`. Explicit environment values are respected. These variables affect only this launch; they do not modify shell settings,
application data or Windows. They can reduce rendering performance. Report
whether the Gateway, a startup diagnostic, or a blank window appears, and
retain the terminal output. The exact cause of the reported blank window
has not yet been confirmed.

## Page tools

Open **Tools** to inspect past versions, create a local backup, or import and
export Markdown. Tools floats over the writing area like Notebooks; selecting
an older version opens it as a draft. Save or undo pending edits before
using draft-sensitive tools. Close the panel or press Escape to keep writing.

## Horizon

Enter the workspace to see your notebooks, saved-page counts and the six
most recently saved pages. Select a notebook to inspect its contents, or
select a recent page to open it in Page. Unsaved drafts remain protected.
Horizon works entirely with existing local storage and uses no network
services. The orbital visual theme is the first step toward a personal
universe, not a 3D or graph editor.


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

### Mission 002 — writing appearance and Connections

The compact Format inspector provides formatting, symbols, workspace text scaling,
readable page text colours and optional preserved lyric line breaks in Preview.
Jump links retain the existing stable Markdown page ID format. The editor displays
word count, outgoing links and saved backlinks; Explorer and Advanced include a
directional Connections map with notebook and page filters. Existing pages and
storage schema remain unchanged. Native visual acceptance is pending.

#### Selected-text font sizing

Format now applies document font sizes (8–72 pt) to highlighted words; restoring Default size removes an explicit size. Preview renders the saved formatting. Workspace percentage scaling remains under Gateway / Settings; page colour and lyric line handling are presentation preferences. Write mode remains Markdown source. Native acceptance is pending.

## Mission 003 — Personalization & Writing Freedom

Gateway settings are grouped by personalization, appearance, writing, accessibility, shortcuts, recovery, privacy and about. Atlas remains the default theme; Midnight, Parchment and High contrast are optional. Font, line spacing, page width, spellcheck, editor view and startup navigation are local preferences. Focus mode hides the workspace navigation but preserves save and edit tools. Selected-text colours and sizes render in Preview using allowlisted inline formatting. Ctrl+S saves, Ctrl+F opens literal source Find/Replace, and body undo/redo cover draft edits. Discovery supports keyboard selection and optional saved-body excerpts for the first 12 matches. Resume respects recovered drafts. No new dependency, database migration or native permission. Desktop visual acceptance pending.

### Gateway refinement

Gateway is now a searchable, categorized settings hub with a responsive category rail, independently scrolling options panel and permanent Enter workspace action. The Appearance preview uses the actual active palette. Workspace text size is available once under Accessibility; reset is separately confirmed under About Atlas. Existing preferences and pages remain unchanged.

## Mission 004 — Writing and document workflow

- Write remains the full Markdown source editor; Visual provides a live document with block-level editing (choose or double-click a block), and Preview provides rendered layout plus interactive checklists. Visual is not yet a full word-processor-style editor; rich Markdown remains visible in the selected block's editing field.
- Format includes underline, highlight, strikethrough, paragraph alignment, numbered lists, quotes, checklists and a Markdown table template. Tables, tasks and strikethrough use GitHub-flavoured Markdown. Checkboxes edit the draft; Save page commits the change.
- Saved page tabs are session-local and use the existing single-draft guard. Save or discard before switching. Closing a clean active tab opens another saved tab or a blank page.
- Print / PDF uses the operating system's print dialog and a dedicated print stylesheet; choose Print to File / PDF where available. Native print and desktop layout still need live acceptance.
- Install pinned dependencies with `npm ci`. No database migration, new native permissions or account required. Production build and 61 frontend tests pass.

### Mission 004 — editor refinement

The compact Page layout consolidates title, session tabs, Focus and status; the editor fills the remaining height. Find/Replace reveals the active literal match inside the source textarea and reports its position. Format is a shared categorized menu for Write and Visual selected-block editing, with a preserved selection and highlighted excerpt. Outline lists real Markdown headings with depth and jumps in Write, Visual and Preview. Visual's Paragraph dropdown lists blocks without occupying a permanent toolbar row. Existing save, recovery and single-draft safeguards remain. No new dependencies, schema changes or native permissions. Production build and 64 frontend tests passed; Chromium UI smoke tests using mocked local commands confirmed match scrolling/wrap, selection formatting, Visual formatting and heading navigation. Native desktop WebView acceptance remains pending.

### Mission 004 — formatting and word wrap correction

Linux live review confirmed draft recovery across application restart, Focus mode, heading navigation and the native print dialog opening. Selected size and colour now use a captured source range rather than relying on native picker focus. Selections covering a list format each selected item inside its Markdown structure, with atomic AST validation. Format feedback is above the controls. Word wrap is a persistent display preference under Format → Appearance; it affects Write and Visual block inputs, never the document bytes or printed layout. Production build and 67 frontend tests pass; temporary Chromium smoke tests with mocked native commands confirmed size and colour, simulated selection loss, list rendering and wrap. Native WebKit dropdown re-test and actual PDF output acceptance remain pending. No new dependencies, native permissions or document schema changes.

### Mission 004 — alignment refinement

Alignment now applies to one complete top-level paragraph or heading, preserving heading syntax and inline decoration. In Visual mode, a selection within a single rendered paragraph or heading opens Format directly at Paragraph and enables alignment without requiring an editable block; character formatting continues to require the source block editor. Repeated alignment changes retain the exact block target. Source structure is validated and surrounding text is untouched. Build and 68 automated tests pass; a Chromium smoke test with mocked native operations verified direct Visual heading alignment, repeated changes, Preview rendering, Write and Visual block alignment. Native Linux acceptance remains pending. No database, recovery, dependency or permission changes.

### Mission 004 — inline style toggles and draft visibility

Bold, Italic and Strike now toggle semantic Markdown marks using parsed source ranges. List bullets, task markers, numbering, heading markers and existing inline decoration remain intact. Repeated combined selections toggle only the requested style; unsafe or partially formatted ranges are rejected with clear feedback. Existing malformed documents are not rewritten. Unsaved status uses red wording and a small slow-pulsing indicator, disabled under reduced motion. Gateway's former nickname field is now Workspace name, shown on Horizon; its existing preference value and storage key remain unchanged. Build and 74 automated tests pass. Chromium UI checks with mocked native commands confirmed repeated text and list toggles, Visual editing, draft warning and reduction of motion, and workspace name display. Native desktop acceptance remains pending. No dependency, schema or recovery changes.
