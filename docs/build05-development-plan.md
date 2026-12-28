# INKVELD — Build05 development plan

2026-12-17 | Planning proposal; no implementation begun. Source baseline `inkveld-build04-baseline` (`9bba590c`). Documentation checkpoint `d2fac85`. Retain existing architecture, readiness register and live review. Historical IDs remain unchanged; D01–D13 are planning aliases. Priorities and package order are proposed engineering choices, not user-approved release scope.

## 3. Defect and refinement register

Severity: P0 data/security/release blocker; P1 important functional or workflow problem; P2 usability/polish. Priorities below are proposed, not previously approved severity assignments.

| ID | Priority | Finding | Acceptance target |
|---|---|---|---|
| D01 | P1 | Editor vertical movement restrictions | Move selected words/logical lines/paragraphs intuitively across blank lines, preserving whitespace, Markdown structure and selection; undo/redo in one operation. No arbitrary partial-token corruption. |
| D02 | P1 | Editor bounces when status changes | Fixed-height non-wrapping or reserved status area; no writing viewport resize or scroll displacement during edit/save/status transition. |
| D03 | P1 | Change markers inconsistent/confusing | Define baseline, unsaved vs saved state, additions/modifications/deletions, accessible distinct colors and legend; verify save/undo/reopen with repeated lines. |
| D04 | P1 | Customize panel crowded | Fixed checkbox/icon/text/control layout; no broken words or clipping; panels remain usable at minimum supported window sizes and scaling. |
| D05 | P1 | Universe wormhole missing | Resolve selected route by stable page ID; handle endpoints outside scene explicitly; Fit Routes frames both endpoints where supported, otherwise offers explicit travel; never invent links. |
| D06 | P1 | Discovery result overlaps/scrolling | Result cards allocate required height, internal scroll, persistent header and usable keyboard focus; no text overlap. |
| D07 | P1 | Unsaved-draft switching friction | Replace dead-end notice with safe, explicit Save and continue / Keep working / Return to Discovery decisions; failed save blocks navigation. Multi-document drafts require durable per-document storage and tests before offering keep-and-switch. |
| D08 | P2 | Gateway gear distorted | Consistent SVG viewBox/size/stroke and alignment; inspect icon implementation; verify at 90/100% and other supported scales. |
| D09 | P2 | Duplicate highlight controls | Keep preferred color dropdown, remove redundant icon from default toolbar without losing supported functions. |
| D10 | P2 | Top controls consume writing area | Compact INKVELD command menu and pinned controls; responsive wrapping/overflow; independent collapsible sidebar and focus behavior. |
| D11 | P2 | Replace All resets scroll/caret | Preserve position where feasible or provide explicit first replacement navigation. User accepts current behavior temporarily. |
| D12 | P1 | Visual editing not sufficiently live | Inspect source and previously raised clipboard concerns; live rendered editing with safe source round trips, no silent formatting loss. |
| D13 | P2 | Export path/name not user controlled | Save As with native location picker, meaningful name, extension selection, safe overwrite handling and clear success/failure. |

| D14 | P1 | Discovery exact-match navigation missing | Open correct page, scroll to matching location, transient highlight, no document modification; test Write/Visual/Preview. |
| D15 | P2 | Menus overlap and nested scroll | One active menu where appropriate; stable headers, independent scrolling and responsive controls. |

## 5. Proposed Build05 execution sequence

IDs below are new Build05 planning identifiers, not replacements for historical WP-01/WP-02.

