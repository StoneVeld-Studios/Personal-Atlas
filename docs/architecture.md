# Mission 002 — Linux and Windows foundation

## Approved direction

Gateway → Atlas workspace (Horizon, Page, Connections, Workshop) → Script
Command Centre (Jobs, Missions, Ledger). Local-first; Markdown is the first
document format. Tauri, React/TypeScript and Rust form the native boundary;
Python 3.12+ performs trusted, bounded worker operations; SQLite persistence
is implemented in the document preview. Linux and Windows share application logic; only OS adapters
vary. No macOS build target in this mission. The name remains provisional.

## INKVELD product slogan — approved 8 December 2026

🌄Simplicity for everyone🧑‍💻🖼️📷🏫⚙️🧑‍🏭🧑‍💼👷🎧🎚️🎺🎹✍️🏬🗃️🗄️

Official slogan: **Simplicity for everyone**.

The emoji sequence above is the original illustrative example, not part of
the official slogan or a fixed logo. The owner clarified that any symbols
used alongside the INKVELD wordmark or slogan should correspond to real,
available user capabilities, not unimplemented features. Keep the core
wordmark and slogan stable; evolve the optional capability symbols as
features pass their acceptance gates. Use accessible text labels alongside
symbols and avoid presenting roadmap tools as already available.

Supporting design principle (proposal): depth for those who need it.
Common actions remain approachable regardless of skill level; specialized
tools are progressively disclosed without requiring different editor engines,
personal profiles or additional permissions.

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

## Genesis I — Living Universe (4 December 2026)

- Horizon retains the overview and exposes an optional Universe navigator.
  A pure ID-ordered metadata projection maps notebooks to planets, saved
  Markdown pages to moons and unassigned pages to comet fields. Decorative
  stars and background dust have no data identity. No content is invented.
- The SVG scene uses procedural shading, elliptical orbit motion and camera
  transitions; orbit motion pauses when hovered or keyboard-focused.
  Reduced-motion preferences and an explicit pause stop nonessential motion.
  Free exploration changes view coordinates only.
- Six destinations per sector, twelve pages per focused orbit and thirty
  search results per result page bound rendered detail. Title/notebook
  search covers the full local metadata snapshot, including hidden sectors.
  Selection is independent of animation and opens via the existing PageIntent
  recovery and dirty-draft guards. The HTML navigator provides a non-spatial
  keyboard route to every object.
- Future Genesis increments: real typed assets (image nebulae, code belts),
  link inspection (wormholes), organisation and task reminders; trusted
  script probes must reflect real allowlisted execution state rather than
  fictional progress. No worker execution or new storage capabilities here.
- Acceptance: use real saved notebooks and loose pages; search for a title
  outside the displayed sector, travel, inspect and open it; create a page,
  return to Universe and confirm its appearance. Pause motion, explore,
  return to overview, and confirm camera actions did not change data.
  Verify opening and creating pages never replace a dirty draft.
  Validate native Linux WebKitGTK and Windows WebView2 separately.

### Genesis I — Workspace polish (4 December 2026)

- Open-page session tabs are rendered into the existing workspace navigation
  rail, with no new persisted UI or database state. All opening and closing
  actions preserve the existing draft, recovery and saved-document guards.
- Focus hides the navigation rail and optional tool chrome, retaining mode
  selection, Save, Exit Focus and an explicit Show tools control.
- The loose destination is a navigable label/field, not a celestial body.
  Every displayed comet is a saved page; deterministic seed-based dust,
  curved trails and slow bounded drift are solely visual. Ordinary planets
  and moon orbits are unchanged.
- Native acceptance: create and save three pages; switch and close session
  tabs, confirm saved pages remain in the picker; verify dirty-draft guard
  and recovery after restart. Move a loose page into a notebook and back;
  check one comet becomes one moon and ID Jump links still resolve.
- Verify backup creation using Tools > Backup and retain a copy separately.
  A production-database restore is not part of this test.

### Genesis I — Wandering comets and page actions

- App-session visit phase shifts individual comet positions by a small,
  deterministic amount on entering Universe. Phase, dust and locations are
  presentation only; refresh does not advance the phase. Reduced motion
  retains a static sky on each visit, with no new animation.
- Selected-page Rename and Move/Assign intents reuse the existing editor's
  recovery, revision and notebook membership safeguards. Rename requires
  explicit Save; Move requires explicit destination confirmation. Neither
  operation creates or deletes documents.
- Test: return from Page to Universe twice with motion paused, then select
  the same comet and verify identity; rename, assign, and move it back,
  checking the same ID and body. Repeat with an unrelated unsaved draft and
  confirm neither intent can overwrite it.
- Desktop shortcut design (deferred): installed Linux and Windows hosts
  may later create OS-native launchers carrying a validated workspace identity
  and stable document ID. Resolve only known local documents, route through
  draft guards and a single running app instance; no shell or script execution.
  Missing or mismatched workspace/page must fail safely. Test both installers
  before exposing the option; raw Markdown export is a separate operation.
- Jump-link visualisation (deferred): transparent wormhole routes from actual
  saved links, shown on selection rather than as a permanent web. Resolve
  against stable IDs, show broken links honestly, and retain plain accessible
  navigation.

### Atlas visual language

- App chrome uses the typed `AtlasIcon` catalogue, drawn on a common 24-unit
  grid with currentColor. SVGs are decorative, non-focusable and local;
  labels, disabled state, keyboard handling, selection and native operations
  are unchanged. The actual Universe scene remains procedural and unchanged.
- Icon-only controls retain explicit accessible names. The symbol picker
  preserves the actual insertable glyphs, and document text/inline Jump
  links remain unmodified. No new dependency or database migration.
- Verify wrapping at normal and enlarged workspace text, Focus mode,
  formatting selection, all Gateway settings categories, notebook popovers,
  Discovery and Universe navigation. Confirm theme inheritance and keyboard
  accessibility.

### Genesis I — Linux acceptance and targeted refinements (4 December 2026)

- Native Arch Linux/WSL acceptance: draft recovery after restart; backup creation,
  SQLite integrity and foreign-key checks, schema and full table-content
  comparison; opening a copied backup in an isolated XDG workspace; stable Jump
  link resolution; loading earlier revisions as protected drafts and saving as
  newer revisions without erasing history.
- Markdown export was opened and edited in an external editor, then imported
  as a new protected draft and saved as an independent page. Unicode and Atlas
  link text survived the round trip. Native Print to File produced a readable
  one-page A4 PDF with visible emoji, headings and no workspace chrome. Minor
  PDF font warnings and narrow margins merit later cross-platform print testing.
- This is evidence for the exercised Linux paths, not a production restore or
  Windows GUI acceptance. The source backup and original workspace were not
  overwritten. History retains every saved title/body snapshot; no retention
  limit or automatic cleanup has been introduced.
- Targeted UI refinement: the Tools selector is narrower on normal desktop
  layouts, with the existing stacked layout at small or enlarged-text sizes.
  Revision rows keep their natural height within a scrollable list instead of
  shrinking into neighbouring rows. The offline symbol picker adds a Universe
  category and ten general-purpose entries; shared celestial glyphs remain
  available in their original categories. No database or storage changes.

### Genesis II — Region design gate

The next storage increment introduces an optional folder/region membership
for each notebook, not a second copy of its pages. The hierarchy stays
Folder (region) → Notebook (planet) → Page (moon); unattached pages remain
comets and existing notebooks remain visible without guessing a new region.
Region filtering must not restrict full-Universe search. Explicit notebook
movement changes region membership, not page IDs, text, revisions or links.
Require a transactional, additive SQLite migration from existing workspaces,
a backup/restore regression test, and both Linux and Windows native tests
before release. No schema or region changes were included in the icon update.


### Genesis II — Regions, first increment

- Schema 5 adds only `regions` and `notebook_regions` plus an index, in the
  existing immediate migration transaction. Old notebooks start unassigned.
  There is no new page, revision, body, draft or notebook copy. Region names
  use the existing 1–80 character notebook naming rule and SQLite NOCASE
  uniqueness. No rename/delete or nested-region operations are exposed yet.
- Page > Notebooks > New region creates an empty region. Select a notebook,
  choose a destination and explicitly press Move notebook. The native
  transaction checks the previously observed membership and validates both
  IDs; Unassigned removes only the region relationship. The UI blocks
  mutations while a page draft is dirty. No page revision is generated.
