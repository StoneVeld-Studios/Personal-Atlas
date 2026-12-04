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

## Reading and draft recovery increment

- Database schema 2 is an additive, transactional migration from version 1.
  Existing saved pages and revisions are preserved. A single local recovery
  slot is independent of the committed documents table.
- Checkpoints are debounced and serialized by the editor. The native generation
  guard refuses stale recovery writes. Saving a document and clearing its
  recovery slot occur in one transaction; either both operations succeed or
  neither does. Recovery opens a conflicting original as a new page.
- Two additional allowlisted commands read and replace the recovery slot.
  No generic file, process, network or SQL API is introduced.
- The reading view uses react-markdown with static text replacements for links
  and images, and ignores HTML. Source text is never interpreted as executable
  content.
- Acceptance: open the original saved test page after migration, preview its
  heading/list formatting, then create an unsaved draft, wait for recovery
  confirmation, close/relaunch and revisit Page. Confirm the draft, save and
  restart again to confirm it was cleared without duplicating the page.
- A process exit before the recovery status confirms success may lose the
  most recent unsaved keystrokes. No full database backup or revision history
  is implemented yet.

### Linux acceptance — 3 December 2026

- Leon verified the revised red-accented, expanded editor and toolbar. After a
  saved-page selection stalled on Linux, commit fd1a54f replaced the native
  select with an in-webview page picker and bounded read-only waits. Leon
  subsequently reopened the existing page and verified its Markdown preview.
- Leon reported the manual draft recovery test successful. His follow-up
  screenshot showed the added test sentence present in the original document
  after reopening, with the saved-local status. This is user-reported
  recovery acceptance, not a forced-process-termination test.
- GitHub Actions run 47124205704 passed both Linux and Windows native
  compilation, document persistence/recovery tests, frontend tests and
  trusted-worker tests.
  https://github.com/StoneVeld-Studios/Personal-Atlas/actions/runs/47124205704
- Remaining release gates: Windows GUI acceptance, forced-exit recovery and
  manual conflict checks, verified database backup/restore and historical undo,
  Cargo lockfile review before packaging, and the trusted worker integration.
  Mission 002 remains a development preview.

## Local document protection increment

- Schema 3 is additive: it snapshots the current saved revision of every
  existing document and preserves the recovery slot. It cannot reconstruct
  versions that were never stored. Each future explicit save records the
  immutable revision in the same transaction as the document and draft clear.
- Page → Tools → Revision history lists saved revision metadata. Loading an
  earlier revision stages it as a recoverable draft against the current saved
  revision. Only Save page commits the restoration as a new revision; both
  older and newer history remain intact.
- Create backup uses SQLite VACUUM INTO with a fixed, unique destination under
  the app data directory's backups folder. It includes all saved documents,
  revisions and the persisted recovery slot, checks integrity/schema and
  flushes the output before reporting success. Backups are not encrypted or
  transferred off-device. Copy a confirmed backup to another trusted device
  to protect against loss of this drive. Full in-place database restore is not
  exposed; tests restore to a separate database without overwriting the live
  store. Never replace an active database or its journal files.
- Export Markdown writes the exact saved UTF-8 body to a fresh file under the
  app data directory's exports folder; filenames are derived from numeric IDs
  and revisions, not document titles. No existing file is overwritten.
- Import Markdown accepts a single explicitly selected UTF-8 .md/.markdown
  file up to 4 MiB. It creates a new recoverable draft, never modifies the source
  file or silently overwrites an existing page.
- Four allowlisted native commands provide history list/read, verified backup,
  and export. No arbitrary file path, shell or network access is introduced.
  Tool actions are disabled for dirty drafts until save/discard.

Acceptance: reopen the migrated test page, create a backup, save a changed
version, open history and stage the previous version, then save/reopen it.
Check that both revisions remain. Export the saved Markdown, import it as a
new draft, compare text and save only if desired. Test on Linux and Windows.
A separate backup restore test must preserve history and draft. No production
release or destructive full-database restore is approved.

## Atlas 10+ usability standard (internal product standard)

Approved 3 December 2026. Atlas is intended to be approachable from roughly
age ten onward without infantilising adults. This is an internal engineering
and design standard, not a certification, legal-compliance determination or
claim that all children can use every feature independently.

### Presentation levels and safety

1. Essential (default): Horizon and Page; plain-language labels, writing,
   reading and document protection. Drawing, notebooks and personal
   organisation are roadmap features.