| Package | Scope | Exit gate |
|---|---|---|
| B05-00 | Preserve baseline and reconcile ledger | Match local source/build manifest to archive; verified hashes; clean or explicitly documented working tree; isolated backup recovery; original review reconciled. |
| B05-01 | Trust & draft continuity | No loss across page switching, search, capture, restart or failed saves; recovery/schema regression; design safe Sanctuary/Guardian interfaces without destructive actions by default. |
| B05-02 | Stable workspace shell | Status no bounce; Customize and Discovery layout fixed; gear, sidebar, compact command menu and preferred highlight control; test scaling/focus/keyboard. |
| B05-03 | Editor mechanics | Movement across blank lines, accurate line markers, formatting/undo, outline and search; protect source. |
| B05-04 | Visual editing and tables | Define source model and lossless round-trip limits; build incremental live editing and configurable table interface; protect Markdown/HTML. May require a later build if risk is high. |
| B05-05 | Universe & Connection Nexus | Route endpoint resolution and Fit Routes; nebula boards; route count/backlink/rename/move regressions. |
| B05-06 | Discovery, Veld Notes and Save As | Default note naming, safe destination and format handling, filters/search, import/export verification. Start with proven formats; extend only after capability tests. |
| B05-07 | Windows/Linux release qualification | All applicable automated suites plus desktop acceptance on both platforms; package hashes, migration/rollback, independent recovery, documented residual issues. |

Future packages: full Sanctuary reconstruction/department recovery beyond foundational safeguards, broader publishing formats and page-layout tools, HTML authoring enhancements, Script Army, Music, sound and Quick Guides. This staging is a proposal, not a reversal of approved scope. Move any item forward only when its dependencies and acceptance tests are satisfied.

## 6. Mandatory regression matrix

- Storage: current workspace backup; integrity check; FK check; logical content comparison; draft and revision recovery; failure cases on disposable copies only; migration from Build04; backup compatibility and rollback plan.
- Editing: save/undo/redo, mixed formatting, multi-line selection, blank-line movement, source/visual/preview round trip, Unicode, repeated lines, line markers before/after save, layout stability with frequent status changes.
- Navigation: keyboard search, active drafts, duplicates, stable IDs, rename, notebook reassignment, links/backlinks, removal and route counts, off-scene routes and Fit Routes.
- Files: export to user-selected location, filename sanitation/reserved names, collision/cancel, non-ASCII and large files, correct format and external reopen, import independent identity, failure leaves original untouched.
- UI/accessibility: supported window widths, 90%/100% and larger text scale, screen reader labels, keyboard access, reduced motion, contrast, no accidental color-only states.
- Platform: Windows and Linux native builds, existing test suite, build checks, native permissions; WSL graphics observations separated from native Linux failures. No network requirement for local work.
- Security: untrusted Markdown/HTML, no privileged execution from content; narrow native capabilities; user consent for repair/export/signing actions.

## Gate B05-00 and execution discipline

- Preserve the annotated source tag, existing history and all historical backups. Review branch and exact staged paths; do not use `git add .`, destructive cleanup or force push. Local `.bak.*` and `node_modules.incomplete/` are not source changes. Keep them archived and exclude locally after review.
- Commit documentation alone before application changes. Create a dedicated Build05 branch after review. For each package: inspect source, reproduce, add regression test, implement smallest change, run relevant suites, review diff, commit and record result; no auto-merge or release.
- Preserve `za.co.stoneveldstudios.inkveld-alpha` data identity. No worker execution or new permissions without separate approval. No real workspace data in public GitHub/CI. Existing advisory, CSP, native close, dependency and cross-platform gates remain binding.
- B05-01 first: protected navigation and failure-path tests. Sanctuary independent recovery entry point is architecture work, not a promise of immediate department restart. Full restore only into disposable workspace until independently validated.
- Existing successful CI #141 is evidence for baseline, not new changes. Build05 requires fresh CI and native desktop review. Prior browser test skip and other limitations remain visible.

## 2026-12-28 — Build05 live file workflow review (Test 007)

Environment: user-reviewed Arch Linux under WSL with Windows Explorer, 1366 × 768 desktop; latest sidebar/Split View controls visible. Observations, not completed fixes:

