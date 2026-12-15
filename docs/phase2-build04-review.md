# INKVELD — Phase 2 / Build04 readiness register

Date: 2026-12-15
Branch: feature/consolidation-001-cause-kernel
Purpose: internal Windows review candidate only. Not a release or security certification.
Prior review: docs/alpha-review.md (retain its original findings and acceptance criteria).

## Implemented checkpoints

| Checkpoint | Commit | Scope |
|---|---|---|
| 01 | 6f805d3 | Trust/recovery and Explore preservation |
| 02 | 4e08df8 | Paragraph formatting |
| 03 | 388fa08 | Selection movement |
| 04 | 6705ce0 | Compact editor toolbar |
| 05 | a36ec9f | Shared command registry and pins |
| 06 | 24e9f1c | Persistent font families and highlights |
| 07 | 412e19c | Optional logical line margin |
| 08 | f5f4051 | Selection tools; native context menu retained |
| 09 | 854b73b | Current-line tint |
| 10 | 86dbbeb | Revision-aware session restoration |
| 11 | 7e72f7d | Native close handshake (native test pending) |
| 12 | 01ee98c | Route scope and source return |
| 13 | 71b64d7 | Visibility and incoming backlinks |
| 14 | 62295c1 | Orbital clock and route framing |
| 15 | 773d3f2 | Region rename and page identity safeguards (native test pending) |
| 16 | 2749667 | Discovery paging and excerpts |
| 17 | a999764 | Nexus, read-only Workshop, visible branding |

Core work packages are implemented in part; none is declared fully accepted
until its applicable review criteria have passed. No production release,
AI integration or worker execution is authorized by this register.

## Security review

Threat boundary: untrusted Markdown, accidental loss, stale editor state,
local data access and dependency/build integrity. A compromised OS or code
running as the same desktop user is not isolated by this application.

- Native commands are explicitly registered and scoped to main; no remote
  capability or shell/filesystem/network plugin grants.
- Markdown HTML and external destinations are inert; local links resolve
  against saved page IDs. Keep imports bounded and UTF-8 validated.
- Existing fixed parameterized SQL, revision/generation checks, durable
  backup verification, bounded mission ledger and independent draft retained.
- New security checkpoint: exact protected save request comparison within
  the SQLite immediate transaction; reject mismatch without clearing recovery.
  Added Rust test; source guard passed, native execution pending.
- CSP adds base-uri 'none' and form-action 'none'; regression guards check
  local-only capability, restricted script and connect sources, Alpha identity.
  Native WebView enforcement must still be verified.
- npm audit --package-lock-only --ignore-scripts completed 2026-12-15:
  0 reported known vulnerabilities (all severities); not a complete audit.
  No dependency upgrades performed. Recheck candidate lockfile in CI.
