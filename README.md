# Ardoisix Web

A local Markdown notebook for the browser. The note chooser comes from Ardoisix and the editor uses the revision-aware save session shared with its notebook prototype. Open a notebook with its password, create a named note, edit its Markdown and select **Enregistrer**. After a reload, unlock it and use **Choisir une note** to search filenames.

This first edition has a French interface and one notebook per browser origin and profile. The browser stores a KDBX 4 file in IndexedDB using the codec from Progressive Web Office. The native Ardoisix vault uses a different format. Site-data removal or loss of the password makes the notebook unavailable. Export, recovery, synchronisation and opening native vaults are outside this first edition. Use synthetic or replaceable notes for evaluation.

## Run locally

Use Node.js 22.12 or newer and npm. Run `npm ci`, then `npm run dev` and open the localhost URL. For deployment, run `npm run build` and serve `dist/` over HTTPS. Dependencies and the codec are bundled. The notebook performs no network request with note data.

## Public interface

Import `mountNotebook` from the package and await `mountNotebook(mainElement, {home: './'})` on a dedicated page. The optional home link returns to the host application. The page owns the notebook session until it is unloaded. The editor keeps the source in memory until a write is acknowledged. A late save acknowledges only the draft submitted. A conflicting or failed write keeps the pending text available for retry or copying. Each commit compares and replaces the encrypted file in one IndexedDB transaction. Concurrent changes to the notebook can require a retry even when they affect different notes.

## Requirements and tests

- **WEB-001 (Must).** When a note has been saved, reopening the notebook with its password shall make the saved text available. If a stale or failed write is refused, the editor shall retain the draft and preserve the stored note.
- **WEB-002 (Must).** When committing a notebook, the browser host shall persist its KDBX bytes and generation. Passwords, filenames and Markdown shall remain outside browser storage metadata.

Run `npx playwright install chromium` then `npm test`. To use an installed Chromium-compatible browser, set `CHROMIUM_PATH` to its executable. Tests use synthetic notes, separate tabs, a wrong password, a failed write and direct inspection of the stored record.

## Licence and provenance

The notebook is distributed under AGPL-3.0-or-later. See [LICENSE](LICENSE) and [PROVENANCE.md](PROVENANCE.md) for source revisions and component notices.
