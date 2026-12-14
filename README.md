# Ardoisix Web (experimental)

Create a named vault, add a note and save its Markdown. The explorer searches titles and note text in the active vault. Each editor tab keeps its own draft. Use **Changer de coffre** to switch between vaults, including vaults that contain identically named notes.

The French-language browser edition creates unencrypted vaults by default. Choose **Chiffré** at creation to protect note names and contents in a KDBX 4 database. The vault name remains visible in the selector. Losing the password makes the encrypted notes unrecoverable. The original 0.1 encrypted notebook appears as **Mon carnet** and uses its existing password.

Vaults are local to the browser profile. Clearing site data removes them. Use replaceable notes while evaluating this edition. Export, sync and opening native Ardoisix vaults remain outside its current scope.

## Open a base view

Choose **Ouvrir une vue .base** in the explorer and select a local YAML `.base` file. The shared Ardoisix engine evaluates its first view against saved Markdown in the open vault's current session. Select a matching path to open that note. The results list supports filtering and sorting. Column and card rendering and editing definitions are outside this first version.

Evaluation happens on demand in a disposable local worker. The definition and results are kept in memory. The web adapter accepts up to 256 notes, a 64 KiB definition, 1,048,576 combined UTF-16 code units for note paths and text, and a 2 MiB encoded request. It also limits the query step count and processing time. Closing the dialog stops the worker.

## Run locally

Use Node.js 22.12 or newer and npm. Run `npm ci`, then `npm run dev` and open the localhost URL. For deployment, run `npm run build` and serve `dist/` over HTTPS. Dependencies and the codec are bundled. The notebook performs no network request with note data.

## Public interface

Import `mountNotebook` from the package and await `mountNotebook(mainElement, {home: './'})` on a dedicated page. The optional home link returns to the host application. The page owns the notebook session until it is unloaded. The editor keeps the source in memory until a write is acknowledged. A late save acknowledges only the draft submitted. A conflicting or failed write keeps the pending text available for retry or copying. Each save compares and replaces the selected vault record in one IndexedDB transaction. Concurrent changes to the notebook can require a retry even when they affect different notes.

## Requirements and tests

- **WEB-001 (Must).** When a note has been saved, reopening the notebook with its password shall make the saved text available. If a stale or failed write is refused, the editor shall retain the draft and preserve the stored note.
- **WEB-002 (Must).** When committing an encrypted notebook, the browser host shall persist its KDBX bytes and generation. Passwords, filenames and Markdown shall remain outside browser storage metadata.

- **WEB-003 (Must).** The launcher and notebook shall identify the browser edition as experimental. After unlocking, the workspace shall list notes, search titles and Markdown, and keep each open tab’s draft and revision when switching notes. A dirty tab shall require confirmation before discarding its changes.

- **WEB-004 (Must).** Each vault shall have a unique, user-supplied name. Creation shall default to unencrypted storage and disclose the consequences of the encrypted option. Opening or updating one vault shall preserve the others, including the original encrypted notebook.

- **WEB-005 (Must).** When a local definition is selected, the explorer shall use Ardoisix Core to list matching saved notes from the open vault and open the selected result. Invalid definitions and runs that exceed limits shall give visible feedback.

Run `npx playwright install chromium` then `npm test`. To use an installed Chromium-compatible browser, set `CHROMIUM_PATH` to its executable. Tests use synthetic notes, separate tabs, a wrong password, a failed write and direct inspection of the stored record.

## Licence and provenance

The notebook is distributed under AGPL-3.0-or-later. See [LICENSE](LICENSE) and [PROVENANCE.md](PROVENANCE.md) for source revisions and component notices.