- Rust lockfile resolved on 2026-12-15 in an isolated Cargo home after fetching
  generic-array. Prior development lock versions retained; six additional
  package/version entries for existing sha2 0.10.9. Locked Tauri 2.13.0,
  tauri-build 2.8.0, rusqlite 0.42.0, serde 1.0.229, tempfile 3.27.0.
  Remaining Linux archives retrieved and verified against Cargo.lock.
  OSV querybatch scan on 2026-12-15 queried all 423 registry package/version
  entries (https://api.osv.dev/v1/querybatch). Initial results: serde_json
  1.0.154 (RUSTSEC-2026-0649, -0650, -0659) and chrono 0.4.45
  (RUSTSEC-2026-0543). Cargo updated serde_json to 1.0.157; no other package
  versions changed. Resolver also changed cssparser-macros 0.7.1's syn
  dependency from 3.0.10 to 2.0.119; both syn versions remain locked.
  Updated lock SHA-256: 30994ba0c5edf0e02591a42a6f9e9aa0bf3ec8d2814559ddf466362c0c5f7a5d.
  Rescan: only chrono's unmaintained warning remains. No patched chrono
  version identified; Linux metadata shows indirect use via serde_with
  3.25.0. Track upstream replacement; do not treat warning as cleared.
  Locked offline Linux metadata resolution passed (294 package entries).
  This is dependency resolution and an advisory scan, not compilation,
  a full cargo-audit report or proof of runtime safety. Native tests and
  Windows dependency/build verification remain mandatory in CI.
- No encryption at rest is claimed. SQLite, revisions, recovery, exports
  and backups contain readable private content. Recommend ordinary-user
  OS permissions and full-disk encryption, separate protected backup.
  Do not silently alter existing directory ACLs or introduce key management.
- Source/build logs and screenshots should contain synthetic test data only.
  Keep trace logging opt-in; no document text or private identifiers in
  diagnostics. Do not upload live user databases to GitHub or CI.
- Keep signing, authenticated update mechanism and worker admission separate
  release gates. No signing keys or credentials added. SHA-256 verifies
  artifact integrity against a trusted digest, not publisher authenticity.

## Build04 gates (not yet passed)

1. Reconcile pending changes and review the entire Phase 2 diff. Confirm
   exact baseline and remote branch. CI now restricts Alpha review candidate
   packaging to Windows while retaining both platforms' native tests. Existing
   worker test artifacts are unchanged. Native test and Tauri build use --locked.
   npm audit gates high/critical findings. Candidate includes review register and
   dependency lockfile SHA-256 digests.
2. Lockfile resolved; finish dependency downloads and cargo test including storage,
   generation mismatch, rename, backup and migration tests. Verify the
   close handshake compiles and no runtime IPC/CSP regression occurs.
3. Complete frontend suite and browser layout check; browser unavailable
   locally so one test remains skipped. Investigate production bundle warning
   (main >500 kB) without raising warning threshold to conceal it.
4. Preserve original app-data identity (za.co.stoneveldstudios.inkveld-alpha).
   Build candidate with existing isolated Alpha configuration, exact commit,
   Windows-only review artifact and SHA-256. Do not reset user storage.
5. Fresh synthetic test workspace: malicious HTML/remote resource preview,
   ambiguous links, native right-click, permission rejection, import/export,
   first save and revision save, save failure, stale draft, recovery retry,
   normal close immediately after typing (Write and Visual), reopening,
   duplicate names, region rename, backup copy integrity and restore into
   a disposable separate directory. Do not overwrite a live database.
6. Existing-data compatibility: preserve all pages, notebooks, revisions,
   regions, favourites and drafts. Back up before Build04 tests.
7. UI review: text scales 80–200%, keyboard/focus, toolbar density, format
   stability, session restoration, caret/line gutter alignment with wrap off,
   Universe route scopes/return/fit/pause, Discovery pagination, Nexus,
   read-only Workshop and Command Centre. Record reproducible failures.
8. Review all residual limitations below; no public distribution until
   native verification and review acceptance. No claim of production security.

## Residual limitations and review candidates

- One recovery slot; simultaneous application instances can conflict.
  Generation compare rejects stale writes; single-instance enforcement and
  per-session recovery design require separate review. Forced exit/power loss
  can lose edits not yet checkpointed. Close handshake native test pending.
- Session viewport only for clean saved Write revisions; Focus restoration
  incomplete. Native close delivery during startup/failure and IME must be tested.
- Line numbers, change indicators and caret tint no-wrap only; saved line
  changes session-local, not persistent revision history. Native alignment open.
- Context tools Write-only; native right-click preserved. Modified shortcut
  compatibility, selection handling, paragraph and formatting edge cases open.
- Connection visibility uses 80-route drawing cap; All Universe reports
  off-scene connections instead of fictional endpoints. Single-hop return,
  live geometry/performance and motion pause persistence open.
- Duplicate title confirmation for new/renamed documents, not moves;
  self-link picker exclusion; legacy filename links can become ambiguous.
- Discovery first 100 native results (ASCII case fold); excerpts saved source,
  not rendered plain text or unsaved drafts. Connections catalogue body search
  and notebook refinements remain open. No extra search engine added.
- Nexus static CSS art; live visual acceptance pending. Workshop three
  read-only inspections; remaining tools planned/locked. No script execution.
- Native title/package identifiers unchanged; visible INKVELD branding only.
- Remaining B03 register criteria, live Windows testing, GitHub synchronization,
  Rust audit and verified artifact packaging remain pending.

## CI verification — 2026-12-15, run 49565837602 (#140)

Source commit: 8451ae9519fb0eb5c5b8b7937e54619e2c0d6d53.
Linux frontend audit, compilation and regression tests passed. Native Rust
tests passed: 36 passed, 0 failed. Includes exact protected save payload,
close-generation confirmation, region rename validation and restoration
of history, notebook/region membership and recovery into separate test
databases. This establishes native storage behaviour on Linux, not the
live WebView shutdown handshake or Windows runtime behaviour.

Windows worker, desktop host, NTFS permission, authenticated Python
runtime and npm audit steps passed. Frontend typecheck failed (TS1192,
TS1149): extensionless imports of EditorMargin.tsx and editorMargin.ts
are ambiguous on a case-insensitive filesystem. Rename the component file
to LineMargin.tsx, preserve its implementation and update the import.
Add a case-folded TypeScript module-stem uniqueness regression test.
Local TypeScript check and frontend regression passed after the fix
(169 passed, one browser test skipped). Windows CI must rerun against the
new commit; no Build04 executable was produced by run #140.
