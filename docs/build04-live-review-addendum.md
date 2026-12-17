# Build04 live review — continuation (2026-12-17)

Preserve the preceding 70-line historical review unchanged. This continuation reconciles later Windows observations; it is not release acceptance. Candidate source `9bba590c04bab5fffe9526f99e8039602e5cb85b`, CI #141. The earlier review records matching ZIP/executable checksums. The original source is tagged `inkveld-build04-baseline`; historical review committed at `d2fac85`. Local preservation archive completed and verified by the reviewer before tag creation. Do not confuse the development archive with a user database backup.

## 2. Evidence ledger

PASS means a demonstrated behavior in the tested scope, not full cross-platform certification. PARTIAL means a limitation or missing verification remains. PROPOSED means no implementation claim. The review is reconstructed from available conversation evidence and prior context; reconcile exact historical test IDs and detailed decisions with the original local review before declaring it complete.

| ID | Area | Result | Evidence / limitation |
|---|---|---|---|
| R01 | WP-01 Trust & Recovery | PASS | Independent recovery lab: original and recovered integrity PASS; logical database match PASS; 0 FK violations. 18 documents, 45 revisions, 13 document_notebooks, 1 draft_recovery, 2 notebook_regions, 4 notebooks, 1 region. Named checkpoints and unsaved-edit recovery found. Live workspace untouched. |
| R02 | Startup/session/preferences | PASS | Restart restored editing session, toolbar configuration and lyrics line-break preference. |
| R03 | Text movement | PARTIAL | Left/right word movement works; vertical movement works under complete logical-line constraints. Blank-line-separated paragraphs remain a usability limitation. |
| R04 | Line display | PARTIAL | Line numbers and current caret highlight work with wrap off. Wrapped-line support not demonstrated. |
| R05 | Saved/unsaved line markers | PARTIAL | Some marks disappear or change on saving; subsequent changes not consistently clear; colors insufficiently distinguishable. Exact intended saved-history semantics and source defect require inspection. |
| R06 | Formatting | PASS | Word bold, multi-line paragraph bold, italic and green highlight rendered in Preview; source showed formatting markup. Broad mixed-block formatting/undo cases still need regression coverage. |
| R07 | Find and Replace | PASS | Word and phrase matches; case-sensitive literal matching; next navigation and single replace work; Ctrl+Z/Ctrl+Y reported working. Replace All required confirmation and reported 3 replacements; all three changed together. Reviewer subsequently reported all three changed together during the bulk undo/redo verification; retain regression coverage. |
| R08 | Outline | PASS | 12 headings including nested levels; navigation works in Write and Preview; renamed heading appeared before and after saving. Approved hierarchical display improvement. |
| R09 | Tables | PARTIAL | Default template inserts 2 columns/1 data row; manually expanded 3-column/3-row table renders correctly. No configurable builder yet demonstrated. |
| R10 | Presets/customization | PARTIAL | Toolbar changes and restart persistence demonstrated. Customize panel checkbox alignment, wrapped labels and overflow defects. |
| R11 | Focus mode | PASS | Enters/exits and restores workspace. Independent collapsible sidebar requested. |
| R12 | Lyrics/poetry | PASS | Preserve line breaks setting gives distinct lines in Visual/Preview and print preview; restart retains preference. Plain Markdown round trip preserves source lines. |
| R13 | Printing | PARTIAL | Native print dialog, page settings and lyric layout visible; physical print and resulting PDF file not independently verified in supplied screenshots. |
| R14 | Markdown export/import | PASS | Export created file in internal exports directory; external editor opened content; native import picker created separate page, preserving headings/lyrics/source lines. No destination picker on export. |
| R15 | Duplicate titles/identity | PASS | Duplicate warning offers same title or change title; two pages remain independent (53 vs 66 words). Renamed second page retains ID #22. |
| R16 | Links/Backlinks | PASS | Source #21 links to target #22 even when visible label differs; renaming and notebook reassignment preserved identity. Connection Nexus shows incoming/outgoing metadata. |
| R17 | Universe rendering | PARTIAL | Source comet and target moon recognized in inspector; route marked beyond scene, in-current-scene 0; wormhole not visible. No evidence of broken stored link; scene/endpoint rendering requires inspection. Fit routes and selection of either endpoint did not resolve the missing wormhole. |
| R18 | Connection Nexus | PASS | 22 pages; 7 routes before removal, 6 after; selected target has two incoming and one remaining outgoing link, removed Moon-Test-001 backlink becomes zero, Moon-Test-002 remains linked. User reported six checks passed. |
| R19 | Discovery | PARTIAL | Title/content search, case-insensitive phrase, match snippets/line numbers, keyboard selection/open after save, notebook filters and reset work. Four-result layout overlaps; header scrolls out of view. Deep match navigation identified line 17 but did not scroll or highlight inside the editor. Existing unsaved-draft guard blocks navigation intentionally; better workflow approved. |
| R20 | Quick Capture | PASS | New page #23 created, saved and found by verification 001 on line 5. Default generated Veld Note title approved as enhancement. |
| R21 | Favourites | PASS | Starred page included, unstarred page excluded under active filter, clearing filters restores result, document preserved. |

## Additional evidence and limits

- WP-01: historical revision staged and discarded without changing current revision; checkpoints 005, 006 and 007 recovered, including immediate normal close and direct Visual-mode close. Gateway default Write view correctly restored; Focus restoration remains optional enhancement. Independent recovery used a read-only backup and separate SQLite destination. All six content markers found; no application-level restore of that reconstructed workspace, forced termination or power-loss test is claimed.
- CON-001–005: outgoing/incoming navigation, external relationships under notebook filtering, two incoming and two outgoing links, selective removal and restart (reviewer reported 6/6). 22 documents and 6 routes retained at restart. Clear global Connections search was not explicitly shown. UNI-ROUTE-001 remains open.
- SEARCH-001–006: global title/content, keyboard navigation, protected navigation, filters and Quick Capture verified; deep content navigation partial. DISC-FAV-001 positive and negative favourite filtering passed. Capture created page #23; no result-count claim beyond tested fixtures.
- No actual printer/PDF file, arbitrary script execution, music playback/recording, public distribution, hostile-content runtime testing or full Linux desktop acceptance is claimed by this continuation. Retain all earlier readiness/security gates, dependency advisories and residual limitations in `phase2-build04-review.md` and `alpha-review.md`.
- Approved designs are requirements for planning, not evidence of implementation. See `build05-development-plan.md`, `product-roadmap.md`, `design-identity.md`.
