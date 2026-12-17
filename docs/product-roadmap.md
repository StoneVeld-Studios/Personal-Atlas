# INKVELD — Product roadmap

2026-12-17 | Approved directions and proposed technical details; not a release schedule. Build05 reliability work takes precedence. Preserve all historical review records.

## 4. Approved design backlog — preserve all, do not force into one build

### A. Trust, recovery and Sanctuary

- Sanctuary: comprehensible recovery experience for a child, musician, developer and other users; friendly language with optional technical details. The Guardian, workspace Reconstruction, and department-level repair/recovery are approved concepts. Distinguish inspect, repair and restore; non-destructive by default. Repair should not silently reset user data or unrelated settings. Use verified backups and explicit review before destructive operations. Simplicity for everyone.
- Compact revision-history cards, separate inspect/restore actions, subtle/reversed gradients with colored labels. Preserve original recovery safeguards and revision history.

### B. Workspace and editor

- Distinct compact INKVELD command menu; pinned tools; collapsible navigation separate from Focus; stable status bar; improve right-click/context behavior and accessibility. Keep exact previously approved menu design from original review rather than reconstructing it from guesses.
- Three editing experiences: Write (source), Visual (live rendered editing), Preview (read-only presentation). Visual editing should not silently lose unsupported content; preserve source on switching modes.
- Hierarchical Outline with legible nested headings and navigation; table builder with rows, columns, headings and intuitive editing; avoid a full spreadsheet feature creep.
- Search controls: whole-word and case-sensitive toggle; previous/next and match count; safe replacement confirmation. Preserve current draft/revision guarantees.
- Broader document feature requests: hyphenation, page/section breaks, footnotes, bookmarks, signature (distinguish visible signature from cryptographic signing), bullets/numbering, paragraph line spacing, borders, character text color, pen, eraser and page background color. Determine format support, layout vs editor preferences, and drawing architecture individually. Do not claim all formats preserve all features.
- Lyrics/poetry line breaks must be retained in Visual, Preview and print; verify exported representations and document-level vs global preferences.

### C. File freedom and HTML

- Files menu: Save As…, New from file, Import, Duplicate page, Export. Save As writes an external representation without changing original internal document identity or revision history. Distinguish internal Save from external Save As and duplicate operations.
- User chooses filename, location, compatible format, optional date/time stamp before or after name, with preview and cross-platform sanitized filename. No silent overwrite; user must explicitly confirm collisions. Keep original display title distinct from filesystem-safe filename. Advanced options optional.
- Support formats in staged tiers: Markdown, TXT, HTML, PDF and editable office formats where conversion quality permits; programming/web (.html/.css/.jsx/.tsx), config/system/data/publishing extensions where content is actually appropriate. Extension alone is not conversion. Clearly describe limitations, unsupported elements and metadata loss before export; do not silently strip content. Existing native print-to-PDF is not a dedicated export engine.
- HTML/web capabilities approved: useful to web designers while keeping ordinary document viewing safe; isolate any active HTML/code preview from workspace storage and privileged desktop APIs, network off by default for untrusted previews, no automatic script execution on import. Preserve exact earlier HTML design from original review.

### D. Universe and Connections

- Keep current Connection Nexus mechanics, not another Universe. Redesign rectangular Backlinks/Jump links plates as soft oil-pastel nebula-inspired boards: warm amber, rose, terracotta, muted sage/olive, cream; NO BLUE for nebula palette. Maintain readable text, keyboard targets, high contrast, reduced-motion support and clear empty states. Preserve selected central page identity and directional semantics.
- Improve Fit Routes, wormhole visibility, selection persistence when switching Overview/Explore and navigation across orbit boundaries. Keep camera movement separate from file moves. Do not confuse visual routes with saved links.

### E. Discovery and Veld Notes

- Quick Capture generates a default editable, initially selected title; Veld Note naming with optional date/time and Gateway preferences. User example `Veld-Note | 26~12~17`; pipe may be used internally but not in Windows filenames. Keep export naming safe, allow distinct note IDs and handle repeated timestamps without overwriting.
- Preserve search, notebook/favourites filters, snippets and keyboard control. Safe draft switching must not lose unsaved work; results currently index saved pages only and should be labeled clearly.

