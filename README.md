# FoldShelf 0.4.2
An original desktop corner shelf inspired by the idea of folding a desktop corner. macOS and Windows share the same Electron codebase. It is a prototype, not an App Store or Microsoft Store publication.

Click or drag the folded corner inward or press **Ctrl/Command + Shift + Space**. Drop a file or folder into the shelf (or use the + and folder buttons). Search pins, open them, reveal them in the file manager, move a pin up, or unpin it. Unpinning removes only a saved reference, never the file. Use the gear to select a corner or quit; tray icon can move to another display. Drag a pin by its name or icon into Finder, Explorer or a compatible application using the native OS drag operation. The destination and OS decide whether an operation copies or moves the original, just like a drag from a file manager; test with disposable files first. The optional auto-fold setting collapses the shelf after switching apps, without interrupting native file pickers. Existing v0.1 and v0.2 pin data is migrated into Personal without losing paths or preferences. The app keeps only local path references in its per-user application data. It does not upload files, watch folders, copy originals, or set itself to launch at login.

## v0.4.2 recovery and shortcuts

- Damaged or unsupported shelf data opens read-only. For known formats, you can browse valid pins. FoldShelf attempts to keep an exact copy named `shelf.json.recovery-…` beside the original in the application data folder.
- Removing a shelf with snippets creates a temporary encrypted recovery record. If interrupted, restart with secure storage available. Keep `shelf.json`, `clips.encrypted.json` and `clips.encrypted.json.removal` together until recovery finishes.
- If another app has the shortcut, use the folded corner or choose **Open / close shelf** from the menu bar or system tray. Restart FoldShelf to retry registration.

## v0.4.1 reference-inspired visual redesign

The white rounded window has external pastel index tabs, a glossy vector artwork header with the search and filters inside it, compact content controls, and expandable clipboard cards. No new data access or clipboard behavior was added.

## v0.4 Clipboard and visual refresh

- Colorful vertical shelf tabs, Paper/Night themes, four geometric header backdrops, and a type filter. Global search finds both saved file references and snippets by name, text, or tag.
- Click **Clips** then **Read clipboard** to read the text currently on the clipboard into a review form. Click Save snippet to keep it. Or use Write snippet to type/paste manually. No background clipboard polling, capture on startup, automatic paste, or tracking of other apps. Reading/canceling does not save.
- Saved text, URLs, email strings, hex colors and code are displayed as plain text, never evaluated or fetched. Copy a whole snippet or an individual line. Clip titles, tags, and shelf selection are editable; removing a clip never modifies its original document or clipboard.
- The snippet database is separately protected at rest using Electron safeStorage (macOS Keychain or Windows DPAPI). Saving is unavailable if the OS encryption provider is unavailable. A locked/corrupt encrypted file is not overwritten. This is not a password vault: avoid saving credentials or sensitive work data. Ordinary file path references remain local JSON, as in earlier releases.
- In Settings, optionally enable **Shortcut opens near cursor**. Ctrl/Command + Shift + Space then opens near the pointer within its monitor work area; closing returns to the desktop corner.
- Physical Mac/Windows device testing is still required for secure-storage unlock, native drag-and-drop, actual file thumbnails, window positioning and memory measurements. Not notarized.

## Workspace organizer (v0.3)

- Personal, Work, Projects shelves are ready to use; create, rename and customize up to 20 shelves.
- The top search box always searches all shelves, including by shelf name and file path.
- Drag the six-dot handle to reorder a pin before another pin, or onto a different shelf tab to move its reference. Use the pin's name or icon for native desktop drag-out instead. The handle can also be clicked to move a pin up within its shelf. Pin customization also provides a keyboard-accessible destination selector.
- Recent shows pins opened or revealed through FoldShelf, locally ordered by last use. It is not a scan of system activity.
- Images use OS thumbnail generation where supported, and other files use OS icons; choose a custom icon and color instead if desired. Shelf icons and colors are customizable. Previews are generated locally only for pinned items, with a bounded in-memory cache and no upload.
- Removing a custom shelf moves its pins back to Personal; no original file is deleted. The Personal shelf cannot be removed.
- Native drag-out, actual OS thumbnails, auto-fold and hardware performance still require a real Mac/Windows device test.

## Run from source (macOS or Windows)
Install Node.js 24 LTS, extract this folder, then in the project directory:

```sh
npm ci
npm test
npm start
```

On Windows, PowerShell or Command Prompt can run these commands. macOS packaging may require a local build and Gatekeeper approval before distribution; no notarization or signing claims are made. On both platforms, verify the corner and tray, native file/folder dialogs, drag-and-drop, open/reveal, search, remove without deleting originals, restart persistence, display changes, and keyboard shortcut (which may conflict with an existing global shortcut). Release packages can be built locally with `npm run package`. Native desktop environment is required for actual run. Some OS security prompts or window manager behavior may differ; this is not a modification of the actual wallpaper or desktop files.

## Architecture
Main process holds references and handles the native window, file pickers, open/reveal and persistence; preload exposes a narrow validated bridge; renderer has isolated context, no Node access and a local-only CSP. Unit tests exercise persistence, deduplication, geometry and non-destructive pin removal. Native drag-out uses Electron webContents.startDrag with a validated pin ID. The actual destination behavior must be tested on physical Mac and Windows. Electron packages its own Chromium runtime, which is larger than a native platform-specific utility. This is a pragmatic first iteration for both Mac and Windows; native builds can be considered after validating interaction.

## Portable preview packages

Download the [latest published release](https://github.com/zahedshareef/foldshelf/releases/latest) and compare the ZIP checksum with SHA256SUMS.txt.

- Windows x64 — extract the entire ZIP into a folder and run FoldShelf.exe alongside its companion files.
- Apple silicon — extract the macOS ZIP and open FoldShelf.app. If macOS blocks it, run from source without disabling security protections. Intel Mac users can run from source.

[Desktop CI](https://github.com/zahedshareef/foldshelf/actions/workflows/build.yml) tests and packages pushes on Windows and macOS. The workflow does not sign or notarize releases. See the [roadmap](docs/ROADMAP.md) for remaining device checks and planned fixes.