2. Explorer: Essential plus Connections. Reveal more functionality as it
   becomes available, without exposing unfinished actions as functional.
3. Advanced: all workspace sections, technical terminology and the eventual
   Workshop/Command Centre. Native permissions and worker contracts remain
   independently enforced. A presentation preference is never a security
   boundary, parental control or authorization to run a script.

Gateway lets the user change levels and text size (100, 125, 150, 200 percent)
without changing documents, storage formats or native capabilities. Only these
non-sensitive preferences are stored locally in the webview. No date of
birth, age estimation, tracking, account registration or telemetry is introduced.
Switching workspace levels must not discard drafts. The original colour theme
is retained. Easy formatting inserts Markdown source; Preview renders it.
Undoing unsaved edits requires explicit confirmation.

### Acceptance protocol for every user-facing feature

- Use plain-language labels, visible focus indicators, predictable navigation,
  readable contrast, labelled inputs and meaningful status messages. Do not
  rely exclusively on colour. Give frequently used controls generous targets.
- Test keyboard-only navigation, screen-reader names/status, reduced motion,
  100/200 percent text, normal and minimum window sizes, and Linux/Windows.
  No hidden or clipped essential controls. WCAG 2.2 AA is the accessibility
  target; a formal audit and native-device verification remain pending.
- Test a fictional/example workspace with age-appropriate instructions. With
  appropriate guardian permission and child assent, invite representative
  users to complete tasks without coaching: create a page, write, format,
  save, reopen, find an earlier version, recover from a mistake, and explain
  where their work is stored. Observe confusion and revise the interface.
  Do not collect children's actual diaries, identity, location or sensitive
  content. Benchmark additional creative tasks when those features exist.
- Prioritize creative agency, privacy, clear undo and safe recovery. No ads,
  engagement streaks, manipulative prompts, unnecessary permissions or public
  sharing. If online features are proposed, conduct a separate child-safety
  and privacy review, including applicable legal obligations, before release.
- Record user-tested acceptance separately from automated tests. The 10+
  standard does not authorize child-facing automation, unrestricted commands,
  network access or third-party sharing.

Design references:
- UK ICO Age-Appropriate Design Code (design reference, not a determination of
  applicable South African law): https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/childrens-information/childrens-code-guidance-and-resources/age-appropriate-design-a-code-of-practice-for-online-services/
- W3C WCAG 2.2: https://www.w3.org/TR/WCAG22/
- W3C cognitive accessibility guidance: https://www.w3.org/WAI/WCAG2/supplemental/
- UNICEF RITEC Design Toolbox: https://www.unicef.org/childrightsandbusiness/workstreams/responsible-technology/online-gaming/ritec-design-toolbox

### 3 December 2026 — Linux live acceptance

- Leon launched the new Gateway and Essential workspace on Linux. Screenshots
  confirm the three level choices, text-size controls, simplified navigation,
  formatting toolbar and expandable protection tools. Switching levels and
  enlarged-text interaction still need separate live checks.
- The saved original page survived schema 3 migration, was edited and saved as
  revision 3, and the previous revision was opened as a recoverable draft.
  Leon explicitly saved the earlier version as revision 4. The subsequent
  history list showed revisions 4 (current), 3 and 2, confirming that restoring
  an older version does not delete the intervening revision.
- GitHub Actions run 47136636817 passed on Linux and Windows, including native
  compilation and the storage/recovery/protection tests.
  https://github.com/StoneVeld-Studios/Personal-Atlas/actions/runs/47136636817
- Live backup creation/export/import and Windows GUI acceptance remain
  separately unconfirmed; successful native automated tests are not a
  substitute for live usability checks.

## Personal notebooks — organisation increment

Schema 4 adds notebooks and a separate one-notebook-per-page membership
table in an additive transaction. All prior pages, revisions and the draft
slot remain unchanged, and existing pages initially have no membership.
Foreign-key enforcement is explicitly enabled on database connections.
Moving a page compares the expected current membership within an immediate
transaction; it never edits a saved body, revision, timestamp or draft.
Removing membership returns a page to Loose pages without deleting it.
Three bounded native commands list/create notebooks and move a page. No
notebook or page deletion, nesting, sharing, or arbitrary file access is
introduced. Names are trimmed, bounded to 80 characters, checked for control
characters, and unique using SQLite's ASCII case-insensitive comparison.