### F. Future departments and identity

- Music Department: first-class songwriter/composer workspace; lyrics, melody, arrangement, recording, listening and creative history. Protect creative assets and preserve line breaks. Scope separately from Build05 reliability fixes.
- Script Army: Boot Camp qualification/testing, Space Station registration/deployment; modular workers with human-readable role descriptions and appropriate South African fauna names. Proposed additional names: Jakkals, Horingsman slang (exact local species/name unresolved), Mossie, Akkedis, veld rabbit/hare (species unresolved). See design-identity.md for the founding worker role register; newer five roles are proposed. Stable machine identifiers distinct from display names. Least privilege, validation, dry runs, action logs and bounded execution.
- Application sounds: short, optional, playful symphonic/comedic cues for meaningful completion, failure or long-running operations; no constant sound, no dependence on audio alone, volume/mute and accessibility preferences. Use original/licensed assets; do not block work on sound.
- Quick Guides and Help icon: short, controlled task demonstrations, discoverable context-sensitive help after application behavior stabilizes. Do not record final tutorials against a moving UI.
- Product validation: separate market research and small diverse usability pilot (school-age users with guardian consent where appropriate, writers, musicians, developers, older adults). No assumption of demand from internal testing. Collect minimal, consented feedback; no hidden telemetry.

## Additional product contracts

- Sanctuary Recovery Timeline: inspect earlier workspace states, preview before restoration, recover individual pages or a separate workspace. Portable `.inkbackup` proposed: manifest/checksums, revisions, drafts, relationships, media and scripts; exclude credentials and session tokens; imported scripts inactive until requalified. Independently accessible recovery entry point; deterministic Guardian must not depend on optional worker runtime. Department recovery stages: inspect, restart where supported, repair, reset settings with consent, reconstruct. Log operations; verify and retain original. No silent repair of user content.
- Guardian navigation: Save and continue; Keep working; Return to Discovery. Do not offer switching with multiple unsaved drafts until durable per-document recovery exists. Failed save stops navigation.
- Universe: optional Observatory/Focus mode, transparent floating controls, Explore remains active, keyboard direction navigation, motion slightly more visible with reduced-motion and pause settings, long-path comet movement; scalable orbital density for hundreds of moons, reveal linked endpoints and frame routes. Pictures/media use real document relationships. Create Series with numbered naming, bulk notebook assignment, independent copies of qualified scripts (new identity and requalification where necessary). No decorative fake worker activity.
- Workshop: Page-based script editing, Space Station linked to Boot Camp, notebook-bound workers, actual satellite/ship mission status only. Retain read-only Alpha boundary. Worker roles and technical identifiers separate. Existing admission and permission gates unchanged.
- Music: equal department, lyric/songwriting, composer tools, Listening Room, human recording, instrumental playback and optional licensed singing research; per-page lyric line preservation, audio takes and non-destructive EQ. No voice synthesis claim or automatic microphone access. See historical live review for candidate libraries and consent/licensing gates.
- Web Designer: typed HTML/CSS/JS documents in Page/Workshop, isolated preview, desktop/tablet/mobile sizes, assets and export. No privileged API or network access from untrusted preview; active JS off until explicitly approved and isolated. Deployment explicit authorization.
- File Studio: internal Save updates revisions; proposed Save As creates independent copy (explicit internal duplicate or external copy choice); Export converts to external formats. Formats by clientele: Markdown/TXT, DOCX/ODT/RTF/PDF/EPUB, HTML/CSS/JS/TS/Python/JSON/YAML/shell/PowerShell, ChordPro/ABC/MusicXML/MIDI/WAV, PNG/JPG/SVG/WebP. Only offer verified encoders and compatible types; preview naming, dates before/after, numbering, collision safety, destination picker and format-loss warning. Conversion candidates not selected.
- Market Intelligence before public beta: research competitors and community feedback, diverse age/profession pilot, consent, no hidden telemetry; test practical tasks and accessibility. Demand not established.
