# Ardoisix Web (experimental)

Create a named vault, add a note and save its Markdown. The explorer searches titles and note text in the active vault. Each editor tab keeps its own draft. Use **Changer de coffre** to switch between vaults, including vaults that contain identically named notes.

The French-language browser edition creates unencrypted vaults by default. Choose **Chiffré** at creation to protect note names and contents in a KDBX 4 database. The vault name remains visible in the selector. Losing the password makes the encrypted notes unrecoverable. The original 0.1 encrypted notebook appears as **Mon carnet** and uses its existing password.

Password managers can save one login per encrypted vault as **Vault name (UUID)**. Choose that login when reopening the vault. The UUID comes from the root of the KDBX file and survives export and import. A local alias changes the name shown before the UUID. Older browser vaults learn their UUID on the next successful unlock. The manager controls its own save prompts.

To delete a local vault, choose it under **Mes coffres**, select **Supprimer ce coffre**, retype its exact name and confirm. A locked encrypted vault can be removed without unlocking it. Exported files and credentials saved by a password manager remain under the user’s control.

Vaults are local to the browser profile. Clearing site data removes them. Use replaceable notes while evaluating this edition. New encrypted vaults can be transferred as KDBX files. Clear vault export and synchronisation are outside the current scope.

## Shared web workspace

The desktop layout puts the explorer, open note and context panel side by side.
The start page offers **Nouvelle note**, **Note du jour**, file navigation, content search and the command palette. A clear vault also supports **Nouvelle base** and **Nouveau canevas**. On a phone, **Notes**,
**Éditeur** and **Contexte** switch panes without closing the current draft.
Select a calendar day to create its Markdown note or reopen it. The gear controls the folder, name format, title and template for the session. The context panel resolves incoming
and outgoing Markdown links within the open vault. The shared workspace groups
vault switching, export, the simple editor and local base views under **Actions du coffre**.

## Exchange an encrypted notebook

Create a named vault with **Chiffré**, save the open drafts and choose **Exporter le coffre chiffré**. On the other device choose **Importer un coffre chiffré (.kdbx)**, select the file and enter the same password. Import creates a separate browser copy. If the name is already in use, enter a different local name. To take changes back, export the updated copy. The format is Ardoisix `notes/1` in KDBX 4.0. This release covers named Markdown notes. It rejects unsupported files, including attachments and nested KDBX groups. There is no conversion of earlier encrypted storage formats.

For a native WebView, run `npm ci && npm run build:portable` and import `dist-portable/portable.js`. It includes the codec and key derivation. No filesystem, IndexedDB or network is required by this ES module. See [the file and host contract](PORTABLE.md).

## Open a base view

Choose **Ouvrir une vue .base** in the explorer and select a local YAML `.base` file. The shared Ardoisix engine evaluates its first view against saved Markdown in the open vault's current session. Select a matching path to open that note. The results list supports filtering and sorting. Column and card rendering and editing definitions are outside this first version.

Evaluation happens on demand in a disposable local worker. The definition and results are kept in memory. The web adapter accepts up to 256 notes, a 64 KiB definition, 1,048,576 combined UTF-16 code units for note paths and text, and a 2 MiB encoded request. It also limits the query step count and processing time. Closing the dialog stops the worker.

## Run locally

Use Node.js 22.12 or newer and npm. Run `npm ci`, then `npm run dev` and open the localhost URL. For deployment, run `npm run build` and serve `dist/` over HTTPS. Dependencies and the codec are bundled. The notebook performs no network request with note data.

## TypeScript and Rust, no new JavaScript

New code is TypeScript or Rust. Logic without a user interface goes in Rust crates where it fits, as `crates/panel-view` and `crates/base-view` do: WebAssembly for the browser, a library for the native hosts. `scripts/js-allowlist.txt` lists the JavaScript files that remain. `scripts/check-js.py` fails on any other JavaScript file, and on a listed file that is gone or now generated. The list only shrinks. The remaining files are converted in tested batches. Each module keeps one responsibility, takes what it depends on (loaders, storage, host calls) as parameters, and keeps its interfaces small enough to fake in a test.

In `ardoisix-shell/`, a TypeScript source sits beside the module the notebook serves: `x.mts` gives `x.mjs` and `x.ts` gives `x.js`. Imports name the served module (`./y.mjs`), so every URL stays the same. `npm run build:shell` (bun 1.3.14, pinned in `package-lock.json`) writes the modules file by file, without bundling. The generated modules are committed, and CI checks that they match their sources. `SHARED-UI-SHA256SUMS` lists the sources of converted shared files, and the Ardoisix hosts build those sources themselves. `npm run check` runs the JavaScript check, `tsc --noEmit` in strict mode (with `noUncheckedIndexedAccess` and `noImplicitOverride`, as in Ardoisix), the bun unit tests in `tests/unit` and the generated-module check.

