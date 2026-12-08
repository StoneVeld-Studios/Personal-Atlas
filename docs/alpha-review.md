# Inkveld Alpha — development review

This is an unsigned development candidate, not a public release or installer.
It is built from the consolidation feature branch by GitHub Actions. No
production Python runtime, signing key, API token or worker execution is
included. Use test writing only.

## Start

1. Download the matching `inkveld-alpha-review-` artifact from the successful
   Actions run on the official repository. Extract into a new folder.
2. Compare the executable SHA-256 with SHA256SUMS.txt. This detects accidental
   changes; it is not a digital signature. Do not circumvent OS warnings or
   run the binary if its origin is uncertain.
3. Windows x64: the executable requires a functioning Microsoft WebView2
   runtime. Launch as a standard user, not administrator.
4. Linux x64: the executable is built on Ubuntu and needs compatible GTK,
   WebKitGTK 4.1 and other native libraries. A compatible Arch/WSLg environment
   is not guaranteed. If the file lost executable permission during extraction,
   use `chmod u+x inkveld-alpha` then `./inkveld-alpha` from the extracted folder.
   If a native dependency is missing, report it rather than forcing installation.

## Review

1. Enter a test nickname in the Gateway; change preferences; restart.
2. Create two disposable pages; edit, save and reopen them.
3. Inspect Markdown preview, text formatting, and writing/reading layout.
   Use a long test page in Write, Visual (with and without a selected block)
   and Preview. Resize the window and try 80%, 100%, 125%, 150% and 200%
   workspace text sizes. Word count and save status must remain below the
   writing surface, including while scrolling and using Focus mode.
   In Visual, select a complete paragraph, move it up/down, duplicate it,
   undo and redo the operation. A block that would merge with another
   Markdown block must be left unchanged, with guidance to use Write.
4. Organize pages in notebooks and regions; inspect Horizon and Connections.
5. Edit a saved page twice, inspect revisions, recover an unsaved test draft
   after a normal restart, and try backup and Markdown export.
6. Inspect Command Centre; it must not offer execution or imply that a
   production worker is running. An unavailable ledger is expected.
7. Note what feels slow, crowded, confusing or broken. Do not import real work.

Alpha uses `za.co.stoneveldstudios.inkveld-alpha` as its separate application
identifier for local database and WebView storage. It does not migrate or
delete existing Personal Atlas data. Opening an Alpha build again reuses
its own test workspace. No external account or login is necessary.

To report a problem, send the BUILD.txt commit and run, your OS, the action
you took, what you expected and what happened. Do not include personal
documents, tokens or sensitive screenshots.


## Live review — Alpha #116 / Build02 (7 December 2026)