- Universe defaults to All regions; selecting a region filters the current
  sector and resets the camera, not data. Unassigned & loose includes
  unassigned notebooks and standalone comets. Search remains global and
  travels to a matching destination's region when necessary. The visual
  sky continues to use the established planet/moon/comet geometry; graphical
  regional boundaries are a later design increment.
- Verification: additive schema migration, table preservation and SQLite
  snapshot integrity exercised with synthetic data; native Rust tests cover
  v4 migration, stale/invalid moves and backup reopening, and must run in CI.
  Browser smoke using a mock native bridge confirmed creation, explicit
  movement, filtering and cross-region search. Native Linux and Windows
  acceptance remains pending. Use an isolated copy of a fresh schema-4
  backup for the first native migration test; keep the original untouched.
  Do not downgrade a schema-5 database in place.

### Genesis II — Visual region increment

- The native Arch/WSL isolated schema-4 migration, cross-region travel,
  creation of two regions, assignment of both notebooks, new backup and
  restart were verified on 4 pages and 21 revisions. All five original
  tables matched the original backup exactly; all seven tables matched
  the new backup, with no SQLite integrity or foreign-key errors.
- All regions now groups assigned notebooks by stable region ID before
  sector pagination, leaving unassigned notebooks and comets outside the
  coloured territories. Region outlines follow row and sector boundaries
  so they never enclose an unrelated planet. Selecting a map label or
  navigator region enters that region; empty regions remain reachable
  from the navigator and dropdown. Search stays global and uses the same
  ordering as the scene and camera. The region-free layout is unchanged.
- This is a presentation-only change: no storage migration, new native
  commands, new dependencies, or page writes. Visual native acceptance
  is separate from the previously verified persistence tests.

### Genesis II — Jump routes (Wormholes)

- Select a saved moon or comet and explicitly choose Inspect Jump routes.
  Only the selected saved body is read through the existing bounded
  get_document command; the shared Markdown parser resolves stable links
  and unique relative Markdown filenames against the full Universe snapshot.
  Code, images and non-local links do not create routes. Broken or ambiguous
  local links are counted separately.
- The inspector lists distinct outgoing destinations with their notebook or
  loose-page location, paginated to twelve. A self-link is identified as
  the selected page. A destination uses the existing camera travel function,
  including region, sector and orbit selection; opening it in Page remains
  a separate draft-protected action.
- Natural orbital rings represent notebook membership, not Jump links.
  Amber dotted local arcs connect linked pages in the same notebook; mint
  dashed wormholes connect different notebooks or loose pages. Both use
  directional markers and target rings only for rendered endpoints. The
  camera widens to the sector overview only for visible cross-world targets.
  Routes outside the visible scene remain accessible through the inspector. Closing inspection,
  changing selection or leaving the Universe discards read results.
  Failures are shown with Retry; old in-flight reads cannot replace a new
  selection. No background indexing, database migration, native permission,
  content mutation or new dependency is introduced.
- Local acceptance: production frontend build, 92 frontend tests (including
  four route tests), and 14 Python tests passed. The native machine was
  offline and the local Chromium executable unavailable, so interactive
  browser and native desktop acceptance remain pending.
- Manual review: in an isolated workspace, create links to another moon,
  a page in a different region or sector, a loose comet, and a nonexistent
  ID. Inspect the source, verify the link count and unresolved warning,
  travel to each destination, then open in Page. Confirm same-planet paths
  track orbital positions, pause reduces motion, and selection changes or
  failed reads do not display stale links. Check keyboard navigation and
  large text. No database changes should result from inspection or travel.

## Consolidation Mission 001 — Cause Kernel, isolated worker checkpoint

Starting from the foundation branch, this increment adds a pure Python decision
contract and a single read-only workspace-health mission coordinator. The
existing registry remains the fixed handler allowlist. No frontend, IPC,
document database, installed application, or Contingency behavior is changed.

- `atlas_core/cause_kernel.py`: deterministic, immutable proposal/grant/decision
  types. Policy v1 permits only the fixed workspace-health operation for a
  matching active scope and generation. Malformed, unknown, revoked and stale
  inputs fail closed. The kernel does not authenticate, issue grants, access
  files, call AI or perform actions.
- `atlas_core/health_mission.py`: trusted host supplies the selected workspace
  and a host-private SQLite receipt database **outside the workspace**.
  An opaque request ID is durably reserved before dispatch. The coordinator
  rechecks the selection before and after the pre-existing metadata-only
  inspection and supports cooperative cancellation. It records controlled
  reason codes and success platform, not workspace paths or document content.
  Duplicate IDs are denied, including after reopening the ledger. An
  interrupted or unrecordable completion remains pending and is not replayed.
- Authorization changes during inspection suppress delivery of the result.
  This is not atomic OS-level revocation or a sandbox. The host is responsible
  for private ledger directory permissions and authoritative workspace selection;
  the Python objects themselves are not credentials. The SQLite journal is
  separate from existing Atlas document storage and has no UI.
- Remaining gates: native trusted grant issuance/selection and path identity,
  IPC binding, worker isolation and hard timeouts, atomic revocation/execution
  boundaries, pending-receipt recovery and lifecycle/retention review, native
  Linux and Windows UI acceptance. **Do not expose this coordinator to the
  renderer** before those gates. This increment does not replace existing
  native permissions or establish a general shared security package.

Verification: `python -m unittest discover -s tests -v`. The isolated Python
3.12 Linux run passed 34 tests, including all 14 existing Python tests.
Windows and the complete frontend/native CI matrix remain separate verification
gates. No real user workspace or accounting data was used.

### Consolidation Mission 001B — trusted mission host and isolated process

This checkpoint keeps the renderer and the existing Tauri application manifest
unchanged. It establishes the **Python host-side contract** needed by a future
reviewed Rust/native workspace picker and IPC adapter; it is not yet that adapter.

- `workspace_authority.py`: host-issued opaque scope and request IDs, fresh
  generations, revocation and directory identity checks. Absolute canonical
  real directories only; linked roots/ancestor components are rejected.
  The request has no path, command, or executable. Selection is trusted-host
  input and is not exposed through Tauri.
- `isolated_worker.py`: fixed metadata-only child launched with the portable
  spawn process context. The parent polls authorization and cancellation,
  enforces a bounded child deadline, terminates/reaps the known child on every
  exit path, and accepts only a bounded, exact JSON result over a one-way
  pipe (no unpickling of child results). The child never writes the ledger.
  On Linux the opened directory descriptor must match its selected identity;
  on Windows Python's path-based scandir is checked before and after opening.
- `mission_host.py`: one live host owns a separate app-private ledger via an OS
  file lock; operations serialize. The native embedding code must choose a
  private directory with OS-appropriate permissions. The host refuses to
  select its data directory, descendants, or ancestors. Final successful
  receipts are linearized against in-memory grant revocation; cancelled,
  timed-out, invalid and failed child operations cannot produce completion
  evidence. Existing standalone worker entry points are retained for tests.
- On exclusive host startup, orphaned pending rows become failed/interrupted.
  No request is automatically replayed and completed receipts are unchanged.
  A real abrupt-owner-exit fixture verifies OS lease release and recovery.
  After an unexpected owner death a previously spawned child might still
  finish its strictly read-only check; it has no ledger access or recipient.
- Limits: process isolation is not OS sandboxing; the deadline covers the
  child, not trusted host selection, SQLite busy handling, process startup or
  termination grace. Filesystem identities are not durable open capabilities;
  Windows path selection/enumeration has a residual check/use race. Native
  handles, hardened worker packaging/identity, actual OS confinement, verified
  app-private paths, the reviewed Rust IPC adapter, and GUI acceptance are
  **still required before renderer access**. No arbitrary command or shell
  dispatch is introduced; no live user workspace was accessed.

Verification: Python 3.12 Linux, 52 tests passed (including all 34 previous
tests), in repeated isolated runs. CI is the Linux/Windows native compilation,
frontend and worker acceptance gate. No installed app or document storage
migration is included.

### Consolidation Mission 001C — native directory identity and link-safe traversal