The first batch converted three pure models: the language of a source (`ardoisix-source-model`), the note title that renames or moves a note (`ardoisix-note-title-model`) and the marked lines of incoming links and mentions (`ardoisix-note-backlinks-model`). Each one now has bun unit tests in `tests/unit`.

The second batch converted four more pure models, each with its bun unit tests: the canvas files of a vault (`ardoisix-canvas-model`), the InkML sketches kept in a note (`ardoisix-ink-model`), the code blocks of the visual editor (`ardoisix-code-model`) and the languages of the interface (`ardoisix-i18n-model`).

The third batch converted the toolbar of a base view (`ardoisix-base-toolbar-model`) and the phone layout (`ardoisix-phone-model`), each with its bun unit tests.

The fourth batch converted the format bar of the visual editor (`ardoisix-format-bar-model`) and the arrangement of the ribbon, with its nested folders (`ardoisix-ribbon-model`).

The fifth batch converted the daily notes (`ardoisix-daily-model`): their settings, dates written in a format, the notes of each day and the month grid.

The sixth batch converted the placement of the side panels (`ardoisix-dock-model`): columns of groups of tabs, the saved layouts of every earlier format, closed panels, moves and sizes.

The seventh batch converted the graph of the notes (`ardoisix-graph-model`): view settings, search, the local neighbourhood, tags and colour groups, links by meaning, and the force and radial layouts.

The eighth batch converted choosing a note among many (`ardoisix-note-picker-model`) and the links typed in properties or dropped (`ardoisix-property-links-model`). Both fold case and accents with `ardoisix-fold`, a pure module that is not an entry: each module importing it carries its own copy, and only TypeScript modules import it.

The ninth batch converted what the side panels over the whole vault show (`ardoisix-vault-panels-model`): the tree of tags, the vault summary from the link graph, sorting, filtering and the outgoing links of a note. Its search and the graph's now share `foldMarks` from `ardoisix-fold`.

The tenth batch converted the interface themes and the themes made by the user (`ardoisix-custom-themes-model`). The palette, its colour arithmetic and its style sheet are in `ardoisix-theme-palette`, a pure module that is not an entry; `ardoisix-themes` gives it to the JavaScript modules. Themes are compared by their id, never as objects, since each module carries its own copy of the palette.

## Public interface

Import `mountNotebook` from the package and await `mountNotebook(mainElement, {home: './'})` on a dedicated page. The optional home link returns to the host application. The page owns the notebook session until it is unloaded. The editor keeps the source in memory until a write is acknowledged. A late save acknowledges only the draft submitted. A conflicting or failed write keeps the pending text available for retry or copying. Each save compares and replaces the selected vault record in one IndexedDB transaction. Concurrent changes to the notebook can require a retry even when they affect different notes.

## Requirements and tests

- **WEB-001 (Must).** When a note has been saved, reopening the notebook with its password shall make the saved text available. If a stale or failed write is refused, the editor shall retain the draft and preserve the stored note.
- **WEB-002 (Must).** When committing an encrypted notebook, the browser host shall persist its KDBX bytes and generation. Passwords, filenames and Markdown shall remain outside browser storage metadata.

- **WEB-003 (Must).** The launcher and notebook shall identify the browser edition as experimental. After unlocking, the workspace shall list notes, search titles and Markdown, and keep each open tab’s draft and revision when switching notes. A dirty tab shall require confirmation before discarding its changes.

- **WEB-004 (Must).** Each vault shall have a unique, user-supplied name. Creation shall default to unencrypted storage and disclose the consequences of the encrypted option. Opening or updating one vault shall preserve the others, including the original encrypted notebook.

- **WEB-005 (Must).** When a local definition is selected, the explorer shall use Ardoisix Core to list matching saved notes from the open vault and open the selected result. Invalid definitions and runs that exceed limits shall give visible feedback.

- **WEB-006 (Must).** A new encrypted vault shall be exportable and importable as a named notes/1 document with the same password, note identifiers, paths, revisions and text. The importer shall reject unsupported content before committing and shall never overwrite an existing vault.

- **WEB-007 (Must).** An encrypted vault shall use its local name followed by its KDBX root UUID in parentheses as the password-manager username. Autofilling a saved credential shall open the matching vault only after password validation. The UUID shall survive a transfer.