Page → Notebooks opens a collapsible organisation panel in all workspace
levels. All pages always remains available. Loose pages shows unfiled
documents; selecting a notebook filters the saved-page picker. Creating a
notebook, saving a new page, and explicitly moving a saved page are separate
actions: a draft never silently acquires membership. Existing pages may be
moved back to Loose pages. Backups now validate the schema and foreign-key
integrity, and include notebook relationships.

Acceptance gates: migrate schema 3 with an existing document, history and
draft; create two notebooks; save and move a page; filter and reopen it;
move between notebooks or return to Loose pages; restart and verify
membership, content and revision history; create and verify a backup.
Test native commands and UI on Linux and Windows. No destructive restore,
notebook deletion, drawing or connections features are included yet.

## Offline emoji and symbols

The built-in Symbols picker is available in Write mode at every workspace
level. Its bounded local Unicode catalogue can be searched by name or glyph
and filtered by category. Insertion preserves selected text and restores the
caret, avoiding splits inside UTF-16 surrogate pairs. No network service,
clipboard permission, host hotkey, native command, or storage migration is
required. Glyph styling depends on installed fonts; native Windows and Linux
GUI acceptance remains pending.

Notebook live acceptance on Linux: creating a notebook, moving two saved
pages into it, and the resulting counts (two total, zero loose, two in the
notebook) were observed. Restart persistence and backup verification remain
separate acceptance checks. An already-filed page now displays a clear
status instead of a disabled redundant move action.

## Compact notebook inspector and writing layout

The Page toolbar now opens a floating notebook inspector with collection
cards and a direct list of the selected collection's pages. Counts are
calculated from the current page summaries, including immediate membership
updates. The quick page picker always lists all saved pages independently
of the inspector selection. On opening the inspector, an existing page's
notebook is selected. Creation controls are disclosed only when needed;
move remains explicit and is disabled while a draft is unsaved. No new
storage operations, migrations, rename or deletion controls are introduced.

Write/Preview and formatting tools share one row; the Symbols picker is
also floating. Panels have bounded scrolling, keyboard dismissal and a
stacked layout at narrow widths or larger text sizes. This uses ordinary
buttons with accessible disclosure state instead of custom menu semantics.
Live layout and assistive-technology verification remain pending. The
prior live symbol insertion and save were observed in the Linux desktop.

## Startup diagnostics

The static HTML shell is visible before the JavaScript module graph loads.
A small independent bootstrap imports React dynamically and hides the shell
only after the first successful committed render. Module and uncaught render
failures show short diagnostic codes, and a slow import reports a timeout.
The fallback does not change or reset stored data and does not log document
content. Gateway and Page editor module imports and server-rendering are
covered by automated tests for all workspace levels. This does not replace
native webview acceptance. A Linux-only, per-launch WebKit compatibility
workaround is documented in the README while the blank-window cause is
investigated. The notebook inspector is retained unchanged.

## Floating Page tools

Tools now shares the notebook inspector's floating two-column layout.
Categories are versions, backup and files. The version list loads for a
clean saved page, current revision is marked, and older versions remain
explicit drafts until saved. Backup, import and export use unchanged
native commands and guards; dirty drafts cannot be replaced through tools.
Outside-click and Escape close the inspector without touching data. Narrow
windows and larger text use the same stacked layout as Notebooks.
A render test covers category content and disabled actions for unsaved
changes and new pages. Desktop interaction acceptance is pending.

Live Linux observation after the startup diagnostic/compatibility launch:
Gateway and the Essential Page view loaded, and the notebook inspector
showed both saved pages and correct notebook counts. The exact cause of
the previous blank window is not isolated.

## Horizon — first view of the personal universe

Horizon is a read-only local overview in all workspace levels. It reads
existing notebook and saved-page summaries when entered, derives counts
from those summaries, and presents notebook worlds and the six most
recently saved pages. The visual system uses restrained red/gold/green
orbital motifs; no network assets, motion, 3D engine, new dependency,
new database command or migration is introduced. Empty and error states
are not populated with dummy data.

Selecting a notebook opens the existing Page inspector with its filter.
Selecting a recent page passes a one-shot navigation intent to Page;
initialization and draft recovery finish before the intent is processed.
If there are unsaved edits, navigation preserves the draft and asks the
user to save or undo first. Bookkeeping and document writes remain in
Page. Horizon never reads document bodies directly or stores them.
Tests cover the metadata projection, empty states, draft protection
policy and server rendering. Native GUI acceptance remains pending.
The floating Tools layout was observed in the Linux desktop preview.


