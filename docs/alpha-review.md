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