- **WEB-008 (Must).** When a host supplies the shared desktop workspace, the notebook shall open it against the unlocked vault, route revision-checked edits and creation to that vault, and preserve drafts if leaving fails. A workspace loading failure shall leave the simple Markdown workspace available.
- **WEB-009 (Must).** From the vault chooser, deleting a clear or locked encrypted vault shall require its exact name and explicit confirmation. Cancellation and concurrent changes shall preserve the vault. Successful deletion shall remove only the selected local record and its catalogue entry.

Run `npx playwright install chromium` then `npm test`. The notebook tests need the PWO embed distribution: set `PWO_EMBED_DIST` to an extracted one, or they are skipped. Continuous integration checks the manifests and both builds, then builds the PWO embed distribution that Ardoisix pins (`PWO_COMMIT` in `.github/workflows/ci.yml`) reproducibly, verifies its fingerprint (`scripts/embed-fingerprint.py`) and runs every test in Chromium against it. To use an installed Chromium-compatible browser, set `CHROMIUM_PATH` to its executable. Tests use synthetic notes, separate tabs, a wrong password, a failed write and direct inspection of the stored record.

## Licence and provenance

The notebook is distributed under AGPL-3.0-or-later. See [LICENSE](LICENSE) and [PROVENANCE.md](PROVENANCE.md) for source revisions and component notices.

The `ardoisix-shell/` directory contains the desktop notebook frontend prepared
by the Ardoisix assembler (revision `608fcb3594febb332caaf910ecf7bd28169f9b59`,
archive SHA-256 `4a156c2735fd7ceb9f75e9684bf63da39e51ad8d0c37134d1e72dfcd680cd709`).
See its HOST-CONTRACT.md, PROVENANCE.json and NOTICE.md. The upstream notice
describes the assembler's inputs, including its sample notes and snapshot
manifest. This browser distribution excludes those two inputs. The host
supplies the matching PWO embed entry and styles, opens the selected vault
and waits for save acknowledgements before closing the notebook. Calendar,
graph, native attachments and plugin services are outside this first adapter.

The web integration selects French within the child editor without changing the enclosing application's saved language preference.

- **WEB-010 (Must).** An open browser vault provides a compact notebook with an actionable empty state, a navigable read-only calendar and the authorized links of the selected note. On a phone the user can switch between the editor, library and context.

- **WEB-011 (Must).** When a trusted launcher lists browser vaults, the module shall expose only their local identifiers, display names and protection types. Selecting a vault by identifier shall open a clear vault or select the encrypted vault for password entry.

- **WEB-012 (Must).** When a vault is open, the browser notebook shall mount the shared Ardoisix dock, start page, settings and About surfaces in the editor document. Panels can move between sides and groups, and separators support pointer and keyboard resizing. The PWO integration exercises the shared controls with clear and encrypted browser vaults.

On phones up to 700 CSS pixels wide, the shared notebook shows the active note, its editing modes, a tab counter and a floating menu. The menu exposes the side panels and vault actions. Return from the simple editor after saving drafts to reopen the same note in the shared editor.

While the caret is in a note of the visual editor and the on-screen keyboard shows, one bar above it holds **Insérer** (the insertion tools the host offers), **Commandes**, **Lien vers une note**, **Annuler**, **Rétablir**, **Mise en forme** and **Fermer le clavier**. **Mise en forme** hides the keyboard (`inputmode="none"`, the caret and selection stay) and shows in its place, at the last keyboard's height, a panel with the paragraph styles, the marks, the lists, clear formatting, and indenting and outdenting. Each tool applies to the selection or at the caret, keeps the panel open and shows what is in force. **Clavier**, or touching the text, brings the keyboard back. The Android back button closes the panel first. If the system keeps the keyboard, the panel shows above it.

- **WEB-014 (Must).** When a vault is open in the browser notebook, the tags panel shall list the tags of its notes from the vault's link graph: each tag counted once per note, ignoring case, named as first written, ranked by count then name, at most 10,000. Where the host cannot read the properties of the notes, the properties panel shall say that properties are unavailable rather than that there are none. When the host left notes out of the vault summary, the status line of the tags panel shall say how many.

