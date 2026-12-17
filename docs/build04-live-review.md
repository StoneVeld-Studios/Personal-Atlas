# INKVELD Build04 — Live Phase 2 review

Date: 2026-12-15
Candidate: Windows Alpha #141, source 9bba590c04bab5fffe9526f99e8039602e5cb85b
Scope: observed live results and proposed refinements; not release acceptance.
Preserve existing data. Test changes in a dedicated page only.

## Preflight and initial observations

- CI: Windows 34 native tests and 169 frontend tests passed (one skipped); Linux 36 native and 170 frontend tests passed. Windows startup smoke test passed.
- Reviewer reports reconstructed ZIP checksum and extracted executable checksum passed. Existing Alpha database copied to a separate local backup and its hash matched. WebView preferences were not included in the database backup.
- Gateway opened successfully. Reviewer saw a brief startup screen flash; no dedicated branded introduction was observed. INKVELD / GENESIS and Simplicity for everyone visible at Gateway, INKVELD visible in workspace header. About Atlas label remains.
- Writing & editing settings show line numbers, current-line highlighting, line differences and configurable toolbar. Nested scrollbars observed; consider collapsible command customization.
- Previous editing session restored Research-Note-Lab02 in Write view, with existing content and one backlink visible. Horizon shows seven pages, three notebooks, one loose page, nickname Leon-Reviewer and a favourite. Universe shows the existing Stoneveld-related region grouping and three notebooks. These are visual confirmations, not exhaustive database or preference comparisons.

## Proposed refinement — Universe Focus Mode

Reviewer requests optional fullscreen/expanded Universe, especially for large workspaces, inspired by Torn City's non-obstructive right-hand map controls. Proposed floating icon rail with tooltips, contextual inspector, search, region and route controls, camera, motion and always-accessible exit. Preserve camera, selection, scope and route state across expansion. Escape and keyboard access; reduced-motion support. No implementation during current live review. Exact design and zoom-dependent detail remain proposals.

## WP-01 — Trust & Recovery

- New dedicated page titled Build04-Trust-Test created; screenshot shows zero words, unsaved changes and draft protected. This confirms the visible recovery status only, not successful recovery after restart.
- Next: save known baseline, edit, save again, undo across save and redo; then normal close with unsaved test content and reopen. No destructive recovery or forced termination against existing user data.

### WP-01 Test 03 — Save and undo (live Windows)

- Screenshots show baseline 001 saved, subsequent 002 saved, and undo returning to intermediate text 00 with dirty/protected status. Reviewer reports Ctrl+Z works perfectly. Later screenshot shows 001 saved in Focus mode; precise redo sequence was not independently confirmed. Do not mark redo fully verified yet.
- Focus mode and Visual rendering observed; both headings and paragraphs render, and the editor remains accessible. No freeze reported in this sequence.
- UX observation: status footer repeats “Saved locally” after save, and retains a previous “Saved locally” notice beside “Unsaved changes · draft protected” after undo. Consolidate current save state and transient messages so protection status is unambiguous.
- Reviewer requests consistent mouse-over descriptions for buttons and options, especially for learners aged ten and older. Proposed shared tooltip descriptions for icon and text controls, plain-language purpose and shortcut where applicable, keyboard-focus access, accessible names, and disabled-state explanation. Avoid hover-only essential instructions and obstructive overlays. Record as refinement, not a change to this candidate.
- Next: use the dedicated test page, establish a clean saved baseline, append a unique unsaved recovery marker, close normally promptly and relaunch to verify exact draft recovery. Check saved revision remains distinct.

### WP-01 Test 04 — Normal shutdown recovery (PASS, live Windows Write mode)

- Reviewer confirms normal close and relaunch without manually saving the appended checkpoint 003 paragraph. Before/after screenshots show the same title, baseline 001 and all three recovery lines (34 words).
- After relaunch the footer displays Unsaved changes · draft protected and Recovered unsaved edits; Save page remains enabled. Recovery did not silently mark the draft as saved.
- Text tone, active test page and both open tabs retained. Focus mode returned to standard workspace (known limitation).
- Normal close/reopen with an already protected Write draft verified. Exact timing relative to debounce, closing while composing, immediate close before draft protection, forced termination and Visual-mode close remain unverified. Saved revision content still needs direct history inspection.
- Next: save recovered content, inspect revision history without restoring an old revision, and test explicit undo/redo of a single edit.

### WP-01 Test 05 — Revision history inspection (partial live pass)

- Recovered checkpoint 003 saved as revision 4. Tools > Revision history lists revisions 1–4, with 4 marked current. Reviewer selected revision 3; Preview displays baseline 001 without checkpoint 003, footer states “Revision 3 loaded as a draft. Save page to restore it as a new revision.” Save enabled and unsaved/draft protected status displayed. This establishes prior revision retrieval and staged restoration; current revision integrity after discarding the staged draft remains to be verified.
- Revision history access is disabled while the historical draft is dirty, with instruction to save or undo. Reviewer requests shorter vertical revision rows with necessary title/date/details revealed on selection. Proposed compact row (revision number, current indicator, timestamp), on-demand metadata and a clearly labelled read-only inspection versus stage/restore action. Keep history and recovery semantics intact; no silent restoration.
- Highlight colour selector: reviewer approves existing colour names, requests elegant translucent full-row colour swatches fading from left to right behind labels, rather than dots. Proposed subtle gradient tint with accessible text contrast, neutral remove-highlight action, keyboard navigation and visible focus. Native select rendering may not support gradient option styling consistently; a local accessible custom picker is a design candidate, not an implementation during Build04 review.
- Next: discard ONLY the staged historical draft from Build04-Trust-Test and verify revision 4/checkpoint 003 returns, with no new revision created. Then proceed to remaining recovery and backup tests.