Evidence: Windows x64 development candidate from
[Actions run #116](https://github.com/StoneVeld-Studios/Personal-Atlas/actions/runs/47846183557),
commit `10227a6ba3f99535fa89136ece547a1eb4723692`. Reviewer report and
screenshots; not a scripted or comprehensive acceptance result. Original
Windows ZIP SHA-256 matched after reassembling the split download. Both
previous build folders were retained. Linux Build02 was downloaded but has
not yet been extracted, verified or exercised by the reviewer.

### Observed passes

- The existing Alpha workspace, saved page and personalized preferences
  were retained on opening Build02. All available workspace text sizes were
  reported working; screenshots show 80% and 90%, with 90% preferred.
- Three notebooks (planetary systems), six saved pages (moons), and six
  open-page entries are visible, including the earlier review notebook.
- A saved cross-notebook Jump link is displayed as a mint dashed Wormhole;
  selecting the destination centers its planet and highlights its moon.
  The destination page shows one incoming backlink and no outgoing links.
  Returning by clicking that backlink has not yet been explicitly confirmed.
- The reviewer approves the visual distinction between natural orbital
  membership, local Jump arcs and cross-notebook Wormholes. Preserve this
  visual language; local arcs still require live acceptance.
- Basic inline formatting, headings, tables, Unicode and Preview rendering
  are visible. A dirty draft is marked protected and other page entries
  are disabled; this is evidence of the guard in the UI, not of restart
  recovery for that particular draft.

### Deferred findings — no implementation changes during review

- Open-page navigation: six entries already expose truncated names and an
  awkward lower-left rail. Clarify the dirty-draft guard and how to
  save/undo before switching; do not weaken it. Evaluate compact,
  keyboard-accessible scrolling and full-title disclosure.
- Universe Navigator: nested scrolling clips controls and page entries
  when a moon is selected. Prefer one usable scroll area and retain
  destination actions and non-spatial navigation.
- Paragraph workflow: review selection, alignment of eligible paragraphs,
  ordinary text blocks versus list/checklist conversion, block duplication,
  movement, undo/redo and mode round trips. The current review does not
  establish whether block operations failed or were difficult to discover.
  Raw permitted styling markup in Write is expected; Visual/Preview must
  render it safely without altering unrelated text.
- Formatting contrast: combined light foreground and yellow highlight
  produced a hard-to-read paragraph in Preview. Review accessible colour
  guidance and explicit reset behavior without silently changing user data.
- Recheck long-page scrolling and footer separation in all modes, Focus,
  and enlarged text; previous overlap reports are not closed by the
  current screenshots alone.

### Remaining review order

Use disposable pages and keep the existing test workspace and build folders.
No new code or dependency changes until results are collected.

1. Editor: Write/Visual/Preview round trip; formatting (including whole
   paragraph, alignment, reset, tables/checklists); Visual block movement,
   duplication, undo/redo; outline, find/replace, Focus and footer behavior.
2. Document safety: save/reopen, dirty switch guard, confirmed draft
   recovery on normal restart, saved revision browsing and restoration as
   a new revision; backup, independent Markdown import/export and native
   PDF output. Never restore over the only copy.
3. Discovery and organization: title/body search, favourites, notebook and
   region filtering, page rename/move with stable Jump references, loose
   pages, local arc, off-sector route, unresolved link, actual backlink
   return, Connections, reduced motion and keyboard navigation.
4. Gateway: verify Simple/Advanced mode, preference persistence, shortcuts,
   storage/recovery and privacy/security messaging.
5. Workshop and Command Centre: preview/read-only only; no execution
   controls, unapproved worker launch, secrets or permissions.
6. Linux: verify archive/executable digests, launch Build02 separately and
   repeat essential editor, draft recovery, route and layout checks.
   Record OS/runtime differences, failures and untested paths.

### Editor roadmap review

The architecture already lists Document Statistics, Heading Inspector,
Reference Validator, Whitespace Formatter, Heading Normaliser, Table of
Contents Generator, Document Snapshot and Document Restore. Existing
editor capabilities (word count, outline, Jump links, revision history,
backup/export) must be reused rather than duplicated. Prioritize dependable
paragraph/block editing and recovery, then document inspection and a
preview/apply/undo formatting workflow. Notebook-wide linked export is a
later documented milestone; additional content types are also future
work. No script execution is authorized by this review: respect the
native/worker trust and deployment gates in architecture.md. Proposed
enhancements are backlog candidates, not implemented or approved release
features.


### Live editor follow-up — same Windows Alpha #116 (7 December 2026)

The reviewer reports all eight steps of the disposable editor sequence
passed, including saving, Visual selection, duplication, movement, undo
and redo, switching Write/Visual/Preview and Focus/scrolling. Screenshots
show the selected paragraph changing position, duplicated content and
word counts 58 -> 70 -> 58 -> 70, and a readable Focus-mode table and
checklist. Import, export, and save-to-file were previously exercised
successfully per reviewer; do not conflate this with a complete new
backup/restore or unsaved-draft restart test. Native spelling suggestions
are visible in the Windows editing context menu and explicitly welcomed.
Linux equivalence remains unverified. The seven open-page entries reinforce
the navigation usability finding. A stale success notice ("Saved locally")
can coexist with the authoritative unsaved/draft-protected indication;
review status wording without weakening the draft guard.

#### Approved direction and requested editor refinements

- Preserve the current Paragraph settings, Visual block operations and
  native spellcheck suggestions. Extend rather than remove working
  capabilities. Keep dropdown controls usable across text sizes and
  window sizes; use a bounded single scrolling content area and responsive
  layout rather than cramping controls.
- Relocate Undo/Redo from Format > History to the top editor toolbar,
  with accessible labels, shortcuts and enabled states. Preserve saved
  revision history separately in Tools. Keep the controls reachable in
  Focus mode. Reuse existing document history and draft checkpoints.
- Add an opt-in Write-mode selection-movement shortcut profile:
  Shift+arrows still selects normally; Ctrl+Shift+left/right/up/down
  moves only the selected text, never duplicates it, and retains the
  selection. This conflicts with conventional selection shortcuts, so
  keep standard behavior as default, provide conflict detection and a
  configurable alternative. Design horizontal word-boundary and vertical
  logical-line semantics before implementation; no-op safely at boundaries
  or when the requested move cannot be represented. Preserve Unicode
  grapheme clusters, newline conventions, direction, spaces and document
  syntax where possible; explicitly reject unsafe structured moves rather
  than silently corrupting markup. Each move is one undoable edit; no
  operations during composition, without selection, outside Write, or
  on a read-only/busy page. Add tests for multiline/reversed selections,
  Unicode, boundaries, undo/redo and dirty recovery.
- Context menus: retain system spelling suggestions, native cut/copy/paste
  and standard keyboard access; investigate host-specific augmentation on
  Windows WebView2 and Linux WebKitGTK. Add only context-relevant commands
  (format, move selection, Jump link, read aloud, inspect/attach as supported);
  no generic shell or external navigation. If native augmentation cannot
  safely preserve spellcheck, use a separate app-owned command menu instead.
- Gateway shortcut reference: grow into a searchable, conflict-checked
  command catalogue. Shared command IDs and core bindings; optional
  per-workspace/persona presets for general writing, study, technical/code,
  creative/story and lyrics, with reset and accessibility support. Presets
  select presentation, not permissions, identity collection or separate
  editor engines. Keep common actions consistent and expose contextual
  commands without crowding the toolbar.

#### Future design proposal — document types and local assets

One local-first document and revision model, with a small explicit type
registry and presentation adapters. Start with Markdown/plain text;
document/story/company/study/lyrics are templates or working profiles
before any separate data format. Keep line breaks for poetry/lyrics.
Add code as text with language-aware presentation (no executing code),
then PNG/JPEG/WebP images as managed attachments with an inline view and
alt text. Later consider PDF read-only reference, structured tables/CSV,
audio clips (WAV/MP3 subject to OS codec tests), other formats and optional
drawing/diagrams. Office import/export is a separate compatibility gate;
do not promise lossless round trips or enable macros.

Introduce a native-picker-only managed attachment store: explicitly
import/copy files, immutable opaque IDs and content hashes, validated
format/signature and bounded size/dimensions, private storage, no broadly
scoped path or network API, no remote images or active content. Reject
unsupported/unsafe files, avoid arbitrary path traversal and symlink
escape; sanitize names and isolate decoder failures. Link references from
the existing document model; moving or renaming pages retains IDs.
Backups/export packages must include referenced assets and manifest,
with integrity verification and safe import; history and references
prevent premature garbage collection. Keep attachment, linked reference
and generated artifact distinct; generated artifacts are explicitly
accepted local outputs with provenance, not automatically executed.
Review quotas, deduplication and recovery before shipping. No changes
to storage/native permissions during this review.

#### Audio and lyrics — feasibility, not implementation approval

- Read selected text or the page aloud via explicitly chosen verified
  local OS voice, with start/pause/stop, rate/language and a no-voice
  fallback. Web Speech exposes localService but availability differs by
  webview/OS; prove offline/no network on both, never silently select a
  remote voice. Spoken lyrics help with rhythm and proofreading but are
  not a sung melody.
- Attach/play existing audio as a later managed asset type. Recording
  voice memos or dictation requires explicit microphone permission, visible
  recording indicators and deliberate save, local-only by default.
- Actual sung lyrics need a melody/pitch, timing/tempo, syllable mapping
  and suitable licensed voicebank/backend. OpenUtau demonstrates an
  independent singing-synthesis workflow; explore optional offline
  interchange (lyrics + MIDI/notes to a user-controlled tool, rendered
  audio imported back) in the Lab before considering any embedded engine.
  Do not ship unlicensed voices, auto-generate songs, assume language
  support, or require GPU/model downloads in the core application.
  Paid/cloud synthesis is optional future explicit consent, not part
  of the core, and must never transmit private writing by default.
- References: https://learn.microsoft.com/en-us/microsoft-edge/webview2/how-to/context-menus
  ; https://developer.mozilla.org/en-US/docs/Web/API/SpeechSynthesisVoice/localService
  ; https://v2.tauri.app/security/asset-protocol/
  ; https://openutau.com/Getting-Started/
  ; https://openutau.com/Voicebank-development/

#### Next live review checkpoint

Proceed with document safety on the same Windows Build02: save the
disposable editor page, make a second revision, observe revision history,
stage an earlier revision as a draft and save as a new revision, then
exercise a separate unsaved test draft across a normal close/relaunch
(after the protected status is confirmed). Create a verified backup
without overwriting existing backups. Check both saved content and the
recovered draft; do not use real documents or deliberately crash the app.
Record results before modifying the editor. Linux Build02 and remaining
organization/navigation and Command Centre review gates are still open.


### Live document-protection follow-up — Windows Alpha #116 (7 December 2026)

Reviewer screenshots show four retained saved revisions of the disposable
editor page, older content restored as a newer revision, unsaved text
marked draft protected before closing, and the draft recovered following
a normal application restart. The recovered page was subsequently saved.
The application reported a verified database backup in its app-private
backup directory. This confirms the exercised native Windows workflow;
independent opening/restoration of that particular backup, abrupt process
termination, power-loss tolerance and Linux Build02 remain unverified.
The open-page rail changed from seven entries before restart to one
after recovery: the page data was not reported lost. Architecture already
describes the rail as session-only.

#### Trust-first working-state preservation (product acceptance principle)

The reviewer requires preserving writing and settings on normal close even
without manual Save. Save commits a document revision; recovery is separate.
Treat durable recovery and explicit failure reporting as a first-class
acceptance gate, not a marketing guarantee of survival under every failure.

Current implementation has one independent recovery slot, serialized
generation-checked checkpoints and a 300 ms debounce; beforeunload warns
while a dirty draft is not confirmed. This normal restart test exercised
an acknowledged checkpoint, not immediate close after the final keystroke.
Require a reviewed native close coordination/flush handshake and latest
generation acknowledgement before normal close; on failure keep the
window usable and provide retry or explicit safe exit options. Never
claim protection until the exact latest state is durable. Avoid unbounded
write frequency, stale acknowledgements, silent rollback or overlapping
writes. Power/OS/disk failure can still lose uncommitted data; document
limits and test on disposable data. Preserve atomic saved revisions and
existing database guards, not a second document engine.

Plan separate bounded session metadata (open saved page IDs, active page,
mode, selection/caret and scroll position, Focus and relevant navigation
state) validated against existing pages, with draft recovery taking
precedence. Persist settings with observable failure handling (current
localStorage persistence catches failure without notifying the user).
Retain only necessary local metadata; do not acquire identities, tokens,
telemetry or additional file privileges. Review persistence/migration,
backup coverage, stale page IDs, privacy and failure tests before enabling
multi-draft operation. Do not weaken the existing single-draft switch
guard until independently safe multi-document recovery is implemented.

#### New editor finding — writing viewport jumps

Reviewer reports that the editor shifts up/down by about one line when
typing pauses, causing visual discomfort during longer writing. Prioritize
a stable viewport and caret in the next refinement build. Source inspection
suggests a plausible cause: the recovery status transitions from the longer
"securing draft" message to "draft protected" after the 300 ms checkpoint,
while the flex-wrapped metrics/footer can change height and the editor
consumes the remaining space. This is a hypothesis, not a reproduced
root cause. Instrument footer height, editor clientHeight, scrollTop and
caret position across idle/edit/checkpoint/acknowledgement transitions
in native Windows and Linux. Stabilize status geometry (including narrow
and enlarged-text layouts) without suppressing errors, recovery feedback,
or normal scrolling; distinguish old notices from current protection.
Test near document end, line-wrap boundaries, Focus, long notices,
repeated edits and resize, verifying the viewing position remains stable.

#### Next live review — discovery and organization

With the Windows editor and normal recovery checkpoints exercised, test
existing discovery and navigation before further application development.
Use saved disposable notes, create a region, assign two notebooks, check
region filtering and global search for a note outside the selected region,
and confirm that renaming a Jump destination or moving it between notebooks
does not break the stable link. Inspect one same-notebook local arc and
a cross-notebook Wormhole, follow a backlink, and verify pause/reduced
motion. Check Connections and return to the document without unexpected
edits. Workshop/Command Centre boundaries and Linux Build02 remain
subsequent review steps. The current build folders and backups remain
untouched. No new source code or storage changes in this review.


### Live Universe and region review — Windows Alpha #116 (8 December 2026)

Reviewer created a region, assigned two existing notebooks to it and left
the third notebook and loose page outside it. All-regions overview shows
the two grouped worlds, the unassigned world and loose comet; the selected
region in Explore correctly contains only its two member worlds. Existing
saved cross-notebook Wormhole remains visible from the unassigned source
to its destination inside the new region when viewing All regions.
Free-camera movement in Explore was exercised. Global search outside the
filter, local arc, Pause motion, return backlink and stable page rename/move
remain unverified in this live checkpoint.

#### Region lifecycle and Navigator refinement

- Reviewer accidentally misspelled a region and could not rename it;
  RegionCreator/RegionAssignment only expose creation and assignment.
  Add explicit region rename using the stable existing ID, validated name
  and atomic metadata update, preserving memberships, pages, history,
  links and recovery. Refresh both selectors and scene labels. Do not
  recreate/delete the region to correct a name. No destructive lifecycle
  operation requested.
- Compact the Navigator heading and redundant explanatory text; allow
  destination list and selected-page actions sufficient space, readable
  titles and one predictable vertical scroll surface rather than nested
  competing scrollers. Maintain accessible controls at all supported
  scaling levels, and preserve map area and notebook management.
  This extends the earlier right Navigator and left open-page rail findings.
- Inspect Jump routes is currently offered for every selected moon before
  saved-link metadata is read. The reviewer mistook that affordance for
  evidence of a link. Screenshot shows zero resolved outgoing links on
  the mistaken source; the correct source shows the actual Wormhole.
  Do not classify this as missing or broken saved-link data.
  Read bounded selected-page saved facts (not unsaved draft or every
  document unnecessarily), with loading/error/retry states and stale-result
  protection; show a count/inspect action for resolved routes, clear
  no-links status for an empty source, and distinguish unresolved links
  and off-screen destinations. Incoming backlinks are distinct.
- The current camera auto-focuses the selected world at zoom 2.05 unless
  a visible cross-world route warrants overview; adjacent worlds are
  consequently clipped in focus mode. Explore entry explicitly clears
  selected world, selected page and jumpSource, explaining why route
  inspection disappears when switching modes. Decouple selection and
  route inspection from free camera navigation, keep route source/targets
  visible when in frame, offer fit/overview and pan/zoom without silently
  altering selection or region membership. Preserve explicit region
  isolation, and list destinations outside the current visible sector/
  region without drawing misleading paths or moving documents.
  Verify camera changes do not mutate any saved data.

#### Next checkpoint

Connections: choose the existing saved source, verify outgoing route
and target backlink, traverse in both directions, open the centre page,
exercise catalogue search/filter and an unlinked page. Finish pending
local-arc and stable identity tests using disposable pages if needed;
then Workshop, read-only Command Centre and Linux Build02. Do not
modify implementation during the live review.


### Live Connections review — Windows Alpha #116 (8 December 2026)

Reviewer reports all seven Connections checks working and describes the
view as comfortable and valuable for choosing and inspecting relationships.
Screenshots show the original page with one outgoing route, destination
with one incoming backlink, return to source, opening the proper editor
page, notebook-scoped catalogue and an unlinked page with zero incoming
and outgoing connections. Text entry in the title filter is reported
working, not independently shown. The route map retains its relationship
semantics and supports traversal outside the catalogue's notebook filter.

#### Connections presentation proposal (review, not implementation)

Reviewer requests replacing the rectangular central document card with
something visually appealing and with depth. Proposed Connection Nexus:
a more prominent shaded celestial object with subtle elliptical orbital
rings, without a large enclosing rectangular card; readable selected
page title, notebook and word count below; explicit Open page action.
Use lightweight SVG/CSS and real directional incoming/outgoing paths
only, preserve empty states, keyboard navigation, contrast and enlarged
text/reduced-motion settings. Long titles must not be forced into the
circle; stack the route lanes responsively. Relabel confusing "Current
world" as selected page plus notebook context, since map selection is
not necessarily the editor's active page. Shared ConnectionRoutes view
also appears in the editor's backlinks panel; preserve compact usability.
Visual direction is a proposal for reviewer confirmation, not a code change.

#### Search — unify existing strengths, progressively disclose refinements

Reviewer wants words inside notes discoverable from Connections while
keeping search approachable for children, teenagers and casual users.
Current Connections search filters catalogue titles locally; Universe
search likewise finds destinations by names. Existing global Atlas
Discovery (Find / Ctrl+P) already invokes the local saved title/body
search, with notebook/loose-page filters, favourites, keyboard controls
and bounded highlighted excerpts for the first 12 results. Backend uses
parameterized literal substring matching of title/body with SQLite lower()
and a 100-result limit, prioritizing title matches then recent updates.
This is not a Unicode-complete full-text search or a live-draft index.

Propose a shared local search service across Find, Connections and
eventually Universe, keeping each surface's expected navigation behavior:
Connections centres a saved page, Universe locates it, global Find opens
the editor with an optional explicit jump to the matching passage. Basic
search is one plain-language field for title or contents with readable
highlighted excerpts and clear notebook context. Optional filters
(title/content, notebook/region where appropriate, favourites, exact
phrase and later modified-date or tags when supported) are progressively
disclosed, never required to search. No cloud indexing or collection.
Maintain selected-page context separate from filter and result selection;
handle stale asynchronous results, errors, empty matches, bounded
results, Unicode matching (including Afrikaans diacritics), Markdown
formatting, punctuation, draft-vs-saved semantics and escaped snippets.
Profile search performance on large local workspaces before considering
a derived/rebuildable SQLite full-text index; no new engine or schema
change during this review. Validate current global Find first using a
word found only in a saved body, open the result and compare its title
and excerpt. Then Workshop and Command Centre review, followed by Linux.


### Live Discovery and Workshop review — Windows Alpha #116 (8 December 2026)

Global Find successfully matched a word in a saved document body, showed
one result with a highlighted excerpt, and opened the correct page.
Screenshot confirms the Connections catalogue title filter also works.
The excerpt exposes raw Markdown/HTML span formatting around the match:
prefer safe, readable plain-text excerpts by default, preserving the
underlying source and correct match offsets. Keep an explicit source-text
option for technical users if useful. No unsafe HTML rendering.
Workshop shows the expected foundation preview with integration pending,
not a functional tool runner. No worker execution was attempted.

#### Workshop direction — recall and proposed presentation

The original architecture's catalogue comprises Workspace Health Check,
Dependency Inspector, Document Statistics, Heading Inspector, Reference
Validator, Whitespace Formatter, Heading Normaliser, Table of Contents
Generator, Document Snapshot and Document Restore. Workshop presents
trusted capabilities to the user; Command Centre reports mission receipts
and status as a distinct surface. The current Alpha offers no worker
execution. Retain the architecture's existing security/admission gates;
do not infer production readiness from isolated worker diagnostics.

Proposed UI: searchable compact tool catalogue, favourites/recent tools
where useful, categories for writing/study, creative work, technical
work, organization and protection, with optional working-profile filters
rather than separate engines. Show the selected tool's purpose, inputs,
scope, expected effect and permissions in an inspector; distinguish
available built-in tools from planned and locked worker-backed tools.
Start with read-only document statistics, heading/structure and reference
inspection and reuse existing editor/storage functions where appropriate.
Formatting and generation are explicit preview/diff then apply to a
protected draft, undoable; backup/restore must retain prior work and
use existing verified storage pathways. No arbitrary script imports,
shell, unrestricted filesystem, network transmission, or automatic
execution. New audio/image/asset tools remain later roadmap work.
The eventual worker workflow remains inspect, propose, preview, explicit
apply and undo; require native authorization, isolation, signed runtime
admission, bounded operation, cancellation and durable receipts before
exposing worker controls. Do not ship nonfunctional Run buttons.
This is a presentation proposal, not approval to implement worker access.

The owner explicitly approved the INKVELD slogan, recorded in the
architecture document. Next review: Command Centre (expected execution
disabled, read-only evidence, refresh and missing-ledger status), then
Linux Build02. Existing application code and data remain untouched.


### Live Command Centre review — Windows Alpha #116 (8 December 2026)

Reviewer screenshot shows Execution Disabled, Access Read only, Scope
Diagnostic evidence, and Mission Ledger reporting that no host ledger
has been created. Refresh control is visible; its interaction was not
explicitly reported or captured. No execution controls, document contents,
paths, identifiers or keys are visible. This confirms the expected Alpha
presentation, not independent runtime security or ledger execution proof.
Workshop and Command Centre remain intentionally non-executing.
Owner clarified that slogan emojis were illustrative; the official slogan
is Simplicity for everyone, and accompanying capability symbols must reflect
real available functions. Architecture updated accordingly.

Next: verify Linux Build02 archive integrity and launch in a compatible
Linux environment, preserve Build01 and existing backup/test workspace,
then exercise essential cross-platform checks. No source changes.


### Linux Build02 startup — Alpha #116 (8 December 2026)

Reviewer reassembled the three Linux archive parts and verified SHA-256
87a1a7a0b4bd549e57f263b57a60b8a89fe0373710d2c33fd5170116eeb88687.
ZIP test passed all four expected entries; extracted to an empty separate
Build02 without overwriting Build01. Executable SHA-256 matched
51a656cb2fc56149c296dd663dc4de7114d669e7fd1be02ecb51b7de9263419c.
The Ubuntu-built Linux binary launched on Arch Linux under WSLg as an
ordinary user and rendered the Gateway. Terminal reported Mesa/EGL DRI2
screen creation warnings and permission denied opening /dev/dri/card0.
These did not prevent the observed startup. Actual renderer/fallback and
performance remain unverified; do not change GPU device permissions,
run elevated or force renderer overrides just to suppress warnings.
See https://learn.microsoft.com/en-us/windows/wsl/tutorials/gui-apps
and https://github.com/microsoft/WSL/issues/12584 for WSL graphics context.
This is successful Arch/WSLg launch evidence, not bare-metal Linux or
all-distribution acceptance. Next check settings persistence, document
round trip and protected draft reopen, Universe/Connections and layout
responsiveness; preserve the existing Linux test workspace and backup.


### Linux editor review — selection/input blocker (8 December 2026)

Arch/WSLg reviewer entered Advanced workspace, found no saved pages in
the current Alpha store, created a disposable new draft, exercised Write,
Visual and Preview, inserted the default Markdown table using Format /
Insert, and moved a Visual paragraph block (UI reports block moved).
No saved-page round trip or undo/redo completion claimed. Screenshots show
the new draft was protected, with 84 words at the latest checkpoint.
Reviewer then selected a multi-line paragraph in Write and reported Format
would not open and afterwards other interactions were stuck in selection.
This blocks the remainder of Linux interactive review; no data-loss
conclusion yet. Earlier Format menu/table insertion worked in this session.
Existing Mesa/EGL diagnostics remain separate pending evidence.

Prioritize native Linux/WebKit selection and focus investigation for
Build03. Current Format trigger prevents default mousedown to preserve
textarea selection, then relies on click to capture the selection and open
the menu. Existing source-selection logic already accounts for GTK/WebKit
focus differences. Possible event delivery/focus/selection interaction,
not a proven cause. Reproduce with mouse and keyboard selections, single
word vs wrapped paragraph, after Visual block movement vs fresh Write,
and keyboard activation of Format. Instrument bounded event metadata only
(pointer/mouse up/down, click, selectionchange, focus/blur, Escape,
render transitions), never document text. Distinguish application event
failure, stuck pointer capture and WebView/WSLg freeze. Test a normal
close/reopen of acknowledged protected draft; no force-kill, discard or
GPU permission changes in this live review. Preserve all existing
formatting and selection behaviors on Windows; no speculative patch yet.

Reviewer additionally suggests making insertion tools discoverable alongside
Heading: consider a compact top-level Insert dropdown for headings H1–H6,
tables, links, symbols and other existing insertion commands, retaining
the existing Format / Insert pathways or shared command IDs. Future
table builder can accept header labels, rows and columns with validated
Markdown output rather than forcing manual editing of fixed placeholders.
This is a design refinement proposal, not a removal of current controls.


Linux follow-up: reviewer reports the application reloaded and is working
again. Exact recovery of the previously protected 84-word draft and
persistence of preferences have not yet been confirmed. Before attempting
a bounded selection reproduction, verify and save the disposable draft;
compare unselected, short keyboard-selected and wrapped paragraph Format
activation, stopping at the first repeated lockup. Do not repeatedly
trigger the issue or risk unsaved real data.


### Linux recovery and formatting follow-up (8 December 2026)

Reviewer confirms preferences persisted, the test page survived restart
and was saved, and Universe is operational. Screenshot shows 84 words,
same paragraph/table and a saved-local status, plus the loose-page comet
in Universe. This confirms the visible page and preference persistence;
the exact pre-close save/recovery sequence and byte-for-byte comparison
are not established. After restart, Format opens and selected-word
bold/underline and highlight/size are visible in Preview. Reviewer reports
intermittent Bold and some whole-paragraph operations not working; no
specific second lockup or complete mouse/keyboard reproduction provided.

Source-only baseline review in the local Alpha #116 checkout:
npm test reports 109 tests, 108 pass, zero failures, one real-browser
layout test skipped. An ad hoc read-only formatting matrix exercised
14 commands against ordinary word, paragraph, long soft-wrapped
paragraph, mixed style and multi-paragraph inputs. Ordinary and wrapped
paragraphs returned without rejection. All 17 supported explicit sizes,
five colours and four alignments accepted the ordinary paragraph.
This checks function results, not native UI event delivery or every
rendered effect. Bold, Italic and Strike reject a whole single paragraph
containing an existing smaller run of that same style with the explicit
complete-phrase guard in inlineMarkdown.ts. Reproduced independently of
OS. Underline/highlight/size/colour reject a selection across separate
ordinary paragraphs; alignment rejects multi-paragraph selection.
Those are current conservative structural limits, distinct from a
possible Linux focus/click fault. They do not prove the cause of the
reviewer's intermittent case.

Build03 formatting acceptance: audit every Text and Paragraph control,
insertion and Appearance settings, both native Write and Visual modes,
with mouse and keyboard selections (forward/reverse, word, partial
phrase, whole/wrapped paragraph and multi-block), mixed existing styles,
Unicode and code/link/table/list boundaries. For mixed same-style runs,
propose apply to unstyled text first, then toggle off when uniformly
styled, preserving unrelated inline styles and exact content; implement
safe range splitting rather than weakening parser checks. For multi-block
formatting define supported units explicitly; clear actionable feedback
for unsupported structures, no silent no-op or unintended edits.
Maintain selected range, stable viewport and reversible undo/redo,
validate rendered output and document round trip. Include keyboard
activation and mixed native pointer/focus reproduction; existing unit
tests do not establish native WebKit compatibility. Keep protection and
formatting goals separate; no implementation changes in review.


### Linux Connections and Universe route follow-up (8 December 2026)

After a normal close/reopen, screenshots confirm Linux-review-02 retains
84 words, the earlier Markdown formatting spans and table, and a saved-local
status. Connections opens correctly with one page and no routes. The reviewer
created a second disposable page with the same title, accidentally linked it
to itself in an ambiguous Jump link chooser, then renamed it Linux-review-03.
Connections correctly represented the self-reference as one incoming and one
outgoing route; no evidence of a resolver defect. The reviewer removed that
link, selected Linux-review-02 and saved. Screenshots then show two pages,
one route, Linux-review-03 with the outgoing Jump link to Linux-review-02,
and Linux-review-02 with one backlink from Linux-review-03. Both centre
selections and route direction are correct. Reviewer reports Connections
working correctly; this is not exhaustive Linux route acceptance.

Build03 usability proposal: keep duplicate titles possible (legitimate
repeated document headings and different notebooks); warn on duplicate title
within the same notebook or loose-page scope without blocking. Disambiguate
Jump link candidates with notebook context and modification date, identify
current page and exclude it by default; preserve intentionally existing
self-links and stable page identity across rename/move. Also fix singular
route/page count wording. No data migration or code changes in review.

Universe screenshot shows the two loose pages as comets, a mint dashed
Wormhole connecting them, and one saved destination in the inspector for
Linux-review-03. Reviewer approves its appearance. When selecting the Jump
link in Universe, reviewer reports the entire application becomes unresponsive
(all buttons stop working). This is a second reported full-input lockup in
Linux/WSLg Alpha #116, following the Write selection/Format incident, with a
different reported trigger. Whether the route selection, pointer/focus,
render loop, native WebView or WSLg compositor is responsible is unknown;
no crash or data-loss claim. Route traversal is blocked. Stop repeated
reproduction on Build02, use normal close/reopen only after saved state is
confirmed; capture whether keyboard/native close respond and exit status
if available. Record bounded input/focus/render diagnostics for Build03,
including Universe route selection from both inspector and map, motion
paused versus active, and comparison with Windows. Graphics warnings are
separate evidence, not a proven cause. Prioritize full-input stability and
draft protection before feature expansion. Command Centre and Linux backup
remain pending.


### Linux Build02 final checkpoint (8 December 2026)

After the Universe input lockup, reviewer confirms Escape and Tab did not
respond. The native window X closed the application normally, and relaunch
opened Gateway with Leon-Linux workspace name, Advanced mode and Horizon
preference retained. Subsequent screenshots show both saved disposable pages
in the catalogue and their one saved route in Connections. No visible loss
of those saved records; exact storage equivalence or unsaved-draft recovery
during this incident is not proven. Native window closure still working is
useful evidence, not proof that the fault is confined to WebKit.

Linux Command Centre screenshot shows Execution Disabled, Access Read only,
Scope Diagnostic evidence, and no host ledger created. No execution controls
or sensitive data shown. This verifies the intended presentation, not
independent runtime authorization or execution; Refresh result was not
explicitly confirmed. Page / Tools / Backup / Create backup then reported
Verified database backup in the app-private Linux backups directory, with a
new timestamped atlas.sqlite3. This is application-reported backup verification,
not an independently opened/restored database or proof of off-device backup.

Close Build02 live review with limitations: Windows and Arch/WSLg review
artifacts retained; no further deliberate lockup reproduction on #116.
Connections, visible document/route persistence, Universe comet/Wormhole
rendering, preferences and Command Centre presentation are evidenced on
Linux. Native route traversal and input stability remain blocked; mixed-style
paragraph limitations are confirmed by source-only checks. Source baseline
108 passed, 0 failed, 1 browser layout test skipped; not a fresh test run.
Other incomplete checklist items remain open, including full Linux notebook
route/navigation coverage, independent restore, and broader bare-metal Linux
acceptance. Build02 is a preserved development-review baseline, not a release
candidate or a stability pass.

Build03 — Stability, Trust and Editor Refinement: begin with evidence-led
investigation of both Linux input lockups and regression coverage on both
Windows and Linux, then protected draft/recovery and editor command behavior.
Do not infer a common root cause prematurely. Preserve all existing document
identity, settings, formatting, link semantics and verified storage pathways.
Defer new capability expansion and execution enablement until the existing
baseline is dependable. No application code changed in this closing review.


## Build03 — unified Windows + Linux delivery register (8 December 2026)

This register reconciles the full Build02 review above. These are shared
product requirements unless explicitly platform-specific. Review evidence is
not implementation evidence. Every item starts OPEN; mark it implemented
only with a commit and verified only with its test evidence. Do not silently
omit an item or treat a proposal as approved. Preserve Build01/02 artifacts,
the Alpha application identity, data and backups; use a separate Build03
artifact directory. Code remains on the existing consolidation path; no
worker execution/permissions changes.

### A. Blocking stability and trust (first implementation tranche)

- [ ] B03-01 Native input stability: investigate the Write wrapped-selection /
  Format and Universe comet Jump-route full-input lockups separately first;
  reproduce in disposable native review sessions, bounded local event/focus/
  render evidence without text, secrets or telemetry. Test pointer/keyboard,
  Escape/Tab, native window close, map/inspector route, motion paused/active,
  both Windows WebView2 and Linux WebKitGTK/WSLg. No graphics permission
  workaround or speculative common-cause claim.
- [ ] B03-02 Durable normal close: latest-generation checkpoint acknowledgement,
  native close coordination, observable retry/failure, no stale protected
  indicator or weakening of single-draft guard. Test last-keystroke close,
  pending writes, failures, restart and saved revision integrity.
- [ ] B03-03 Session restoration: bounded open saved page IDs, active page,
  mode, caret/selection, scroll, Focus and relevant navigation state;
  stale IDs validated, recovered draft takes priority; observable settings
  write failures. Multi-draft operation is gated on independently safe recovery.
- [ ] B03-04 Stable writing viewport and truthful status: prevent reported
  pause/checkpoint-induced vertical jump; inspect footer geometry, scroll and
  caret before fixing. Keep current unsaved/protected state authoritative,
  distinguish stale Saved locally notices; maintain footer below editor and
  usable Focus/scroll at narrow windows and enlarged text.

### B. Shared editor and usability refinements (Build03 delivery targets)

- [ ] B03-05 All existing text/paragraph/appearance and insertion commands:
  preserve current settings; correct mixed same-style Bold/Italic/Strike,
  extend safe supported multi-block Underline/Highlight/colour/size/alignment;
  precise feedback for unsupported syntax, accessible colour contrast/reset,
  safe markdown, Unicode, links/tables/lists/code boundaries, selection and
  viewport preservation, reversible undo/redo, Write/Visual/Preview parity.
- [ ] B03-06 Move Undo/Redo from Format/History into accessible top toolbar
  (including Focus); retain distinct saved revision history in Tools.
  Preserve Visual movement/duplication, checklist, outline, find/replace,
  native spellcheck, import/export and working paragraph controls.
- [ ] B03-07 Opt-in Write selection movement: configurable conflicting
  Ctrl+Shift+arrows profile with normal selection default, safe word/logical
  line semantics, Unicode and structured Markdown checks, single undoable
  action; no edit during composition/read-only/busy/no selection.
- [ ] B03-08 Native context menu and shortcut catalogue: preserve spelling and
  cut/copy/paste; investigate safe host-specific extensibility, alternatively
  app-owned context command menu; searchable shared command IDs, conflict
  detection, accessibility/reset and optional working profiles. New speech
  or attachment actions only when corresponding capability exists.
- [ ] B03-09 Responsive open-page rail and Universe Navigator: compact readable
  titles, full-title disclosure, clear save/undo guard, predictable single
  scrolling surface, destination actions, accessible zoom/text scaling.
- [ ] B03-10 Region rename: explicit atomic metadata-only rename using stable
  region ID; refresh selector and labels; retain all membership/pages/history.
- [ ] B03-11 Universe route clarity/camera: show accurate selected-page saved
  route counts and no-link/loading/error states with stale-result protection;
  distinguish unresolved/off-screen destinations and incoming backlinks;
  retain selected route across Explore/focus and free-camera movement, fit/
  overview and explicit region isolation. Preserve comets, moons, planets,
  local arcs and Wormholes; navigation never mutates saved documents.
- [ ] B03-12 Duplicate titles/Jump selector: allow legitimate duplicates,
  warn in same notebook/loose scope, show notebook and modification context,
  make current page explicit and exclude by default; preserve existing
  intentional self-links, stable IDs and rename/move links. Correct singular
  page/route count labels.
- [ ] B03-13 Discovery: shared local title/body search across Find/Connections,
  with Universe integration when safe, preserving each surface's action;
  readable escaped Markdown-free excerpts and accurate match offsets,
  approachable basic field, progressively disclosed filters, clear saved
  versus draft semantics, keyboard/Unicode/diacritics, bounded asynchronous
  results and error/empty states. Profile before adding a derived index.
  No cloud indexing. Existing global Find and catalogue filters remain.

### C. Reviewed design proposals — confirm presentation before coding

- [ ] B03-14 Compact Insert dropdown beside heading tools: reuse existing
  validated heading/table/link/symbol/insertion commands and IDs; keep
  discoverability and accessibility across screen sizes. A configurable table
  builder was proposed, not approved implementation.
- [ ] B03-15 Connection Nexus: replace rectangular centre presentation with
  a shaded celestial object and orbital detail, legible title/context/count/
  Open page, correct directional paths and responsive stacked lanes; preserve
  empty states, keyboard/contrast/reduced motion and compact backlinks view.
  Confirm look before implementation.
- [ ] B03-16 Workshop presentation: compact searchable categories, selected
  tool inspector, scope/effects and available/planned/locked states, optional
  profiles/favourites/recent; reuse real built-ins, clearly represent planned
  tools without nonfunctional Run buttons. Preserve disabled execution and
  Command Centre read-only diagnostic boundary. Confirm scope before coding.
- [ ] B03-17 Product identity: preserve approved slogan **Simplicity for
  everyone**; only use capability symbols representing real available
  functions. Review existing Alpha/product labels consistently without changing
  application ID or introducing data migration.

The proposals above remain visible in the Build03 register; they are not
permission to publish unfinished features or expand trust boundaries. If a
target is deferred for a stability-first candidate, record its reason and
next milestone explicitly in this register, not as a deletion.

### D. Preserved roadmap — deliberately outside stability build implementation

- Document types/templates/profiles, language-aware code as text, managed
  PNG/JPEG/WebP assets, PDF references, CSV/structured tables, drawing, other
  local file types and Office compatibility; explicit import, bounded
  immutable asset IDs/hashes, safe rendering, backup/export manifests and
  recovery. No broad filesystem or network permission.
- Local read-aloud feasibility (verified offline voices only), audio
  attachment/playback, opt-in recording/dictation, and lyrics/singing
  interchange as Lab research. No remote synthesis or microphone access
  merely because these were discussed.
- Notebook-wide linked export and document tool catalogue: statistics,
  heading/reference inspection, whitespace/heading normalization, TOC,
  snapshot/restore, workspace/dependency inspection. Reuse current built-ins;
  preview/apply/undo before mutating text. Worker integration is separately
  gated by architecture.md, signed runtime admission, native authorization,
  isolation, receipts and cancellation. No execution in Build03 by default.

### E. Build03 verification checklist

- [ ] Preserve Alpha #116 baseline and user data; verify commit provenance,
  run existing tests anew, record the skipped real-browser layout test
  explicitly and add targeted regression coverage. Native desktop tests are
  mandatory; browser/unit results do not prove WebKit/WebView2 stability.
- [ ] Windows and Linux: normal saved/unsaved round trips, latest-generation
  close/failure, revision restore as new revision, independent backup
  integrity/restore in disposable storage (never overwrite sole copy),
  import/export, PDF, preferences, Simple/Advanced, shortcut access,
  privacy messaging. Verify all editor modes, long/mixed/multiblock formatting,
  forward/reversed selections, paragraph operations, undo/redo, Focus,
  scrolling and supported scaling including 80/100/125/150/200%.
- [ ] Both platforms: discovery titles/body and readable excerpts, favourites,
  regions/notebooks/loose pages, stable page/region rename and moves, local arc,
  off-sector and unresolved route, cross-world Wormhole, actual backlink return,
  Connections, map camera and pause/reduced motion. Exercise Linux notebook
  routes, not only comets. Distinguish WSLg from bare-metal Linux coverage.
- [ ] Workshop/Command Centre presentation, Refresh and missing-ledger state;
  no execution, no permission broadening, no sensitive evidence. Existing
  recovery/identity/storage/native-security tests must still pass.
- [ ] Produce separate Windows and Linux verified Alpha artifacts only after
  candidate gates; include build provenance, hashes, remaining limitations
  and item IDs with status. No public release claim.

Start with B03-01 and B03-02 investigation/acceptance design and baseline
source checks. Existing Build02 is frozen as comparison evidence.

### B03-01A — opt-in input diagnostics candidate (8 December 2026)

Source baseline: consolidation branch at `3fcbcfa`, clean separate checkout.
Fresh frontend baseline: 108 passed, zero failed, one browser layout test
skipped; TypeScript and Vite build passed. Source inspection confirms Format
retains a cancelled mousedown and captures selection in its click handler;
Universe route travel sets selection/region/orbit and clears the route
inspector in a separate path. Neither alone establishes the lockup cause.
Tauri uses WebView2 on Windows and WebKitGTK on Linux; native testing of
both is required (https://v2.tauri.app/reference/webview-versions/ and
https://v2.tauri.app/develop/debug/linux-graphics/).

Candidate adds optional **Gateway / Privacy & security / Input stability
diagnostics** in Advanced mode. It is off by default; Start new trace
explicitly replaces the previous trace. Record only a fixed allowlist of
event names and elapsed monotonic milliseconds, latest 256 entries, in
local WebView storage. No document text, typed characters, identifiers,
selection offsets, paths, pointer coordinates, network, native permission
or database schema changes. Passive capture listeners track input/focus,
selection notifications and Escape/Tab/Enter; explicit Format and Universe
handler/queued/React-commit boundaries are recorded, plus one-second
heartbeat and at most one outstanding sampled frame callback. A frame
callback is not GPU presentation evidence. Critical markers checkpoint
immediately; regular batches flush periodically. Missing events can result
from a stall, unflushed writes, storage failure or scheduling. Recording
does not restart automatically and stops if leaving Advanced mode; previous
trace stays inspectable until clear or start-new. Storage failures are
visible. Instrumentation itself can influence timings; compare diagnostic
mode off and on before interpreting results.

Native review protocol (disposable saved pages only, separate diagnostic
Alpha artifact, never run against sole real work):

1. Enable trace, open Write, select a short phrase then a wrapped paragraph
   using mouse and keyboard, activate Format, note native keyboard and
   window response; stop at first repeated lockup. Close through native X
   if responsive, reopen and inspect existing trace before starting a new
   trace. Save/copy only the reviewed diagnostic output if desired.
2. In a separately started session trace, inspect a saved loose-page
   Wormhole, activate destination from inspector and map separately;
   compare motion paused and active only while safe. Same recovery rule.
3. Interpret last input/handler/queued/commit markers with heartbeat and
   frame evidence, compare Windows and Arch/WSLg. Lack of click after
   mousedown suggests event delivery; lack of a React commit after a
   queued update suggests render/scheduling or native obstruction, not
   definitive causality. Native process/cpu and compositor evidence may
   be required. Do not change GPU permissions or force repeated freezes.
4. Verify opt-in/off behavior, restart retention, clear, no sensitive
   content, and ordinary document/route regression tests. B03-01 remains
   OPEN until root cause and fix are verified in native review. The
   diagnostic candidate is not a finished Build03.

No implementation of the other registered targets or worker execution in
this diagnostic checkpoint.


### B03-01A — Linux native review checkpoint and usability refinements (8 December 2026)

Candidate: GitHub Actions Alpha #133, commit `9191552f3e3e4d0a948ad21d452fac24167a7d1a`.
User reconstructed the Linux artifact byte-for-byte (ZIP SHA-256
`2e3c0f1458bc2c57084fc2b7f91ababa4db12394f1d6bd927e35572223e315f1`),
launched in Arch/WSLg and retained preferences, both test pages and their
saved link. Windows candidate part02 download was pending at last report.

- Write-mode review with diagnostics enabled: single-word selection,
  Format open/close, font size, Bold, symbols, page colour, 589-character
  wrapped paragraph selection and Quote, and Preview all exercised without
  the original freeze. Retained trace spans 352993–428336 ms (75.343 s),
  with roughly one-second heartbeat and sampled frame callbacks, input
  and selection events, and a normal stop.
- Universe with motion enabled: inspected the existing
  Linux-review-03 → Linux-review-02 loose-page Wormhole; user confirmed
  camera travel and destination focus. Screenshots show connected comets
  before travel and selected destination afterward. No freeze reported.
  Retained trace spans 278448–388860 ms (110.412 s), with continuing
  heartbeat/frame callbacks, mouse/focus events, Escape at 374984 ms, and
  normal stop. Neither trace retained its earlier action-specific markers;
  neither proves native GPU presentation, permanent repair, or a common
  root cause. B03-01 remains OPEN, with provisional Linux passes; native
  Windows, diagnostics-off comparisons, map/inspector and notebook routes,
  and paused-motion coverage remain outstanding.

**B03-11 refinement — living Universe:** user requests subtly visible
visual movement each time they return. Existing implementation advances
the comet visit phase (1.15 radians per entry, bounded x/y drift of 8/6
scene units), animates slowly at 100 ms ticks, and pauses ticks on map
hover/focus, explicit pause or reduced motion. Moon phase currently uses
elapsed scene time only. Improve perceptibility and continuity without
randomizing the map: small bounded comet drift and moon orbital advance
on return, stable planet/region anchors, shared hit targets/route endpoints,
no metadata changes, no background animation when hidden; preserve
interaction pause and ensure explicit pause/reduced motion also suppress
entry-phase displacement. Verify across visits, motion toggles, keyboard
focus, camera and both platforms. This is a refinement, not a new feature
branch or a change to saved link identity.

**B03-07 / B03-08 refinement — useful shortcuts:** user reaffirms
Ctrl+Shift+arrow movement of the exact highlighted fragment, sentence or
paragraph, with Ctrl+Z retained for undo. Preserve conventional selection
by default through an opt-in movement profile. Proposed direction semantics:
left/right move the selection across neighboring word boundaries; up/down
move across logical lines or adjacent paragraph boundaries when safely
representable. Preserve selection, spacing, syntax and Unicode, with one
undoable edit per action and safe no-op at invalid boundaries. Do not
silently reinterpret wrapped screen lines or corrupt structured markup.
Review a compact navigation/creation/movement catalogue rather than a
large mandatory keymap: preserve Ctrl+S, Ctrl+P, Ctrl+F, Escape, Ctrl+Z,
Ctrl+Shift+Z and existing Write Ctrl+Y redo; consider Ctrl+N for creating a
page and a small, conflict-checked set of navigation bindings (proposals
only). Display actual implemented bindings from shared definitions,
context and availability, with reset/defaults and accessible controls.
No new commands may bypass draft guards or execute workers.

These refinements extend existing B03-07, B03-08 and B03-11; no existing
delivery item is removed, marked complete, or implemented by this record.


### B03-01A — Linux diagnostics-off follow-up and review refinements (8 December 2026)

User reports no crash or freeze with diagnostics off: Format opened/closed
five times; screenshots show 729-character wrapped selection, Bold/Underline,
appearance changes, Write/Visual/Preview, ten Find/replace-all replacements,
Visual block movement and duplication (264 to 394 words), and successful
Save. New notebook, page membership, region creation and notebook assignment
exercised. Screenshots show moon-to-loose-comet route in All regions before
and after notebook assignment, plus Connections reporting three pages/two
routes. In isolated region, the user reports inspecting the moon's external
Jump route shows nothing on the map. Do not infer a missing saved link.
Paused-motion travel, complete forward/backlink navigation, multiple-route
scale and Windows tests not explicitly established by this report.
Provisional Linux stability pass with diagnostics both on/off, not a
confirmed root-cause fix; B03-01 remains open.

**B03-04 / B03-06 / B03-09 — compact editor workspace:** user requests a
shallower top menu to maximize Write/Visual/Preview working area. At the
1366x768 review resolution, the editor starts around y=258 in ordinary
mode. Prefer two responsive toolbar rows rather than three where feasible;
group related Format (text, paragraph, appearance), Insert (headings,
tables, symbols, checklist, Jump link), navigation (outline, notebooks,
open pages), and Tools (revision history, backup, import/export, print)
actions without duplicating menus or losing functionality. Keep current
page/title, Save, Undo/Redo, mode switching, search and Focus accessible.
Hide irrelevant editing controls in Preview. Menu naming/layout is a
design proposal; measure editor area, viewport/scroll preservation,
keyboard accessibility and responsive reflow at 80–200% scaling, with
large controls and narrow windows. No forced tiny controls or clipped
commands. Retain the previously registered Insert-menu, stable viewport,
open-page rail and Focus-mode requirements.

**B03-02 / B03-06 — undo across successful saves:** user observed that
Format/History Undo and Redo became disabled immediately after saving.
Source confirms save() calls load(result), which calls resetBody() and
replaces editHistory with newHistory(). Separate successful save
acknowledgement from document load/history reset: retain bounded per-active
document editing undo/redo across saves, including a first save assigning
a stable ID; successful save updates the baseline/revision and recovery
state without removing existing edit history. Undo after save produces a
dirty recoverable draft relative to the latest saved revision; re-save
creates a new revision, not a destructive rewrite. Redo can return to the
saved baseline. Preserve no-op save guards, explicit discard semantics,
single-draft protection, optimistic locking and latest-generation durable
checkpoint handling. Distinguish in-session editing history from persistent
Tools/Revision history; no promise of undo-stack survival after close or
restart unless separately designed. Keep history scoped to the document,
not another page. Cover accidental duplicate/move/format/replace then
save, undo, redo, re-save, failed save, first save, document change, title
and body scope/behaviour, and checkpoint/recovery races. Current historical
revision restore stages a draft and does not overwrite saved history.

**B03-11 — hierarchical route visibility and density control:** when
isolating a region and inspecting a moon with a saved external route, a
route can vanish visually because Scene builds its endpoint map only
from currently rendered worlds/moons, and iterates those points, while
the selected-page route data can include out-of-scope destinations.
Actual saved edge remains intact. User requests selectable all-Universe
routes, region-internal links plus an indicator of outgoing links beyond
the region, and notebook-internal moon links plus external destination
indicators. Retain selected-page inspection. Proposed model:

- Routes Off / Selected page / Current scope (planet, region, or whole
  Universe based on focus) / All Universe. Route visibility independent
  of spatial focus; default low-clutter mode, explicit hide/disable.
- At planet scope, show directed local arcs for internal moon links and
  aggregate external routes by destination notebook/region or loose pages.
  At region scope show internal notebook/page routes and boundary markers
  with outgoing counts and accessible destination breakdown. At Universe
  scope allow all saved links, aggregated at region/notebook level when
  density/pagination requires; expand on demand. Retain distinct
  incoming/outgoing directions and direct page inspection; count semantics
  must be consistent with saved route graph (no double-counting, clarify
  unique directed routes vs destinations).
- Cross-boundary, off-sector and off-orbit destinations must not look
  like zero links. Explicit pointer/badge/inspector entry carries count and
  destinations; selecting it can broaden to All regions and fit the
  relevant endpoints (with an explicit return to prior scope), or travel
  directly to the target. Do not silently reset the user's chosen view on
  passive inspection. When both endpoints are visible, draw the actual
  directional route; otherwise show truthful continuation indicator. Keep
  unresolved links separate, same-scope self-link handling and stable IDs.
- Scale for hundreds of pages with bounded visible render budget, grouped
  routes and progressive expansion; no exhaustive simultaneous per-edge
  animation or unbounded document reads. Reuse saved Connections graph
  facts, refresh/invalidation after save, rename and move, stale/error
  protection, no camera-induced file mutation, respect reduced motion.
- Test no links/one/multiple, several targets outside region, within
  notebook, across notebooks and regions, comet-to-moon and vice versa,
  same sector/off-sector and orbit pagination, cycles, duplicate titles,
  incoming/outgoing counts, toggle off and high-density fixtures on
  Windows and Linux. Test graph counts against Connections, then ensure
  route travel/focus and return preserve state.

These extend the existing delivery register and prior living-Universe
and shortcut refinements. All features remain pending implementation;
no earlier items are removed or marked complete.

### B03-17 — frictionless productivity design principle (8 December 2026)

Owner proposed complementary product messaging during Linux testing:
- "Frictionless productivity, too quick with that mouse? Your mistakes become Inkvelds responsibility."
- "StoneVeld's INKVELD, handles the responsibilities for frictionless productivity. Focus is Your domain."

Retain these as owner-authored branding candidates, not a replacement for
the already approved **Simplicity for everyone** slogan. Suggested concise
supporting line for later review: **Frictionless productivity. Focus is
your domain.** Translate the principle into recoverable edits, undo across
saves, clear checkpoints, safe revision recovery, and reduced UI friction.
Do not promise recovery from every possible mistake, an absolute data-loss
guarantee, or unavailable functions. No branding/UI change in this record.


### B03-01A — Windows #133 native review checkpoint (8 December 2026)

Windows archive reconstructed from part01 plus two smaller part02 chunks;
user reported matching SHA-256
`72e49f782939e9c2f74923ab3af7b6a2f403b9822ca3412e02d42a6fbd3874c8`.
Native startup and retained workspace preferences, seven pages, three
notebooks and one region evidenced by screenshots. Format panel activity,
saved page editing, navigation, Universe rendering and an existing
notebook-to-notebook Wormhole displayed; no freeze explicitly reported
in this submission, but trace, diagnostics-off comparison and complete
travel test are still pending.

**B03-05 regression evidence:** selection in Editor-review-02 shows
sequential paragraph-format commands stacking numbered/list/heading/
quote/checklist prefixes (e.g. `1. - ## > - [ ] - …`) and repeated
underline/highlight wrappers. Source formatMarkdown.ts only toggles the
exact current command prefix (otherwise prepending it); it does not
convert an existing incompatible block type. fontSize.ts decoration
toggle detects an existing mark only at its exact span/content boundaries;
nested or mixed marks can defeat that check. Distinct compatible inline
styles (Bold plus Italic etc.) may legitimately coexist; repeated
identical marks and incompatible block-prefix accumulation must be
prevented. Define uniform-selection toggle, mixed-selection apply
without redundant wrappers, mutually exclusive block conversions with
intentional structured nesting preserved; reject unsafe Markdown
rather than corrupt it. Add repeated combinations, nested selections,
reversed ranges and native Write/Visual/Preview round-trip regressions.

**B03-11 / B03-12 directionality evidence:** saved Editor-review-02
(loose comet) contains a link to Research-Note-Lab02 (Research Lab moon),
footer shows one jump link. Target Page's Saved page connections shows
one backlink from Editor-review-02 and zero outgoing links; Universe
target inspector shows zero outgoing destinations, consistent with
an incoming-only edge. This is not evidence of data loss. Select source
comet and inspect outgoing route in All regions (refresh if necessary),
then travel and inspect the target's backlink. Separately verify
actual map visibility at source and target, and record any missing route
despite confirmed saved graph data. Existing B03-11 scoped visibility
requirement includes displaying incoming backlinks separately and
off-sector/out-of-scope indicators. No confirmation yet that source
comet route is displayed or travelled successfully on Windows #133.

No code changes or completion claims in this review record.


### B03-01A — Windows source-route verification and Explore evidence (8 December 2026)

Reviewer confirmed Editor-review-02 loose comet's saved outgoing
Wormhole to Research-Note-Lab02 moon is visible from All regions.
The earlier zero outgoing destinations at the target was correct, not
lost data. Explore removes the selected route visibly (screenshots:
selected comet and route before Explore, unselected Navigator and no
route after Explore). Source confirms Explore entry clears selected,
selectedPage and jumpSource; the page route request is then disabled.
This is a deterministic UI state/visibility issue, not a native freeze.

Retained Windows trace 545001–630724 ms (85.723 s) contains periodic
heartbeat/frame callbacks, route request 562576 → resolved 562593
(17 ms), travel enter/queued 581657 → selection committed 581659
(2 ms), second request 584201 → resolved 584377 (176 ms), subsequent
input/focus and normal stop. These timings describe event boundaries,
not full camera animation or GPU presentation. No apparent sustained
stall in this retained interval; older formatting-specific events are
not retained. Native Windows stability provisional, diagnostics-off
comparison still outstanding; B03-01 stays OPEN. No common root cause
for the earlier Linux freezes established.

B03-11 explicit acceptance: entering/exiting Explore or panning/zooming
must not clear an actively inspected route, current source or selected
destination merely because the camera changes. Separate camera mode
from selection and route display state; route remains visible when
endpoints render, with accessible direction/count markers for
off-screen/sector/orbit/region endpoints, and an explicit hide/clear
action. Preserve focus/route state through camera-mode changes even
for dense multi-region/notebook/planet workspaces; explicit navigation
and scope changes have deliberate, tested semantics. Use existing
hierarchical route display/density-control refinement; do not introduce
a second graph data model or unbounded animation. Add regression test
for route selected → Explore → pan/zoom → return to focus and for
explicit hide, stale route refresh, and cross-region traversal.