The browser's graph takes the tags of each note from the PWO note index (front matter `tags`, `tag` and `keywords`, and inline `#tags`). `summaryFromGraph` in `ardoisix-shell/ardoisix-vault-panels-model.mjs` applies the rules of the Ardoisix vault summary: Markdown notes only, in the order of the Ardoisix hosts (NFC lower-case path, then the path), the name of the first note using a tag, names compared in lower case then as written, by code points. The browser reads every note of the vault, so its summary leaves none out; the Ardoisix hosts cap at 20,000 files of all kinds. The graph holds no properties, so `summaryFromGraph` gives them as `null`; the notebook adds them from the notes themselves (WEB-019). The tags panel is offered in the browser's panel picker.

- **WEB-013 (Should).** Where the user turns on the experimental ManyUI tags panel, the browser notebook shall draw the tags panel with the `manyui-web` package pinned by revision and digest, from a document built by the Rust panel builder: the nested tags as a tree with their note counts in a column, in the order and with the filter of the panel's toolbar. The user shall expand and collapse nested tags, and show the notes with a tag by clicking it or pressing Enter on it. When the package is missing, does not match its digest, or refuses the document, the notebook shall show the existing tags panel. While the option is off, the existing tags panel shall be shown unchanged.

The panel builder is the Rust crate `crates/panel-view`. It turns the tags of the vault, the panel's order, filter, expanded tags and shown tags into one `manyui-document/1` document. It is compiled to WebAssembly for the browser and used natively by hosts that hold the vault in Rust. [ManyUI-rs](https://github.com/ManyUI-rs) (MIT) validates and draws the document. The tag model of `ardoisix-shell/ardoisix-vault-panels-model.mjs` stays the reference: `tests/fixtures/tags-vectors.json` holds its outputs, and both the JavaScript model and the Rust builder are checked against them.

The option is the device setting "Panneaux ManyUI (expérimental)" (key `manyuiTags`) on the page of the tags module, off by default. It also turns on the outgoing links panel of WEB-015 and the incoming links panel of WEB-016. `ardoisix-shell/ardoisix-manyui-tags.mjs` loads the `manyui-web` package from `ardoisix-shell/vendor/manyui-web/` and the builder from `ardoisix-shell/panel-view.wasm`, served from the notebook's own origin. It checks every file against the SHA-256 digests it pins before importing any of them. A click on a tag shows its notes and a click on a note opens it. The first fallback of a session writes its reason to the console. `vite.config.js` makes the development server serve the vendored files byte for byte. The loader is a shared module: `SHARED-UI-SHA256SUMS` lists its source together with `panel-view.wasm` and the files of `vendor/manyui-web/`, so that the Ardoisix hosts can take them all by pin. The browser settings now show the settings of an enabled module, such as the folder of the daily notes, which they hid before.

- **WEB-015 (Should).** Where the user turns on the experimental ManyUI panels, the browser notebook shall draw the outgoing links panel with the pinned `manyui-web` package, from a document built by the Rust panel builder: the notes the open note links to, then the vault files it embeds or links to, then the links that lead nowhere, each named with its folder, in the order of the existing panel. Activating a note shall open it. When the package is missing, does not match its digest, or refuses the document, the notebook shall show the existing outgoing links panel.

The host gives the links already sorted: the browser takes them from its link graph, and the Ardoisix hosts can take them from their link index. `links_document` in `crates/panel-view` puts each kind under its section, and `ardoisix-shell/ardoisix-manyui-panel.mts` mounts the component, draws each revision and gives the usual panel back on failure. The tags panel will move to that controller with the conversion of `ardoisix-vault-panels.js`.

- **WEB-016 (Should).** Where the user turns on the experimental ManyUI panels, the browser notebook shall draw the incoming links panel of the side panel with the pinned `manyui-web` package, from a document built by the Rust panel builder: the notes that link to the open note, each named with its folder and with the number of its lines citing it, in the order of the existing panel, each note unfolding to those lines as plain text. Activating a note or one of its lines shall open that note. When the package is missing, does not match its digest, or refuses the document, the notebook shall show the existing incoming links panel.

`backlinks_document` in `crates/panel-view` builds the document: one row per citing note with its count, unfolded by default to its lines, and the expander folds it. The browser index keeps the words around the first link of each citing note, so a note unfolds to one line there. The Ardoisix hosts can give every citing line. `ardoisix-shell/ardoisix-manyui-backlinks.mts` holds the panel's state and actions on the shared ManyUI controller, and the side panel falls back to its usual list. The unlinked mentions and the incoming links at the end of the note are unchanged.

The visual and reading views show incoming links under the note when enabled in editor settings. Incoming links reuse the PWO note index (one context per citing note). Opening unlinked mentions searches saved Markdown for the note name and aliases and displays up to five lines from each of up to 500 other notes. Both views use the host's granted indexable notes.