This checkpoint replaces the previous Windows path-based directory opening
with an OS handle check and strengthens Linux path traversal. No renderer,
Tauri permission, document database, or installed application is changed.

- `directory_access.py`: Linux opens each component relative to its previous
  directory descriptor using `O_NOFOLLOW` and `O_DIRECTORY`, with `O_PATH`
  for traversal and read-only list access for the final directory. It verifies
  the final descriptor identity and opens scandir on that descriptor without
  iterating. Windows uses `CreateFileW` with list/read-attributes access,
  `FILE_FLAG_BACKUP_SEMANTICS` and `FILE_FLAG_OPEN_REPARSE_POINT`. It rejects
  a reparse-point or non-directory handle and reads the volume serial and
  128-bit ID with `GetFileInformationByHandleEx(FileIdInfo)`. Unsupported
  filesystem identity queries fail closed; no fallback to a path-based
  enumeration occurs. No files or directory entries are read.
- The authority and the fixed worker now use the same platform identity.
  The worker compares the actual opened identity against the selected
  identity and rechecks the path while its handle is still open.
  Linked ancestors are rejected at validation; Linux also rejects them at
  descriptor traversal time. Windows does not yet open ancestors relative
  to pinned handles, so this is not atomic Windows path traversal.
- Regression fixtures cover a replacement immediately before opening and
  after opening, stable/distinct identities, empty Unicode directories,
  regular files, missing paths, traversal, linked leaf and Linux linked
  ancestor rejection. A Windows-only fixture ensures the worker does not
  call path-based scandir.
- Limits: identities are not permanently pinned across missions, storage
  may reuse an ID, and concurrent moves can occur after the final check.
  Windows filesystem support varies. The check establishes list-access
  opening, not successful enumeration of every entry. No privilege is
  enabled. This is not OS confinement, arbitrary command authorization,
  or a native IPC adapter. Hardened worker distribution, an app-private
  ledger directory, real OS confinement, reviewed native IPC, and GUI
  acceptance remain gates before any renderer access.

Native API references:
- https://learn.microsoft.com/en-us/windows/win32/api/fileapi/nf-fileapi-createfilew
- https://learn.microsoft.com/en-us/windows/win32/api/winbase/nf-winbase-getfileinformationbyhandleex
- https://learn.microsoft.com/en-us/windows/win32/api/winbase/ns-winbase-file_id_info

Verification: Python 3.12 Linux, 61 tests discovered, 60 passed and one
Windows-only test skipped. Native Windows/complete foundation CI is the
next verification gate; no real user workspace or private data was used.

### Consolidation Mission 001D — reproducible worker package candidate

The existing isolated mission host remains the production-direction foundation;
this checkpoint introduces a separately tested **development packaging
candidate**, not a replacement dispatch path, installer, or renderer command.

- `directory_access.py` owns the shared validated native directory probe.
  Original spawn worker and packaged probe now call the same implementation.
  Existing authority imports and replacement-race regression coverage remain.
- `worker_entry.py` is a fixed, one-shot stdin/stdout protocol: exact version-1
  JSON fields, at most 32 KiB input, bounded native identity integers, duplicate
  and unexpected fields rejected. It reads no file contents, does not enumerate
  entries, issues no grants, has no ledger and returns only status/platform.
- `worker_package.py` builds a deterministic ZIP application from exactly four
  entries (entry point, package marker, native directory access, protocol).
  Sorted stored ZIP entries, normalized LF, fixed timestamps and modes; no
  workspace, credentials, third-party package, host authority or ledger.
  The development launcher accepts a caller-trusted SHA-256 digest, reads at
  most 64 KiB, rejects altered bytes before launch, and copies the exact
  checked bytes to a new private temporary directory outside the selected
  workspace. It launches an absolute preselected interpreter with isolation
  flags `-I -S -B`, minimal environment, fixed arguments, no shell, no PATH
  search, and bounded subprocess timeout. The package and interpreter paths,
  and staging root, must be canonical and outside the workspace. The child
  response must pass the existing exact response validator. No error paths or
  file names are returned.
- Build a candidate with an unused output path:
  `python -m atlas_core.worker_package /absolute/scratch/atlas-worker.pyz`.
  The adjacent SHA-256 file is a diagnostic build output, **not a trust anchor**.
  The expected digest must come independently from a trusted release process.
  CI builds the candidate on both platforms after Python tests, and retains
  candidate artifacts for seven days only after the full platform matrix job
  succeeds. This is not a release or an instruction to install the candidate.
- Remaining gates: the interpreter, loader, stdlib and OS are still trusted;
  this is not a bundled or signed interpreter, protected installation, signed
  release manifest, or OS sandbox. Same-user mutation of staging/runtime is
  not prevented. The smoke supervisor assumes trusted worker output (captures
  stdout before validating its length), has a timeout but no asynchronous
  revocation API or process-tree containment. No new worker is wired to
  MissionHost, native Rust, or GUI. These are separate acceptance gates.

Python API references:
- https://docs.python.org/3.12/library/zipapp.html
- https://docs.python.org/3.12/library/zipfile.html
- https://docs.python.org/3.12/using/cmdline.html

Verification: Linux Python 3.12, 73 tests discovered, 72 passed and one
Windows-only test skipped. Twelve new tests cover reproducibility, exact package
membership, a real packaged subprocess, tampering, original path replacement,
environment injection, identity replacement, malformed/oversized protocol,
timeout normalization and workspace launch material rejection. The real user
workspace and installed application were untouched.

### Consolidation Mission 001E — supervised candidate and runtime integrity gate

This increment is a development-only execution-control layer for the 001D
package. The shipped application, MissionHost's prior dispatch path, Tauri
permissions, and document storage remain unchanged.

- `worker_supervisor.py` uses an asynchronous one-shot subprocess with closed
  inherited descriptors, bounded request and bounded response collection.
  A response reader accepts at most 256 bytes plus one overflow-detection
  byte, rather than accumulating arbitrary stdout. The transport may buffer
  an additional OS read chunk; stderr is discarded. Success requires EOF,
  successful child exit, exact response validation, active authorization, and
  an unexpired deadline.
- The supervisor polls trusted revocation/cancellation callbacks before
  launch and throughout the exchange. Cancellation, revocation, timeout,
  overflow or external task cancellation stops and reaps the known child.
  Linux creates a separate session and kills its process group while the
  child is alive; Windows terminates the owned direct child. The fixed
  worker does not spawn descendants. Windows Job Objects, escaping process
  groups and hostile-runtime containment remain future gates. Cleanup drains
  discarded stdout with a bounded wait; inability to clean up is failure,
  never completion.
- `worker_package.py` adds a separate trusted SHA-256 expectation for the
  Python interpreter file, reads a bounded amount (128 MiB), rejects a
  mismatch before launch, and shares staging validation with the existing
  smoke harness. This is not an attestation of the whole runtime: dynamic
  loader, DLLs/shared libraries, stdlib, OS and installation path are still
  trusted. Hash-to-launch races and same-user tampering remain outside the
  completed threat boundary.
- `supervised_probe` defaults to requiring OS confinement and **refuses to
  launch** because no supported sandbox backend is implemented yet. Only
  trusted development callers can explicitly set that requirement false;
  the renderer has no route to this helper. An isolated development
  environment Landlock ABI query returned ENOSYS, so confinement could not
  be independently demonstrated there. Do not downgrade the production
  requirement on unsupported hosts. Linux Landlock/seccomp or an equivalent
  reviewed sandbox, Windows restricted token/AppContainer and Job Object
  policy, protected runtime and trusted signed release manifest require
  separate real-system validation before enabling this path.
- The deadline governs the subprocess exchange, not pre-launch filesystem
  validation, hashing, process creation itself or bounded cleanup. The
  development supervisor has no ledger or atomic authority lock; integration
  must preserve MissionHost's final receipt/revocation linearization. The
  original smoke harness remains development-only.

References: https://docs.python.org/3.12/library/asyncio-subprocess.html and
https://docs.kernel.org/userspace-api/landlock.html

Verification: Python 3.12 Linux, 85 tests discovered, 84 passed and one
Windows-only test skipped. Twelve new tests cover real packaged launch,
runtime digest/replacement, mandatory confinement refusal, cancellation
and revocation before/during execution, external task cancellation,
real hung-child cleanup, oversized stdout, false success before exit,
and nonzero exit. No live workspace or real application modified.

