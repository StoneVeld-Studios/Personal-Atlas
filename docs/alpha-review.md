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