The catalogue manager can rename or remove a vault against the generation shown
at confirmation. A backup contains the complete stored KDBX ciphertext or a
versioned clear archive of Markdown, base and canvas documents. Restoring makes
a separate vault. Unknown clear record formats are refused. Synchronisation
compares the selected vault generation and the destination digest with the last
acknowledged exchange. An incoming encrypted vault must have the same KDBX
root UUID. The GitHub adapter and its conflict semantics are documented in
[GITHUB-BACKUP.md](GITHUB-BACKUP.md).

### Visual note tools

The visual editor mounts the shared native format bar and note menu. Tool
visibility and order can be changed for the open session. Browser notes can
carry local raster images, timed InkML and editable SVG drawings (2 MiB per
import). In clear vaults the pen normally creates a drawing under `Dessins/`
relative to the current note. Its adjacent menu can select inline storage.
A file is created exclusively against the source note revision. If the editor
changes during creation the saved drawing is kept and the draft is preserved.
Clear backups with SVG or InkML documents use `ardoisix/clear-backup/2`.
The original clear backup format remains readable. The encrypted notes/1
profile stores inline drawings in the note, using its existing Markdown field.

### Note titles, drawing links and extension settings

The shared desktop title control calls the browser vault's revision-checked rename operation, including for portable notes/1. Editing a title keeps the note ID. Other notes' links are currently unchanged. A generated drawing link keeps its Markdown spelling and previews its local InkML or SVG in visual and reading modes. The editor for that drawing is reachable from its preview. Hosts can supply `openTitleFilter` to expose the bundled declarative title filter through shared settings.

### Local source folders and public repositories

In **Mes coffres**, open **Ouvrir un dossier de notes**, select or drop the complete directory and confirm the local name. The browser stores an unencrypted copy, including opaque files. Markdown opened by itself does not grant access to neighbouring files. The selection API supplies files, without empty directories, filesystem permissions or timestamps. Git worktrees can be opened as local folders. Browser vault backup and restore retain each imported path and the bytes of unedited files. Network previews of opaque attachments are disabled.

**Ouvrir un dépôt GitHub ou GitLab** reads a public repository at a branch or commit on github.com/gitlab.com. The adapters resolve the commit, read the full tree and verify the Git object hash of every file. Unsupported links, submodules, LFS pointers, executable modes, invalid Markdown encoding or size limits reject the import. The common limits are 10,000 files, 16 MiB per file and 32 MiB for the combined payload. The GitLab adapter needs its file metadata headers exposed to the browser. SHA-1 object names are supported.

For incoming changes, select the existing vault, reselect the same source, and use **Comparer avec le coffre sélectionné…**. The comparison shows additions, edits and removals. Applying checks the same local generation inside the transaction. If a local edit exists, import a separately named copy. This does not push a commit or merge diverging branches. Git SSH, private repository credentials and outbound tree synchronisation are outside this adapter. KDBX notes/1 remains a Markdown-only profile.