### Consolidation Mission 001F — Linux native confinement candidate

A version-2 request now requires the Linux confinement backend, rather than
silently using the version-1 development probe. The supervised launcher
defaults to that confined candidate on Linux; Windows-required confinement
still refuses launch. No application, renderer, native Rust, receipt host,
or production installer is connected to the candidate.

- `linux_confinement.py`: query the native Landlock ABI (minimum 5) and
  require libseccomp. On supported 64-bit x86/Arm syscall ABIs, bind a
  Landlock path rule to the selected directory's actual device/inode.
  Handle filesystem rights through device ioctl and TCP bind/connect;
  ABI 6+ also scopes abstract Unix sockets and signals. Grant only
  directory-list access within the selected tree, no file-content read,
  write, directory listing outside the allowed scope, or execution.
  Set no-new-privileges and load the irreversible restrictions in the
  one-shot child. There is no degraded sandbox fallback.
- Load libseccomp before restriction, using a default EPERM action and an
  architecture-aware explicit allowlist for directory metadata traversal,
  descriptor/memory handling, runtime cleanup and stdout/stderr writes.
  No socket, fork/clone, exec, io_uring, ptrace or namespace syscalls.
  The entry point reads the bounded request before restriction then runs
  the same native identity probe as v1. It never reads document contents or
  returns names. The test-only negative fixture is not packaged.
- The Linux candidate does not restrict all path metadata; stat/readlink
  and O_PATH traversal remain possible under Landlock's design. The
  allowlist is narrowly designed for this fixed, trusted worker, not a
  general hostile-code interpreter. The runtime, loader, libseccomp,
  archive, and setup before restriction remain trusted. No general
  same-user adversary or protected installation is established. AArch64
  is not independently tested. Prior Windows Job Object/AppContainer,
  signed runtime/release trust, and native IPC/receipt integration remain
  distinct gates. The v1 smoke/development path is not sandboxed.
- Capability failures, insufficient ABI, missing library, mismatched
  directory identity or syscall policy setup failure suppress success.
  Tests that cannot access a native backend explicitly skip positive
  acceptance but verify unsupported launch denial instead.

Verification (5 December 2026):
- Isolated Linux build environment: 89 tests discovered, 86 passed, three
  platform/backend-specific skips (Landlock ABI query returned ENOSYS).
- Real Arch Linux/WSL2 x86_64 development host: Landlock ABI 7 and libseccomp
  available. Four new confinement tests discovered; three passed and the
  unsupported-host test skipped as expected. Real supervised packaged
  process returned success. A separate synthetic fixture proved kernel
  denial of file reads both inside and outside, outside listing, workspace
  write, socket, fork and exec. Selected directory listing succeeded.
  Synthetic files unchanged; disposable test tree removed. No existing
  project, live user document, kernel configuration or privileges modified.
- CI retains platform-specific candidate artifacts, not production releases.

References:
- https://docs.kernel.org/userspace-api/landlock.html
- https://docs.kernel.org/userspace-api/seccomp_filter.html
- https://docs.kernel.org/userspace-api/no_new_privs.html
- https://man7.org/linux/man-pages/man3/seccomp_rule_add.3.html

### Consolidation Mission 001G — Windows job lifecycle candidate

The Windows trusted-development supervisor now requires a native unnamed,
non-inheritable Job Object before transmitting the bounded worker request.
It sets a single active process limit and kill-on-last-handle-close policy,
without breakaway permissions. Failure to create, configure or assign the
job fails the mission and triggers bounded direct-child cleanup. Successful
job closure terminates any remaining assigned worker before reaping.
Linux retains its established supervisor and confinement behavior.

- The fixed, integrity-checked worker waits for the request on stdin. Job
  assignment occurs after process creation but before delivering that
  request. This is **not** suspended or atomic job-at-creation launch;
  interpreter startup and trusted imports occur before assignment.
- Native acceptance tests check the active-process limit and kill-on-close;
  transport fixtures wait for input so the job is assigned before they run.
  The unsupported-platform test verifies that the Windows API refuses use
  on other hosts.
- Jobs do not establish file or network restrictions. Mandatory Windows
  confinement still fails closed. A protected native launcher using
  creation-time job assignment, restricted/AppContainer identity, explicit
  capability and inherited-handle policy, and a directory-access broker
  remains a production gate. No workspace ACLs are changed by this mission.
- No changes to renderer, Rust, receipt integration or distribution trust.

Local Linux verification: 93 tests discovered, 87 passed, six
platform/backend-specific skips. Native Windows acceptance is delegated to
the existing Windows CI runner; do not infer a pass from the Linux result.
The first Windows run demonstrated termination with an exit code of zero;
the acceptance test now verifies timely exit while stdin remains open and
absence of any normal-completion output, rather than assuming a nonzero
termination status.

References:
- https://learn.microsoft.com/en-us/windows/win32/procthread/job-objects
- https://learn.microsoft.com/en-us/windows/win32/api/winnt/ns-winnt-jobobject_basic_limit_information
- https://learn.microsoft.com/en-us/windows/win32/api/jobapi2/nf-jobapi2-assignprocesstojobobject

### Consolidation Mission 001H — Windows AppContainer diagnostic

Add a development-only native Windows isolation diagnostic using documented
Win32 APIs (not the experimental CreateProcessInSandbox API). The fixed
system-executable fixtures are not the Atlas Python worker. Production
Windows confinement continues to refuse launch.

- A disposable unique AppContainer profile requests zero capabilities.
  CreateProcessW receives both SECURITY_CAPABILITIES and JOB_LIST via
  STARTUPINFOEX, with no inherited handles and a minimal environment.
  The job's active-process limit and kill-on-close are retained. The
  process starts suspended and is resumed only after checking its actual
  AppContainer token, profile SID, zero capability count and membership
  in the specific job. No fallback to ordinary execution.
- Bounded waits and cleanup terminate and reap the isolated process,
  close native handles, free the SID and delete the disposable profile.
  No existing workspace ACL, user files, firewall configuration, or
  network exemptions are modified.
- Native acceptance tests verify a successful isolated process, deny
  read/write of synthetic private files (with unrestricted controls), and
  test denial of a loopback HTTP request with an unrestricted positive
  control. These tests are specific empirical checks, not a proof of
  universal filesystem/network denial. Ordinary AppContainer retains
  access to explicitly allowed and shared OS resources, and profile
  storage; future policy may require LPAC.
- No general command-dispatch API, renderer integration, protected Python
  installation, selected-directory broker, signed release trust or native
  receipt integration is enabled. Those remain separate gates.

Local Linux: 97 tests discovered, 88 passed, nine platform/backend skips.
Windows-specific acceptance must be demonstrated in native CI.

References:
- https://learn.microsoft.com/en-us/windows/win32/secauthz/implementing-an-appcontainer
- https://learn.microsoft.com/en-us/windows/win32/api/processthreadsapi/nf-processthreadsapi-updateprocthreadattribute
- https://learn.microsoft.com/en-us/windows/win32/api/userenv/nf-userenv-createappcontainerprofile
- https://learn.microsoft.com/en-us/windows/win32/api/userenv/nf-userenv-deleteappcontainerprofile

### Consolidation Mission 001I-A — Signed runtime inventory candidate

The existing digest sidecar is diagnostic, not an authority. The new
runtime_manifest module introduces Ed25519 verification of canonical,
domain-separated manifest bytes with a separately supplied 32-byte public
key and exact expected release number. The signature and trust anchor are
not read from the inspected runtime tree. No release private key is created,
stored, committed, or distributed; acceptance tests generate disposable keys.

- The signed contract binds schema, Personal Atlas product identity, host
  OS/architecture, exact release number, runtime entrypoint and a complete
  inventory of SHA-256 digests and sizes. The fixed layout is a dedicated
  root containing worker.pyz and runtime/; every regular file must match.
  Runtime dependencies are covered, unlike hashing just the interpreter.
- Verify the signature before parsing inventory or touching the runtime.
  Reject mismatched release/target, duplicate JSON keys, noncanonical
  encoding, unknown fields, invalid sizes, path traversal, reserved Windows
  names, case collisions, links/reparse points, hard links, absent or extra
  files and extra empty directories. Bounded directory walk and byte reads
  compare file identity and metadata before/after hashing. Windows uses
  native FileIdInfo and file information rather than comparing incompatible
  CRT fstat and path-stat results; an open read handle denies concurrent
  write/delete sharing while hashing each file.