## Atlas Discovery — milestone after Horizon

Product direction: a calm local-first writing and knowledge workspace, with
progressive disclosure, accessible controls, and optional personal identity.
The same document foundation should serve writers, songwriters, practical
work and education; avoid separate vertical products or mandatory setup.
Search, capture and recovery precede elaborate customisation and visual maps.

This milestone adds a read-only, parameterised saved-document search command
(limit 100; ASCII case folding), a floating global search inspector with
notebook scope, favourites and a draft-safe quick capture intent. No database
schema migration is required. Nickname and favourites are additive local UI
preferences, separate from database backup. Internal page links use stable
database IDs, resolve against known saved pages, and render as local action
buttons rather than active navigation URLs. Simple relative Markdown filenames
resolve only on unique exact title matches; external and unsafe links remain
inert. Single-page export retains the Markdown exactly, including local IDs.
No arbitrary local file access, remote image loading or external navigation.
Backlinks, linked notebook export, cross-device sync and visual graph remain
future milestones.

Review gates: (1) find a saved page by title or body, filter it and favourite
it; (2) create a new page using quick capture and confirm draft protection;
(3) create links across notebooks, rename the target, and follow a link in
Preview; confirm the personalised Universe heading and prior pages survive.


## WSL development launch compatibility

Discovery CI run 47176074067 passed the Linux and Windows matrix. The
blank native window recurred during a normal WSL launch, before the static
startup HTML was visible. The previously successful per-launch WebKit flags
are now defaulted only for WSL development runs by the npm Tauri launcher.
Native Linux, Windows, packaging and other CLI operations are unchanged.
Explicit settings and ATLAS_WSL_COMPAT=0 override the default. No system
configuration or stored documents are modified. Native retest required;
the exact renderer failure mechanism remains unconfirmed.

## Writing appearance and directed Connections

Text tone and preserved line breaks are additive local presentation preferences;
existing settings default safely. They never rewrite Markdown. Word counts and
link facts use the same CommonMark parsing dependency as Preview. Valid saved local
ID links and unique simple Markdown filenames form directed routes; duplicate
links to a page count once, and unresolved local links do not form edges. Code,
images and raw HTML are not link edges. Connections read saved pages in bounded
batches, store metadata rather than document bodies, and show errors rather than
partial results. The Page footer counts outgoing draft links independently from
saved backlinks. This is a local, centred route navigator rather than a global
force-directed graph. No backend command, database migration or network service
was added. Large collections may warrant a persisted incremental link index later.

### Selected-text font size

Formatting uses paired inline Markdown-compatible span tags with exact allowlisted numeric point sizes. A Remark transform converts only those pairs to inert span nodes with a computed rem size (12 pt = 1 rem); arbitrary HTML remains disabled. Source selection edits are validated by comparing parsed Markdown structure without sizing wrappers, rejecting edits that split syntax, code or block boundaries. Re-selecting a complete sized phrase replaces or removes its wrapper. The existing save, revision, backup and draft flows persist the formatting as ordinary document text; no database changes are needed. Word counting joins inline text runs within blocks so partial-word formatting does not inflate counts. Write mode shows source, Preview displays rendered sizes.

## Mission 003 — Settings and writing refinements

Preferences retain their existing storage key; additive defaults and runtime validation preserve old choices. Reset restores workspace choices without deleting documents, identity, favourites or last-page metadata. Resume is a normal PageIntent after Gateway, so the existing recovery and dirty-draft guard applies. Focus changes visual layout only. Theme safety uses defined CSS palettes and selected-colour formatting uses allowlisted static hex values converted to theme-aware CSS variables by the existing Remark transform; arbitrary HTML remains disabled. Draft body history is bounded (80 entries and a 4M character target, allowing a single larger snapshot) and clears at document load/save. Find/Replace operates on literal case-sensitive source text with explicit confirmation for Replace all; it remains unsaved until Save. Discovery adds keyboard navigation and bounded, cancelable snippet reads of saved content; no native changes. Default spellcheck uses the available WebView/system dictionary; language selection depends on native platform support. The visual editor, template system, PDF/print, multi-page tabs and larger Star Map are separate future milestones.

### Gateway navigation and search