- Refinement approval: reviewer approves compact expandable revision rows and gradient highlight menu concept, with revised gradient direction. Keep the left label area predominantly normal menu background; render label in its named highlight colour, then increase translucent colour intensity toward the right edge. Preserve contrast, keyboard access and neutral removal action. Consider consistent reuse for colour selectors. Design direction only; no code changes during live review.
- Reviewer reached discard confirmation for staged Revision 3. Instructed to confirm Yes, undo changes on the dedicated test page and verify checkpoint 003 returns and Revision 4 remains current. Result pending.

### WP-01 Test 05 — Completed: staged revision discard (PASS)

- Reviewer confirmed discard of staged Revision 3. Screenshot shows original saved checkpoint 003 content (34 words), Save disabled and footer Saved locally / Unsaved edits discarded. Reopened history shows Revision 4 still current and revisions 1–4 retained, with no additional revision created. Historical draft retrieval and discard preserve current saved work in this live test.
- Reviewer explicitly approves reversed gradient highlight palette and compact expandable revision history design. Retain as next-cycle refinements.
- Next test: application-generated backup via Tools > Backup, using existing clean saved test document; inspect reported output. Do not overwrite live storage or perform a restore into it. Explicit redo and Visual-mode close/recovery remain outstanding.

### WP-01 Test 06 — Application-generated backup (reported success)

- Windows screenshot shows verified database backup under the Alpha application data backups directory, with saved checkpoint 003 still visible and Save disabled. Application reports success; independent inspection of this particular backup file remains pending. Native CI restoration tests already passed using synthetic databases. No live restore attempted.
- Files panel currently offers Import Markdown and Export Markdown. Reviewer requests additional file extensions appropriate for a programmable editor and proposes Save As. Design candidate: retain ordinary Save as internal revision commit; separate Save As / Export for explicit external copies, selectable format and filename/destination, with clear distinction between literal source and format conversion. Consider native page duplication separately. Plain text, Markdown and source-code extensions first; structured data validation and document/rendered exports only with explicit appropriate semantics. No script execution, hidden extension conversion or silent overwrite. Exact format catalogue and layout await reviewer approval.

## Product direction proposals — music, file interoperability and Script Army (reviewer requested)

- Reviewer approves Files / Save As design and proposed extension catalogue. Keep internal revision saves distinct from external copies and rendered exports. Add songwriters and composers as equal users, with music-specific formats (ChordPro, ABC, MIDI, MusicXML, WAV and supported audio imports) according to actual parsers/encoders, not filename renaming alone.
- Reviewer requests Music as an equal department: write lyrics, develop songs, sing/record or listen, and consider equalizer options. Proposed Music Studio links an existing lyric page/revision to a composition (sections, notes/chords, tempo, arrangement) and managed audio takes/renders. Retain original text, ownership and history. Define durable IDs, typed links, optional media assets with size limits, checksums, explicit import/export, backup/restore and safe deletion before implementing. No migration or new capability during Build04 live review.
- Local-first research: ChordPro (https://www.chordpro.org/), ABC/abcjs (https://docs.abcjs.net/), Tone.js (https://tonejs.github.io/), Web Audio filters (https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API), MediaRecorder, native Rust CPAL/Rodio. Candidates only; test Windows WebView2 and Linux WebKit, offline bundled assets, audio formats, performance and licensing. Lyrics alone do not specify singing pitch or timing. Prioritize human recording and instrumental playback; optional synthetic sung demo via reviewed OpenUtau/voicebank or DiffSinger integration only after separate approval, licenses, consent, resource and confinement gates. No mandatory AI or cloud service. Do not treat speech synthesis as singing. No automatic microphone access or background capture. Preserve source audio separately from non-destructive mix settings.
- Command Centre screenshot confirms visible Execution Disabled, Access Read only, no host ledger yet; no actual mission requested or executed. Existing atlas_core registry and Cause Kernel allow only workspace-health inspection; existing supervised worker, broker, isolation/runtime admission and ledger foundations have CI evidence, but no native worker invocation command in Alpha. Do not claim arbitrary script execution or swarm readiness.
- Reviewer proposes Script Army / BootCamp and genuine Universe integration, with global header search in annotated sketch. Proposed architecture: Workshop discovers tools; BootCamp validates a candidate's manifest, pinned package, permissions, bounded test fixtures and platform evidence; Command Centre manages explicit user-approved missions; Cause Kernel/host decides and issues bounded grants; isolated workers return typed outputs/receipts; user reviews proposals before any apply via normal revision mechanism. First native bridge restricted to existing workspace-health operation, independently reviewed. Later bounded queue/dependency graph, cancellation and resource budgets; no autonomous permission expansion or self-recruitment.
- Universe visualization must derive from real typed entities and links (existing notebook/page, song/composition/take, registered worker/mission receipts). Music and technical work are views of the same data, not independent duplicate universes. Suggested optional mission overlays for actual status only, no decorative simulated jobs or invented workers. Exact celestial mappings and navigation names are proposals. Global search should reuse Discovery with type filters, not a second search index.
- All additions are roadmap/architecture proposals. Complete current Build04 testing before implementation; no new dependencies, worker permissions or application code changed. Music department, Save As, BootCamp and mission overlays need scoped design/acceptance gates.