- A successful VerifiedRuntime is diagnostic evidence, **not** a capability,
  persistent receipt or permission to execute. The inspected directory must
  be a separate trusted candidate root; the code does not install, modify
  ACLs, change filesystem ownership, or execute files.
- The local implementation does not establish protected installation,
  immutable handles from verification through execution, trusted OS loader
  dependencies, Windows alternate data stream policy, a signed trust anchor
  distributed in a trusted native app, key rotation, update freshness or
  persistently enforced version policy. Exact expected release is a caller
  policy, not a full update framework. Future work must establish all of the
  applicable gates; production Windows execution remains disabled.
- Cryptography is a trusted-host development dependency pinned in
  requirements-kernel.txt and excluded from the minimal worker archive.
  Production dependency provenance and hash-locked distribution are not
  established. The runtime_manifest functions are intentionally not wired
  into the renderer or worker supervisor until installation protection and
  broker integration are available.

Local Linux verification: 113 tests discovered, 103 passed, ten
platform/backend-specific skips. Sixteen new tests use ephemeral Ed25519
keys and synthetic files; no production keys, personal files or live
workspace data used. Local cryptography 50.0.0; CI installs pinned 50.0.2.

References:
- https://cryptography.io/en/latest/hazmat/primitives/asymmetric/ed25519/
- https://theupdateframework.github.io/specification/latest/

### Consolidation Mission 001I-B — Protected Linux admission and broker contract

The development signed-inventory gate now has a distinct protected-runtime
admission mode on Linux. The new workspace_broker module supplies a
path-free one-shot metadata contract for future isolated workers. Neither
candidate changes the current production execution or receipt path.

- Linux protected admission requires an ordinary non-root host process
  with matching real/effective/saved UIDs and no effective, permitted or
  ambient capabilities. It checks the canonical bundle path and all
  ancestor directories, then all entries of the signed inventory. Every
  entry must be root-owned, without group/other write or setuid/setgid
  bits; cross-device entries, symlinks, hardlinks and unexpected files
  remain rejected. The interpreter must be executable to the host user.
  No chmod, chown, elevation, installation, or launch is performed by the
  verifier. The trusted administrator, OS, namespace, filesystem and
  loader remain outside this boundary. This is not proof against root,
  arbitrary mount substitution or post-verification administrator changes.
- A separate Linux CI acceptance step creates disposable root-owned trees
  under /var/lib on the ephemeral runner. It verifies a valid protected tree
  from the ordinary runner user, attempts write opens, file injection and
  rename, and refuses a separately signed root-owned but group-writable
  tree. Only the CI fixture preparation uses sudo; both fixtures are
  removed on exit. No real application or personal directory is changed.
- Windows protected installation admission explicitly refuses operation
  until a native trusted installer/ACL policy is implemented and reviewed.
  Existing Windows AppContainer diagnostic and signed inventory checks
  remain available only for their established development scope.
- The workspace broker binds one fixed request to the host-issued scope,
  generation and request ID. The canonical request contains no path,
  filesystem identity, credentials or arbitrary parameters. A session
  accepts one exact message, consumes malformed attempts, rejects replay,
  checks authority before touching the selected directory, and rechecks
  under the authority lock before returning a bounded metadata response.
  It uses the existing native directory identity probe; no file listing,
  contents or names leave the host. Revocation, cancellation, directory
  replacement, unsupported operations and path injection are tested.
- This is a host-private contract, **not** authenticated worker IPC. A
  trusted embedding host must bind it to the intended process, enforce
  transport deadlines, preserve durable request reservation and linearize
  final receipts. A request ID is not a credential. The current worker
  still uses its earlier development path; no renderer/production exposure.
- Production trust anchor distribution, actual protected runtime packaging,
  Windows ACL admission and native broker/worker/receipt integration remain
  outstanding. Linux admission is not a general-purpose hostile filesystem
  checker or an installer.

Local Linux: 126 tests discovered, 114 passed, 12 platform/backend/CI-fixture
skips. Thirteen new tests include ten one-shot broker acceptance cases,
one cross-platform refusal, and two native Linux fixture cases.
The new native CI fixture tests must run on Ubuntu before claiming success.

References:
- https://docs.kernel.org/security/credentials.html
- https://learn.microsoft.com/en-us/windows/win32/secauthz/implementing-an-appcontainer

### Consolidation Mission 001I-C — Native Windows NTFS ACL diagnostic

- The signed inventory may now be checked with a separate, read-only
  `verify_windows_installation_candidate` diagnostic. Production protected
  runtime admission still refuses on Windows; no launcher consumes the result.
- Require a canonical local fixed NTFS root; inspect owner and DACL from a
  native handle opened without following the final reparse point. Check every
  ancestor, installation directory and file; refuse unsupported ACE forms,
  null DACLs, untrusted owners and ordinary-principal mutation grants.
- Trust only SYSTEM, BUILTIN Administrators and the Windows TrustedInstaller
  service SID to maintain installed code. Ordinary allow entries may grant
  read/execute only. Ancestors alone may grant creation of a new subdirectory,
  not deletion, replacement or permission changes. This is deliberately more
  restrictive than a general effective-access calculator (deny entries never
  cancel a dangerous allow for admission purposes).
- The Windows CI step creates two disposable administrator-owned synthetic
  trees under Program Files. Their signed bytes match; the second grants
  ordinary Users modify access to the worker and must be rejected. No
  executable content, customer data or production key is involved.
- Evidence remains time-bound; no token/privilege assessment, genuine
  unprivileged write-denial proof, secure loader search, alternate data stream
  policy, installer, launch-time handle binding or trust-anchor delivery is
  provided here. Those gates remain mandatory before production execution.

### Consolidation Mission 001I-D — Ordinary Windows host token evidence

- **Inkveld Editor** is the provisional public-facing brand for Personal Atlas.
  The repository, bundle identifiers, internal names, manifest signature
  domain, storage schema and existing paths remain unchanged. Trademark and
  domain clearance are pending; do not migrate persistent identities.
- The separate `verify_windows_host_candidate` diagnostic checks the current
  process primary token and absence of current-thread impersonation before
  and after the signed installation ACL scan. Windows protected runtime
  admission and production execution remain disabled.
- The conservative host policy requires normal medium integrity, no
  elevation, no UIAccess/AppContainer, ordinary local/domain account SID,
  no usable trusted installation group, and only explicitly permitted
  ordinary-user privileges (even disabled unsupported privileges refuse).
  Unsupported token formats or failed native queries refuse closed.
- CI extends the disposable Program Files fixture with a test-only restricted
  primary token (administrator SID deny-only, maximum privileges removed).
  The test thread impersonates it solely to witness OS-enforced read access
  and denial of write-open, file creation and rename on the protected tree,
  and successful write-open on the intentionally writable twin. No bytes
  are altered on success, no fixture binaries run, and the thread reverts
  impersonation before returning. This does not simulate a complete
  ordinary interactive host or prove secure process launch.
- Still required: ordinary-account full-process positive testing, protected
  installation/loader and alternate-stream policy, trusted release key
  delivery, and authenticated native broker/worker integration.

### Consolidation Mission 001I-E — Signed Windows runtime loading prerequisites

- The Windows installation diagnostic additionally checks native NTFS
  data streams on all runtime files and directories, including the root.
  Only an unnamed default file stream is accepted; named streams (including
  directory streams) and unexpected enumeration failures refuse admission.
  This is path-based point-in-time evidence, not a retained handle lock;
  unrelated ancestors' streams are not inventoried.
- A separate `verify_windows_loader_candidate` diagnostic requires a signed,
  flat CPython 3.12 embedded layout with one interpreter, version-specific
  DLL/stdlib ZIP and the VC runtime dependency. All other admitted DLL/PYD
  files must also appear in the signed inventory. Other executable names,
  nested module directories and alternate startup configurations are refused.
- The signed `python312._pth` file must contain exactly the relative stdlib ZIP
  and the protected runtime directory, with LF or CRLF line endings. The
  diagnostic hashes the exact bytes it reads against the signed record.
  No site initialization, user paths, registry paths or environment paths
  are permitted by this configuration for the intended stock CPython runtime.
