# FoldShelf roadmap

Review baseline is v0.4.1 at e06c8cf. Milestones below are proposed. Keep files in place, clipboard capture explicit and storage local.

## v0.4.2 — Protect saved work

1. **Implemented — pin recovery.** Unsupported versions and damaged pin or shelf records block shelf writes. Valid records remain browsable for known formats. A byte-for-byte recovery copy sits beside shelf.json when possible. Tests cover failed edits, migration and backup retries. Device verification remains pending.
2. **Implemented — recoverable shelf removal.** Before moving snippets, FoldShelf saves an encrypted recovery record. The shelf file rename commits the deletion. On restart, an existing shelf triggers rollback and a removed shelf keeps the moves to Personal. Recovery verifies both stores before clearing the record. Missing or inconsistent data blocks editing until recovery can finish.
3. **Implemented — shortcut conflicts.** A failed registration shows a startup warning with menu bar or system tray instructions. Tests cover false returns, exceptions and tray access. A macOS native reservation still returned success from Electron. The warning and menu callback passed with a simulated failure. Verify actual shortcut delivery on both platforms.

## v0.5 — Make everyday use reliable

- Move synchronous path checks in pin, reveal and drag preparation off the main thread where possible. Test a disconnected share and 100 dropped paths. The shelf must remain responsive and report skipped items.
- Offer relinking for moved files. Preserve shelf, order and customization, reject duplicates and leave originals untouched on cancel.
- Run tests/renderer-smoke.cjs in CI with a declared Playwright dependency and portable browser lookup. Cover keyboard navigation, search, editing and failure notices. Add a lint command and run it on pull requests.

## v1.0 — Ship verified desktop builds

- Start device checks with v0.4.1. Record OS and device, then repeat on each release candidate. Verify clean launch, restart, storage unlock, drag both ways with disposable files, picker focus, tray, shortcut conflicts, display removal and scaling on Windows x64 and Apple silicon.
- Sign both packages and notarize macOS. Verify signatures on clean machines, match tag to package version and publish checksums from the tested commit. Document upgrade and rollback using backed-up profiles.
- Defer sync, automatic clipboard history and additional architectures until user demand and privacy requirements are clear.