The source-tree binary and JS adapter are built from [ardoisix-core](https://github.com/progressive-web-office/ardoisix-core/tree/d23360dd1995a4ccbbcbdfeaec199994ff65cd6b/crates/ardoisix-source-tree); see `src/source-tree/PROVENANCE.json` and `LICENSES/ardoisix-source-tree.txt`. Source trees, ambiguous Unicode paths and note-relative references are validated by the same Rust implementation on native and WASM. The GitHub snapshot transport and verifier originate in the Ardoisix repository snapshot contribution (6505607, AGPL-3.0-or-later); the verifier also accepts GitLab namespaces here.

### Copier des fichiers entre coffres

Dans **Mes coffres → Copier des fichiers entre coffres**, choisissez deux coffres non chiffrés sur cet appareil, puis les fichiers et leurs pièces jointes. **Tout sélectionner** conserve l’arborescence complète des fichiers. La confirmation copie les versions enregistrées aux mêmes chemins. Une collision de chemin ou une modification de l’un des coffres depuis la préparation refuse toute la copie.

Pour les adaptateurs, `transferInventory(from)` retourne les chemins et la génération du coffre choisi. `prepareTransfer({from,to,paths,sourceGeneration,mode})` capture aussi la génération de destination. Son résultat `prepared` fournit `count` et une méthode `apply()` à usage unique. L’acquittement `copied` comprend la nouvelle génération de destination et suit la fin de la transaction IndexedDB. Chaque note copiée reçoit une identité indépendante. Les deux modes acceptés sont `copy` et `move`. Pour `move`, cet adaptateur renvoie `copied-source-retained` après la copie. Le retrait exige encore un inventaire fiable des références et la coordination des brouillons dans les autres fenêtres. Le menu présente uniquement la copie. Un coffre chiffré renvoie `unsupported`. Une génération périmée renvoie `conflict`, une collision `collision` et une sélection invalide `refused`.

- **WEB-017 (Should).** While a note shows a link to an InkML drawing of the vault, the browser notebook shall display it with the shared InkCommons preview of the desktop application and its drawing actions, and shall show the existing preview when InkCommons cannot display it.

A linked InkML drawing is shown by InkCommons, as in the desktop application. The preview shows the drawing cropped around its strokes and a replay bar. The bar has **Lire le tracé**, **Revenir au début**, the position and the time: recorded, per stroke or approximate. **Modifier le tracé** opens the drawing's editor. **Actions du dessin** offers **Ouvrir** and **Copier l’adresse**. In the visual editor it also offers **Retirer de la note** (one undoable edit) and **Retirer de la note et supprimer le fichier**, which asks first and then deletes the file against the revision read. The shared sources are `ardoisix-inkcommons.mts`, `ardoisix-inkcommons-host.mts` and `ardoisix-inkcommons.css`. `browser-inkcommons.mts` gives them the vault of the notebook. The InkCommons builds in `ardoisix-shell/inkcommons/` are those Ardoisix pins, checked against `PIN.json` by a unit test and served byte for byte by the development server. A drawing InkCommons cannot show keeps the other preview. Click or tap a linked SVG drawing, or such an InkML drawing, to open its actions. Keyboard users can focus the preview and press Enter or Space. A successfully rendered drawing replaces its generated caption in the visual and reading views. Custom captions, unavailable links and the Markdown source remain available. Editing mode can remove the selected occurrence in one undoable edit. Deleting the underlying file requires a separate confirmation and leaves its references in the notes.

### Templates

- **WEB-018 (Should, spec SHOULD-012).** When the user chooses **Insérer un modèle** from the note menu, the ribbon or the command palette while a Markdown note is open in the visual editor, the browser notebook shall offer the notes of the vault, those of the templates folder first, and insert the chosen one at the caret with its fields filled, adding to the note only the properties it does not already have. When no note is open in the visual editor or the note is read-only, it shall say so and change nothing. When a new note is created and a template of new notes is chosen, the new note shall start from that template.

The fields are those of daily-note templates: `{{title}}` (the name of the note), `{{date}}`, `{{date:FORMAT}}`, `{{time}}` and `{{heading}}`. A property of the template whose key the note already has, whatever its case, is left out. Cancelling the choice, a template that cannot be read, or another note opened meanwhile leave the note unchanged. **Paramètres → Fichiers et liens** chooses the templates folder (empty: a folder named Modèles or Templates) and the template of new notes, for the session of the notebook like the other browser preferences. A new note whose template cannot be read stays empty: creating never fails because of its template. The shared sources are `ardoisix-template-model.mts` (what a template brings to a note), `ardoisix-template-insert.mts` (the insertion, given the editor, the notes, the reading, the choice and the filling), `ardoisix-template-dialog.mts` and `.css` (the choice in the shared note picker) and `ardoisix-new-note.mts` (the host wrapper of new notes). `newNoteText` of `ardoisix-daily-model.mts` fills the fields. The desktop application takes them by pin.

### Properties of the vault

- **WEB-019 (Should, spec SHOULD-012).** When a vault is open in the browser notebook, the notebook shall dock the shared properties panel **Toutes les propriétés**, as the desktop application does: the properties of the front matter of its Markdown notes, each with its type and the number of notes having it, and under a property its values with their number of notes, then the notes giving a value, a note opening when it is chosen. Where the notebook cannot read every note of the vault, the panel shall say that properties are unavailable.

The panel sits behind **Mots-clés**, in the same group of the right side, and **Panneaux** shows it. The browser reads the saved Markdown of every note, as it does for the tags, and passes it through `ardoisix-shell/browser-properties.mts` to the Rust summary in `ardoisix-bases`. The two hosts use these rules. Markdown notes only; a property counts once per note having it, even empty; its type is the one most of its notes give (text, number, checkbox, date, date and time, list or object; on a tie the first in alphabetical order; text when no note gives a value); most notes first, then by lower-case name, then as written, by code points, at most 10,000. A text written `YYYY-MM-DD`, with a time or not, is a date. The values of a property take each item of a list on its own, as text of at most 200 characters, at most 500 values, most notes first, each with the first 100 of its notes by path. The front matter is YAML: block and flow mappings and sequences, plain, quoted and block scalars, comments, anchors and aliases, pairs inside a flow sequence, the core tags `!!str`, `!!int`, `!!float`, `!!bool` and `!!null` (other tags are ignored), and `key: [[Note]]` read as the link. Front matter that YAML refuses, such as a duplicate key or a plain value holding `: `, gives the note no properties, as on the desktop. A note above 8 MiB has no properties. While a vault is open, saving a note reads the properties again. The browser differs from the desktop in two ways, by design: it reads every note, where the desktop reads at most 20,000 files of the vault (as for the tags), and a note it cannot read makes the properties unavailable, where the desktop leaves that note out.

`ardoisix-shell/vault-properties-fixtures.json` is the shared corpus of the properties summary, listed in `SHELL-SHA256SUMS`. The Ardoisix desktop application runs the same file from its Rust tests (`tests/vault_properties_fixtures.rs`, since ardoisix `787f3d9`), on an encrypted notebook and on a folder on disk. Each fixture gives the notes of a vault and the summary the desktop gives: the properties with their types and counts, the values of each with their notes, the notes read and those left out. The fixtures also cover the limit cases: anchors and aliases, pairs in a flow sequence, tagged values, `-0`, `1.0` against `1`, and 20,000 and 20,001 notes. A `browser` field gives the browser's own answer where it differs. The limit of 20,000 counts the files the host lists (notes, bases, canvases and file types of enabled extensions, not pictures), and leaves out the last ones by lower-cased path; an unreadable note is left out without counting as skipped. The fields are described in its `about`. The expected values were produced by running the desktop's `vault_summary.rs` on the inputs (main `dcdc2f8`). The bun unit tests run every fixture against the TypeScript model.

- **WEB-021 (Should, spec SHOULD-012).** When the browser notebook summarises the properties of a vault, it shall compute the summary with the shared Rust core of ardoisix-core compiled to WebAssembly, the same implementation as the desktop application, and the TypeScript model `ardoisix-vault-properties-model.mts` shall be removed.

The `base-view` CI job rebuilds `src/base-view.wasm` with Rust 1.98.1 in two Cargo environments and compares both builds byte for byte with the committed module. See [PROVENANCE.md](PROVENANCE.md) for the build instructions. The browser checks the WebAssembly output against the shared corpus. Each snapshot owns its own instance. An embedding host can supply the compiled module through `loadPropertyEngine` when its frame cannot fetch local assets.

### Recent notes

- **WEB-020 (Should, spec SHOULD-032).** When the user opens a new tab or no note is open, the browser notebook shall offer first the notes of the vault edited last, the latest first, up to the number set for the vault (20 by default, none at 0). It shall keep that list in the vault settings, encrypted with an encrypted vault, and the list shall follow renamed and deleted notes.

Saving or creating a note puts it first in the list of the vault, in the same write as the note itself, so an encrypted vault derives its key no more often than before. A renamed or moved note keeps its place under its new path. A note that has left the vault, by a restored backup or a refreshed source folder for instance, is no longer offered, and a deleted drawing leaves the list. Drawings are not listed. The start page shows the list under **Modifiées récemment**, and the tab chooser (**+**) above **Toutes les notes** while its filter is empty. **Paramètres → Fichiers et liens → Notes récentes** sets how many notes are offered (**Aucune**, 10, 20, 30, 50 or 100) and **Vider** forgets the list, not the notes. The number and the list are vault settings: a clear vault keeps them in its record of this browser, an encrypted vault inside its KDBX file, so the names of its notes never reach unencrypted storage. They travel with an exported encrypted vault. The **×** of the start page hides the list, and **Paramètres → Interface → Page d’accueil** shows it again, for the session of the notebook like the other browser preferences. The list keeps at most 100 notes. The shared source is `ardoisix-recent-model.mts`, the model of the desktop application in TypeScript; `src/vault-settings.ts` keeps the vault settings and `browser-recent.mts` gives them to the start page, the tab chooser and the settings.

### Outline of the note

- **WEB-022 (Should, spec SHOULD-012).** When a vault is open in the browser notebook, the notebook shall dock the shared outline panel **Plan de la note**, as the desktop application does: the headings of the note shown in the active pane, in visual, Markdown and reading modes, in their order and indented by level, kept up to date while the note is edited and when another note or mode is shown. When the user selects a heading, the notebook shall scroll the note to it, and in Markdown mode shall also put the caret at the start of its line. When no note is shown, or the note has no heading, the panel shall say so.

The panel sits behind **Liens entrants**, in the same group of the right side, as on the desktop, and **Panneaux** shows it. In visual and reading modes the headings are those the editor or the reader draws, without the title of the note (its file name). In Markdown mode they are the ATX headings of the source (`#` to `######` followed by a space or a tab, at most three spaces before), outside front matter and fenced code blocks, their text as written, without the closing `#` sequence. A heading's indent counts from the highest level of the note, so a note starting at `##` is not indented. The outline is read again 150 ms after the note changes, and when a heading is selected. The list is only rebuilt when its headings change, so a heading that has the focus keeps it. A heading selected after the note changed goes to the note shown now, and nowhere if that heading is no longer there. The shared sources are `ardoisix-outline-model.mts` (the headings of a Markdown source, their indent and the empty state) and `ardoisix-outline.mts` (the panel, given the active pane and what to watch). The styles are those of `ardoisix-dock.css`. The desktop application takes them by pin, in place of the outline of its workbench. The shared model reads Markdown more closely than the desktop's outline does today, and the desktop gains this when it takes the model: front matter is skipped, so a YAML comment such as `# note` is not a heading; a fence closes only on a line of its opening character, at least as long; a `#` after a tab is indented code; and `## C#` keeps its `#`. As on the desktop, a Setext heading (a line underlined with `=` or `-`) is listed in visual and reading modes only, and a heading's text in Markdown mode keeps its inline syntax.

### Graph of the notes

- **WEB-023 (Should, spec SHOULD-013).** When the user chooses **Ouvrir le graphe des notes** from the ribbon or the command palette, the browser notebook shall show in a window the graph of the links between the notes of the whole vault, and it shall dock the panels **Graphe local**, the notes within the chosen number of links of the open note, and **Graphe des notes**, the whole vault, as the desktop application does, without any semantic model. When the user activates a note in a graph, on its drawing or in its list of notes, the notebook shall open that note. When no note is open, the local graph shall say so, and when the notebook cannot read every note of the vault, a graph shall say that it is unavailable.

**Afficher le graphe local de la note** in the command palette shows the local panel. Both panels sit behind **Liens entrants**, in the same group of the right side, as on the desktop, and **Panneaux** shows them; a graph reads the vault only while it is shown, and again after a note is saved. The view is that of the desktop: a search field (words, `tag:`, `path:`, `file:`, `-` to exclude), **Recentrer le graphe**, and **Réglages du graphe** with the filters (**Étiquettes**, **Notes absentes**, **Notes sans lien**, and for the local graph **Profondeur** from 1 to 5 and the direction of the links followed), colour groups, the layout, arrows, sizes, the zoom from which names show, the forces, and **Rétablir les réglages**. The canvas takes the colours of the interface theme and is doubled by **Liste des notes du graphe**, for keyboards and screen readers; on the canvas the arrows move, `+` and `−` zoom, `0` recentres, `N` and `P` go from note to note and Enter opens one. A tag opens as a search of its notes. The settings of each graph last for the session of the notebook, like the other browser preferences, where the desktop keeps them on the device.

The layout follows SHOULD-151. The force layout animates one step of the simulation per frame, starting from places given by the order of the paths of the notes, so that the same notes and links give the same layout whatever the order the vault lists them in; when the system asks for reduced motion, it runs to rest before it is drawn. **Relancer** restarts it and **Figer** freezes it. The radial layout places the notes without simulation, in rings by distance around the open note in the local graph, or by top folder. The shared sources are `ardoisix-graph-model.mts` (what a graph shows and where, already shared), `ardoisix-graph-view.mts` (the desktop's `ardoisix-graph-view.js` in TypeScript: the panel and the window, given the graph of the vault, the open note, the settings and the opening of a note), `ardoisix-graph-view.css` (its styles, from the desktop's workbench styles) and `ardoisix-outline-icons.mts` (the icons of its buttons, converted from JavaScript). The desktop application takes them by pin.

The browser differs from the desktop in three ways. It has no index of the Rust core, so it cannot follow SHOULD-200: its links come from the PWO note index over the saved Markdown of every note, the same graph as the outgoing links and tags panels (links between notes, and links to notes that do not exist as missing notes). Its vaults hold no files in that graph, so **Pièces jointes** is not offered and links to files are not drawn (SHOULD-152). It runs no extension, so **Liens par le sens** (SHOULD-153) is not offered.