- Native CI uses a disposable, administrator-owned synthetic runtime tree;
  it adds then removes named data streams on a file, a directory and the
  installation root and verifies refusal despite valid ordinary file hashes.
  It also signs an unsafe startup policy and verifies it is still refused.
- This does **not** prove PE/DLL dependency closure, Windows DLL search order
  before process entry, actual CPython binary identity/version, secure
  launcher/installer behavior or trusted release key custody. A real signed
  embedded distribution, native loader and authenticated worker transport
  remain future gates. No production worker launch has been enabled.

References:
- https://learn.microsoft.com/en-us/windows/win32/api/fileapi/nf-fileapi-findfirststreamw
- https://learn.microsoft.com/en-us/windows/win32/dlls/dynamic-link-library-search-order
- https://docs.python.org/3.12/using/windows.html

### Consolidation Mission 001I-F — Genuine embedded runtime CI evidence

- A Windows-only CI experiment downloads the official CPython 3.12.10
  amd64 embedded archive and Sigstore bundle, and verifies the release
  manager identity and OIDC issuer specified by Python.org before extraction.
  The verifier runs in a separate disposable venv; its top-level version is
  pinned, but its transitive Python packages are not yet fully hash-locked.
  The archive SHA-256 is pinned from Python.org’s SBOM and verified CI evidence.
  This superseded Python patch release is a compatibility fixture only,
  **not** a release recommendation or production security baseline.
- The bounded, flat extraction validates names and the signed runtime layout,
  omits the unused GUI entrypoint and original distribution catalog,
  replaces the upstream startup path policy
  with the restricted version, and builds the existing deterministic worker
  archive. CI applies protected ACLs/ownership then signs the full candidate
  with an ephemeral fixture key.
- A fixed test-only CPython command (not the worker or user code) verifies exact
  version, interpreter, isolated startup flags, module path and absence of
  site initialization in a disposable decoy working directory/environment.
  The trusted parent enumerates the live process's native image paths via
  PSAPI, requires representative signed modules, and refuses an image
  outside the signed runtime inventory or Windows System32 directory.
  The process is deadline-bounded and reaped; no customer data is used.
- This is a post-startup observation, not a preventive DLL loading control.
  It does not prove all possible or transient dependencies, DLL search order
  at initial process launch, a non-elevated host, or production key custody.
  Production Windows execution remains unavailable. Future work requires
  a maintained CPython release pipeline and secure native launcher.

References:
- https://www.python.org/downloads/release/python-31210/
- https://www.python.org/downloads/metadata/sigstore/
- https://learn.microsoft.com/en-us/windows/win32/api/psapi/nf-psapi-enumprocessmodulesex
- https://learn.microsoft.com/en-us/windows/win32/api/psapi/nf-psapi-getmodulefilenameexw

### Consolidation Mission 001I-G — Bounded native launch and broker lifetime

- The Windows CI-only embedded-runtime launcher reuses the existing Win32
  process bindings and single-process, kill-on-close Job Object. It checks
  the signed runtime and restricted startup layout immediately before a
  fixed diagnostic launch. It accepts no user script, document or workspace.
- Start with an absolute interpreter path, protected runtime working
  directory, a minimal OS-derived environment, no inherited handles, and a
  suspended initial thread. Create-time attributes request membership in
  the one-process job and image-load policies that block remote/low-integrity
  images and prefer System32. Inspect actual native job membership, image
  path and all three policy flags before resuming. No weaker fallback;
  failure terminates the child and closes all native resources.
- The fixed no-data probe checks startup isolation, expected runtime path
  and exact compatibility fixture version. Its run is bounded to ten
  seconds; cleanup is bounded separately. CI tests an invalid manifest
  signature, an injected suspended-policy refusal, and a hostile search
  environment. This does not prove a complete DLL allowlist, actual
  AppContainer integration, non-elevated launcher identity, pre-entry
  dependency closure or production trust-anchor delivery. Production
  runtime admission and UI execution remain disabled on Windows.
- The one-shot workspace broker now expires after five monotonic seconds
  from construction, with checks before metadata I/O and before returning
  results. Expiration consumes the request, suppresses late responses and
  does not revoke the user's local workspace selection. A fresh host-issued
  request requires a fresh broker. Request IDs are correlation identifiers,
  not transferable bearer tokens. Future transport authentication must use
  narrowly scoped, short-lived, non-persisted authority; no token in UI
  preferences or logs.

#### Gateway design constraint

The existing Gateway is local preferences, not identity or authentication.
Reuse the current settings model and storage key, including optional
workspace nickname, appearance, writing defaults, accessibility and startup
preferences. No real name, contact details, tracking identifiers, secret or
authorization token belongs there. The nickname is a display label only;
workspace level and appearance never determine worker privileges. Keep
preferences editable/resettable locally; a separate account or cloud
identity system is not part of this milestone.

References:
- https://learn.microsoft.com/en-us/windows/win32/api/processthreadsapi/nf-processthreadsapi-updateprocthreadattribute
- https://learn.microsoft.com/en-us/windows/win32/api/processthreadsapi/nf-processthreadsapi-getprocessmitigationpolicy
- https://learn.microsoft.com/en-us/windows/win32/api/winnt/ns-winnt-process_mitigation_image_load_policy

### Consolidation Mission 001I-H — Path-free authenticated broker transport

- Add a fixed path-free worker proof mode to the existing deterministic
  package and reuse its private anonymous stdin/stdout and supervised
  process lifecycle. The host verifies the package and interpreter hashes
  before launch, then generates a fresh 32-byte cryptographic random
  session key. It transfers the key only in the bounded pipe frame, not
  in arguments, environment, preferences, files or receipts.
- The frame is a protocol prefix, fixed-length key and exact canonical
  broker request (version, request ID, fixed operation). The worker
  validates its size and canonical schema, then returns a SHA-256 HMAC
  over a domain-separated request transcript, with no directory access.
  The parent verifies the exact-length proof with constant-time comparison
  and requires normal child exit. An invalid response never reaches
  workspace metadata I/O.
- Only the host's one-shot WorkspaceBroker probes the selected directory
  with its native identity. No workspace path, document or ledger is
  transmitted to the child. The final receipt/result stays on the host.
  The original development path-bound protocol remains separate and is
  not used in this broker mode.
- The five-second monotonic deadline includes staging and verification;
  the child receives only the remaining budget. Revocation and
  cancellation still apply before, during and after execution, and the
  broker consumes the request on its first response attempt. The host
  does not persist the key; Python does not guarantee memory zeroization.
  Old proofs fail against a fresh session key even with the same request
  ID. Global proposal replay protection still requires the existing
  receipt ledger to be integrated; this candidate does not mint a
  general-purpose bearer credential.
- The tests use a real packaged child and negative cases for invalid
  frames, malformed/oversized/old proofs, same-session duplicate proof,
  expiration, revocation, cancellation and failed runtime integrity.
- This is proof of possession over a private inherited channel, not
  proof of binary identity independently of that channel. The child
  already receives the key; HMAC cannot defend against a compromised
  runtime or host. No production kernel dispatch, actual Windows
  AppContainer worker integration or no-workspace Linux confinement
  is enabled by this step. The current path-free development child
  has no OS filesystem isolation guarantee. No network listener or
  external dependency is introduced.

References:
- https://docs.python.org/3.12/library/hmac.html
- https://docs.python.org/3.12/library/secrets.html

### Consolidation Mission 001I-I — Linux proof-only confinement

- The authenticated broker defaults to a required Linux proof-only profile.
  A distinct v2 frame prefix and HMAC domain bind the requested profile to
  the response; the explicitly selected v1 development diagnostic cannot
  satisfy a v2 proof. An unsupported host refuses required confinement
  before process launch. A failed child confinement setup never signs or
  silently falls back to the weaker mode.
- Reuse the existing native Landlock/seccomp setup. The proof-only profile
  supplies no filesystem allow rules, and its smaller syscall allowlist
  excludes path open, listing, stat/readlink, reading descriptors, socket
  operations, process creation or execution, and descriptor duplication.
  Only stdout is writable. Memory mappings are anonymous and non-executable;
  executable protection changes are refused. Legacy directory-health
  confinement is unchanged.