| ID | Proposed priority | Finding | Acceptance target |
|---|---|---|---|
| D16 | P1 | Dragging an external text/script file from Windows Explorer into INKVELD did not import it. Cross-host drag/drop support is not established. | Explicit, safe drop target; support permitted file types where host integration permits; reject unsupported content without changing the draft; protect unsaved work via Guardian. Test Windows native, Linux native and WSL separately. |
| D17 | P1 | Linux file chooser appears taller than the available WSL desktop; top controls are clipped and Windows Downloads was not reachable through the visible chooser. Root cause unconfirmed. | Native file picker fits work area, all controls reachable by keyboard/mouse, path entry works, cancel is safe. Test 1366 × 768 and scaled displays; distinguish WSL/GTK integration from INKVELD layout and native Windows behavior. |
| D18 | P1 | Import currently accepts UTF-8 .md/.markdown only (confirmed in source); direct .txt/.js import unavailable. Source fidelity is not yet verified. | Add explicit supported plain-text/source formats; never execute imported scripts. Preserve text and define encoding/BOM/line-ending guarantees; compare original and exported bytes, and separately test clipboard fidelity, large source, save/reopen and error paths. |

B05-06 candidate scope: D16–D18. File test remains incomplete: import, copy and export integrity not yet established. Keep current application behavior unchanged until next development phase; use disposable copies only. No private test material, receipts, scripts or screenshots committed.

### Test 007 follow-up — format fidelity program (28 December 2026)

User moved a disposable script copy to a less crowded Windows folder, changed the extension from .txt to .md and successfully imported it in the WSL editor. The source header/indentation were visually intact, and the status bar showed line 2,117. The chooser clipping and direct .txt rejection remain confirmed; byte fidelity, clipboard, save/reopen and export are not yet verified. No private source is committed.

User preference: test formats individually, using small non-sensitive controlled fixtures created in Notepad++ where appropriate. For structured office formats use a suitable office application or standards-compliant fixture generator; renaming text does not produce a real office file. Suggested acceptance sequence (proposed engineering scope, not a promise of support):

1. Plain text: .txt, .md/.markdown; Unicode, UTF-8/BOM, LF/CRLF, tabs, empty lines, trailing spaces, final newline. Document unsupported encodings clearly.
2. Source and configuration: .js/.ts, .py, .sh, .ps1, .html/.css, .json, .yaml/.yml; inert import, no execution; syntax presentation must not change underlying source.
3. Delimited data: .csv/.tsv; quoted delimiters, quotes, line breaks, empty cells, leading zeroes. Distinguish raw source preservation from table editing.
4. Rich documents: .rtf, .docx, .odt; assess text/styles, headings, images, lists, tables, page layout and embedded content separately. Clearly disclose unsupported elements; retain the original file; avoid silently destructive round trips.
5. Spreadsheets and presentations: .xlsx/.ods, .pptx/.odp; separate document-type implementations and capability checks for formulas, layout, charts and media. Do not treat as plain-text formats.
6. PDF: viewing/text extraction and export are different from editable lossless import; preserve original and clearly identify limitations.

Per format: create known fixture, record format/encoding and SHA-256, test import, editor presentation, clipboard where applicable, save/reopen and export; compare bytes for unchanged raw text and logical/visual fidelity for structured formats. Record actual outcomes per Windows/Linux/WSL; never count a visually correct prefix as full verification. Gate format support on explicit pass criteria; no code changes in this checkpoint.

### Test 007 — clipboard result, 28 December 2026

PASS (normalized text fidelity): on Arch WSL, imported the disposable UTF-8 script as .md, copied the complete Write-mode text into Windows Notepad++, and saved as a separate .txt. Notepad++ displayed 2,117 lines and CRLF/UTF-8. User ran a byte comparison and a comparison after replacing CRLF with LF: exact byte match false; normalized content match true. This verifies that the tested script's text, including whitespace other than CRLF/LF representation, survived this clipboard workflow. Does not verify exact-byte export, original encoding preservation, other formats, or save/reopen integrity. Direct .txt/.js import, drag/drop and chooser clipping remain pending. No private fixture content committed.