A typed settings catalogue maps categories and individual settings to literal, case/diacritic-insensitive search, including labels, synonyms and allowed choice values. Controls remain wired to the same validated preferences and storage key. Only the selected category or matching setting groups render; the footer occupies a separate grid row. Narrow viewports and higher scaling use a horizontal category rail; the options pane scrolls independently. Appearance previews reuse theme CSS variables. Reset has an explicit confirmation in About Atlas and retains identity, favourites, last-page metadata and documents. Build and automated tests passed; native desktop layout acceptance remains pending.

## Mission 004 — Writing and document workflow

The GFM parser is shared by document facts, source formatting validation and visual block indexing; the preview uses matching remark-gfm options with single tildes disabled. Table cell metrics and links use the AST. A rehype transformation maps generated task checkboxes to original list-item source offsets; updates verify the offset against a freshly parsed task before changing one marker character. Raw HTML and remote navigation remain disabled. The paired span allowlist additionally supports underline, highlight and four paragraph alignments. Alignment is scoped to one parsed paragraph and passes the canonical AST check. Table insertion occurs after the enclosing block rather than splitting a link or fence.

Visual mode edits one exact source range while rendering the complete document for correct reference resolution. External draft changes clear stale positions; other source is not serialized or rewritten. The first version is a live block editor, not unrestricted rich-text conversion. It uses the single draft, metrics, revision history and save pipeline. Session tabs retain saved page IDs, never multiple mutable drafts. Print markup renders only the active Page with disabled tasks and inert links; print CSS strips chrome and dark themes. PDF output depends on the OS print service. Build and 61 tests passed; native desktop acceptance pending.

### Mission 004 — editor refinement

The compact Page layout consolidates title, session tabs, Focus and status; the editor fills the remaining height. Find/Replace reveals the active literal match inside the source textarea and reports its position. Format is a shared categorized menu for Write and Visual selected-block editing, with a preserved selection and highlighted excerpt. Outline lists real Markdown headings with depth and jumps in Write, Visual and Preview. Visual's Paragraph dropdown lists blocks without occupying a permanent toolbar row. Existing save, recovery and single-draft safeguards remain. No new dependencies, schema changes or native permissions. Production build and 64 frontend tests passed; Chromium UI smoke tests using mocked local commands confirmed match scrolling/wrap, selection formatting, Visual formatting and heading navigation. Native desktop WebView acceptance remains pending.

### Mission 004 — formatting and word wrap correction

Linux live review confirmed draft recovery across application restart, Focus mode, heading navigation and the native print dialog opening. Selected size and colour now use a captured source range rather than relying on native picker focus. Selections covering a list format each selected item inside its Markdown structure, with atomic AST validation. Format feedback is above the controls. Word wrap is a persistent display preference under Format → Appearance; it affects Write and Visual block inputs, never the document bytes or printed layout. Production build and 67 frontend tests pass; temporary Chromium smoke tests with mocked native commands confirmed size and colour, simulated selection loss, list rendering and wrap. Native WebKit dropdown re-test and actual PDF output acceptance remain pending. No new dependencies, native permissions or document schema changes.

### Mission 004 — alignment refinement

Alignment now applies to one complete top-level paragraph or heading, preserving heading syntax and inline decoration. In Visual mode, a selection within a single rendered paragraph or heading opens Format directly at Paragraph and enables alignment without requiring an editable block; character formatting continues to require the source block editor. Repeated alignment changes retain the exact block target. Source structure is validated and surrounding text is untouched. Build and 68 automated tests pass; a Chromium smoke test with mocked native operations verified direct Visual heading alignment, repeated changes, Preview rendering, Write and Visual block alignment. Native Linux acceptance remains pending. No database, recovery, dependency or permission changes.

### Mission 004 — inline style toggles and draft visibility

Bold, Italic and Strike now toggle semantic Markdown marks using parsed source ranges. List bullets, task markers, numbering, heading markers and existing inline decoration remain intact. Repeated combined selections toggle only the requested style; unsafe or partially formatted ranges are rejected with clear feedback. Existing malformed documents are not rewritten. Unsaved status uses red wording and a small slow-pulsing indicator, disabled under reduced motion. Gateway's former nickname field is now Workspace name, shown on Horizon; its existing preference value and storage key remain unchanged. Build and 74 automated tests pass. Chromium UI checks with mocked native commands confirmed repeated text and list toggles, Visual editing, draft warning and reduction of motion, and workspace name display. Native desktop acceptance remains pending. No dependency, schema or recovery changes.