- Confinement starts inside the fixed child after trusted imports and
  bounded stdin intake, before request validation and proof calculation.
  It is not pre-entry confinement or runtime attestation; Python startup
  and already-mapped memory remain in the trust boundary. No user scripts
  are admitted. Application of this profile assumes a single-threaded
  trusted child with private standard streams and no extra inherited FDs.
- Disposable tests exercise native denials including direct file-backed
  mmap and executable mprotect attempts, with a successful proof after
  confinement. Separate seccomp-only tests cover environments without
  Landlock; Linux GitHub CI must run the complete profile and packaged
  child test (absence of the required backend fails CI, not a silent skip).
- The Windows v1 diagnostic is still explicitly opt-in and not a sandbox.
  Windows AppContainer/native launcher integration and durable receipt
  ledger binding remain separate pending gates. No production execution
  or UI dispatch enabled; no new third-party package dependency.

References:
- https://docs.kernel.org/userspace-api/landlock.html
- https://www.kernel.org/doc/html/latest/userspace-api/no_new_privs.html
- https://www.kernel.org/doc/html/next/userspace-api/seccomp_filter.html
- https://github.com/seccomp/libseccomp/blob/main/include/seccomp.h.in

### Consolidation Mission 001I-J — Windows AppContainer broker diagnostic

- Combine the existing protected embedded-runtime verifier, creation-time
  image-load mitigations, one-process Job Object and fresh zero-capability
  AppContainer. A single native suspended launcher shares the existing
  Windows diagnostics' checks and cleanup. Refuse before sending any
  session key unless the OS reports the expected image path, job,
  mitigations, AppContainer SID and zero capabilities.
- The v3 proof is domain-separated from the diagnostic v1 and Linux v2
  frames. It travels through exactly two explicitly inherited anonymous
  pipe handles; parent endpoints are non-inheritable, and stdout/stderr
  share the bounded proof channel. Close unused endpoints before resume.
  The fixed request fits the pipe buffer; the host polls cancellation,
  revocation and the remaining five-second broker lifetime, requires a
  normal exit and exactly 32 response bytes, then compares the proof.
  No fallback or metadata access on a native/protocol failure.
- The host verifies the signed fixture before allocating the short-lived
  broker; the broker lifetime covers profile/process setup and proof
  exchange. Only the trusted parent probes workspace directory metadata
  after the worker and profile are closed. No workspace path, handle or
  document content is sent. The key is not placed in argv, environment,
  preferences, or persistent storage.
- CI grants read/execute to ALL APPLICATION PACKAGES on the disposable
  public signed runtime fixture only. No user or workspace ACL changes.
  This is ordinary AppContainer (not LPAC); it can read other shared
  OS resources and access its own container storage. It is not equivalent
  to Linux's deny-all path-free filesystem policy. The child proof is
  not independent attestation of its runtime/token; the parent checks
  native policy before resume. The signed fixture is still a superseded
  compatibility release, not a production distribution.
- Native CI tests a genuine packaged worker, invalid manifest signature,
  injected token refusal before key generation, wrong proof before
  metadata I/O, and prelaunch cancellation. Existing native sandbox
  tests separately exercise private file and loopback access denial.
  No production worker launch or renderer integration enabled. Durable
  receipt-ledger replay binding, ordinary non-elevated host integration,
  production trust-anchor delivery and install policy remain pending.

References:
- https://learn.microsoft.com/en-us/windows/win32/secauthz/implementing-an-appcontainer
- https://learn.microsoft.com/en-us/windows/win32/api/processthreadsapi/nf-processthreadsapi-updateprocthreadattribute
- https://learn.microsoft.com/en-us/windows/win32/procthread/creating-a-child-process-with-redirected-input-and-output

### Consolidation Mission 001I-K — Durable broker accountability

- The trusted synchronous MissionHost now has two explicit development-only
  broker entry points: required Linux confinement and signed Windows CI
  AppContainer. Both reuse the original receipt coordinator and the
  existing exclusive host lease, single-run lock, selection authority and
  SQLite schema. No weaker mode is selectable through the Linux host entry;
  the Windows entry remains restricted to the disposable CI fixture.
- The existing transaction reserves the request ID before evaluation,
  candidate verification, session-key generation or child launch. The
  schema's primary key prevents replay across either diagnostic backend,
  even if a new authorized scope is supplied. The host returns success
  only after the final receipt commits, with selection/revocation checked
  under the existing commit guard. Failed reservation prevents dispatch.
- A failed final commit returns no success and leaves the original ID
  reserved. On reopening the exclusively leased host, any unfinalized
  reservation becomes failed/interrupted; neither automatic resume nor
  retry with that ID is permitted. The journal retains only fixed outcome,
  reason, platform, request/scope IDs, generation and policy version.
  No session keys, proof bytes, file paths or document contents.
- Tests exercise concurrent repeated requests, cross-backend replay,
  replay under a fresh scope after restart, rejected reservations,
  cancellation, timeouts, revocation after the proof, final-commit
  failure and actual abrupt owner process exit at the reserved-before-
  dispatch boundary. Native CI also requires the genuine ledger-backed
  authenticated Linux/Windows workers and verifies absence of a known
  synthetic key and document information in the database.
- The host's data directory remains a trusted, privately owned location.
  This is durable at-most-once dispatch per retained ledger ID; it is not
  a distributed transaction, hostile administrator protection or
  tamper-evident audit chain. Restoring an older ledger, deleting IDs,
  or using a different ledger invalidates the replay guarantee.
  Existing direct development transport helpers remain isolated fixtures
  and are not a ledger-backed production API. No renderer integration,
  new dependency, new database, or production execution is introduced.

Reference: https://www.sqlite.org/atomiccommit.html

### Consolidation Mission 001I-L — Read-only Command Centre

- Advanced workspace exposes a Mission Ledger, not a dispatch surface.
  It distinguishes browser preview, missing journal, empty journal,
  unreadable/incompatible evidence and recorded receipts. Refresh is
  explicit; there is no polling, persistent renderer cache or fake data.
- The single parameterless native command resolves the fixed prospective
  host location `app_data_dir/mission-host/health-host.sqlite3`. This
  is a directory contract for later trusted host integration, not a
  host startup, fixture import or migration. The development-only Python
  diagnostics continue using their own disposable directories.
- Open an existing regular database using read-only/no-follow flags,
  restrict it to rollback journal mode, disable trusted schema, enable
  query-only, and use a fixed projection of the newest 50 reservations
  (plus one row to detect truncation). Reject incompatible policy versions
  and unknown or inconsistent outcomes/reasons/platforms. Errors reveal no
  paths or raw SQLite diagnostics. Do not expose request/scope IDs,
  generation, row IDs, keys, contents or workspace locations. Order is
  reservation order, not completion time; pending means reserved, not running.
- Missing evidence never creates a database and viewing never finalizes,
  recovers, cancels or retries a reservation. The native command has
  one explicit main-window capability; workspace levels are presentation,
  not security roles. No new dependencies. The existing application-private
  directory and same-user trust assumptions still apply. This projection is
  not tamper-evident or protection against a malicious local administrator.
- Production worker startup, installation, trust anchor, ordinary-user
  host lifecycle and execution authority remain out of scope.

References:
- https://www.sqlite.org/pragma.html#pragma_query_only
- https://www.sqlite.org/pragma.html#pragma_trusted_schema

### Consolidation Mission 001I-M — Ordinary-user desktop host lifecycle

- Add a trusted lifecycle-only Python context manager, `desktop_host(app_data)`.
  The native caller must supply its own existing canonical app data directory;
  the host resolves the fixed `mission-host/health-host.sqlite3` contract used
  by the Tauri reader. It returns only content-free recovery evidence, never a
  selection capability, worker handle, runtime path or execution method. The
  application has not been wired to launch a Python runtime yet.
- Before creating anything, require ordinary Linux UID/GID/capability evidence
  (shared with protected runtime verification), or the existing native
  medium-integrity Windows primary-token policy without impersonation.
  Refuse root/elevated/set-ID hosts; on Windows require Python 3.12.4+ for
  private directory creation and local NTFS. No credentials are stored.
- Check the app data directory identity and permissions, create the fixed
  private child with 0700, and refuse incompatible existing permissions,
  reparse points/symlinks, nonregular files, hardlinked fixed files, or WAL/SHM.
  On Windows, reuse the native owner/DACL parser, permitting only the
  validated user, OS maintenance principals and validated owner-relative
  ACEs. Existing permissions are never repaired or silently widened.
  Linux files are created 0600. Assumptions remain: trusted OS and native
  parent path, no hostile same-user process or administrator, point-in-time
  path checks rather than atomic protection against arbitrary renames.
- Reuse the sole existing MissionHost OS lease and ReceiptLedger schema.
  Validate storage again under the lease before SQLite initialization;
  verify rollback journal header/mode and exact compatible schema before
  any logical recovery. Reject extra schema objects and incompatible
  pending codes/policy versions. Recovery is a transaction; it changes
  only retained pending reservations to failed/interrupted, preserving
  all IDs and terminal evidence. No dispatch or replay is attempted.
- CI prepares a synthetic receipt fixture using the real ordinary-user
  lifecycle. Linux uses the runner's ordinary account; Windows creates a
  disposable local non-administrator solely on the ephemeral runner,
  copies test code read-only and grants separate private fixture storage.
  The account is removed in a finally block. The native Rust reader must
  consume the actual Python-generated receipt database in both jobs.
  This is a cross-language diagnostic, not a runtime installer or launch
  grant. The production release trust anchor, signed host runtime,
  native startup/shutdown integration and execution remain separate gates.

References:
- https://docs.python.org/3.12/library/os.html#os.mkdir
- https://learn.microsoft.com/en-us/windows/win32/fileio/file-security-and-access-rights
- https://www.sqlite.org/atomiccommit.html

### Consolidation Mission 001I-N — Application-pinned worker runtime admission

- Add a single trusted admission entry point for the dedicated worker bundle,
  not a launcher or a host runtime installer. The calling native host must
  supply a trusted installation location and bounded detached manifest and
  signature bytes; it cannot supply the expected release, key or digest.
- The authenticated application build owns an immutable-in-design release
  policy: exactly one approved pin per supported platform/architecture,
  consisting of an exact release number, Ed25519 public key and SHA-256 of
  the exact canonical manifest bytes. Reject empty, malformed, duplicate
  and placeholder pins, unsupported targets, wrong signature sizes and
  different manifest digests before inspecting the candidate. A valid
  signature alone cannot admit a different release or a re-signed manifest.
  No preference, environment variable, bundle field, downloaded policy or
  IPC command supplies trust. The source policy is intentionally empty:
  no Stoneveld production signing key or approved runtime release exists.
- Reuse the existing whole-inventory signature/digest checks, protected
  Linux ownership/mode gate and ordinary-user check. On Windows combine
  the ordinary primary-token gate before and after verification with the
  signed NTFS ACL, stream and CPython startup-layout checks in one pass.
  Return only target, release, file count and manifest digest as evidence;
  no runtime path, secret, executable handle or execution capability.
- Native CI exercises the positive path with disposable ephemeral signing
  keys and synthetic runtime bytes in OS-protected directories, then
  rejects a byte-identical writable twin. Linux uses the existing protected
  root fixtures; the Windows test runs in the existing disposable real
  non-administrator process against a separate protected Program Files
  fixture. Neither synthetic bundle is executed or installed as a product.
  The existing authenticated embedded-runtime broker diagnostic remains
  separate and continues to exercise the genuine Windows worker.
- Deployment prerequisites: the application carrying the pin must itself
  be authenticated and protected (no importing policy from a mutable
  runtime); release engineering must review the exact per-target manifest,
  obtain a separately controlled public key, and sign offline. No private
  signing material belongs in the repository, application, CI test key or
  user settings. Replacing/revoking a pin requires a new authenticated
  application release. The exact pin resists runtime rollback within that
  application version; it does not prevent rollback of the application
  itself, provide freshness/revocation services, or implement TUF.
- Installation, independent signed host-runtime/bootstrap trust, secure
  key custody, native launch-time revalidation and lifecycle integration
  remain separate gates. No launch, new renderer command or production
  credentials are enabled here. Existing direct diagnostic verifiers are
  not production entry points and must never bypass the pinned policy.

References:
- https://csrc.nist.gov/pubs/cswp/5/security-considerations-for-code-signing/final
- https://theupdateframework.io/docs/security/

### Consolidation Mission 001I-O — Native bootstrap content evidence

- The Rust application now owns a distinct host-inventory pin policy before
  any Python import. This is separate from the worker bundle signature
  policy; the host is responsible for enforcing that worker policy. Exactly
  one nonzero release and exact SHA-256 pin per supported native target is
  selected from compile-time data. No runtime manifest, renderer parameter,
  preferences, environment override or secret is needed. The production
  pin list remains empty and denies every candidate.
- Hash a bounded inventory of the entire candidate directory including
  directories, exact relative file names, byte lengths and streamed
  SHA-256 file digests. The outer SHA-256 starts with the UTF-8 domain
  `Stoneveld.Inkveld.HostInventory.v1` followed by a zero byte. Sort
  relative ASCII paths lexicographically; encode each record as ASCII
  D (directory) or F (file), a four-byte big-endian path length, path
  bytes (slash separators), and for files an eight-byte big-endian size
  and raw 32-byte digest. All entries including empty directories count.
  Reject unsafe names, case aliases, linked ancestors/entries, Windows
  reparse points, Unix hard-linked files, nonregular entries, unreadable
  inventory, and size/depth/count budget violations. Use the pinned
  RustCrypto SHA-256 crate rather than custom cryptography.
- Tests use an independently calculated fixture digest and exercise exact
  matching, tampering, missing and additional entries, relative/unsafe
  paths, duplicate pins, default denial and Unix links/case aliases.
  These tests are not an installer or proof of runtime protection.
- Content evidence carries no path, launch capability or credentials.
  The current scanner is point-in-time, assumes a trusted caller/root,
  does not establish Linux owner/mode or Windows owner/DACL/stream and
  hard-link protection, and cannot exclude path replacement races. It
  does not authenticate the native application itself or prevent rollback
  of that application. Do not import or launch Python using this evidence
  alone. Independent OS protection and launch-time verification, protected
  installation, native application authentication and controlled release
  pin generation remain separate prerequisites. No new IPC command,
  production pin, host launch or token is introduced.
- Alpha review boundary: package a development editor build for an
  isolated, offline review of document editing, recovery, history,
  organization and Command Centre. Keep unapproved host/worker execution
  disabled. Do not treat the development build as a signed production
  release or open real user data for testing by default.

References:
- https://docs.rs/sha2/0.10.9/sha2/
- https://doc.rust-lang.org/std/fs/fn.symlink_metadata.html

### Consolidation Mission 001I-P — Isolated Alpha review build

- The Tauri CLI merges a dedicated Alpha configuration into the existing
  shell. A separate application identifier and binary/window name isolate
  the native database and default WebView data directories on Windows and
  Linux. Retain the original CSP, capability allowlist and base application
  identity; disable the Alpha window's developer tools. There is no
  automatic data migration or new native command.
- On pushes to the consolidation branch, once the existing native and
  frontend checks pass, build an unsigned debug-profile executable with
  embedded frontend assets and no installer or production host/worker.
  Use a distinct development review artifact for each operating system.
  Do not package synthetic fixtures, the worker candidate, user data,
  private signing material or API credentials. These are CI artifacts,
  not a release or a claim of signed distribution.
- The disposable CI smoke check launches the exact candidate, requires
  the isolated empty schema v5 and recovery slot, rejects a changed
  legacy directory and stops the test process. Linux uses a temporary
  XDG environment and Xvfb after removing Linux debug symbols; Windows uses the runner's fresh roaming app
  data. This verifies native startup/storage, not interactive rendering
  or portability to every distribution. Stage only the checked executable,
  a SHA-256 checksum, commit/run provenance and the review checklist.
- The review is at docs/alpha-review.md. Use disposable test writing
  only, an ordinary user account and verified repository provenance.
  Local host/worker execution stays unavailable. Do not interpret the
  unsigned debug candidate or its checksum as a production signature.
  Production installation and host protection work remain separate.

References:
- https://v2.tauri.app/develop/configuration-files/
- https://v2.tauri.app/reference/config/
