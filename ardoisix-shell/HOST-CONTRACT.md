<!-- SPDX-FileCopyrightText: 2026 Sébastien Celles -->
<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
# Shared notebook shell: experimental host boundary

The shell runs in a dedicated same-origin child document loaded from `index.html`.
The parent supplies an unlocked host; the shell does not create a demonstration
vault, choose a file, authenticate or persist data. The caller must wait for
`prepareLeave()` to return `{ok:true}` before exporting, locking, switching the
host or destroying the document; on refusal, keep the document and its drafts.
After a successful leave, call `dispose()` and remove the child document. Do not
remount into the same document. `dispose()` alone does not save drafts.

```js
const {mountSharedNotebook} = await import('./ardoisix-shared-shell.mjs')
const shell = await mountSharedNotebook({host, name: 'Mes notes'})
await shell.openNote('folder/Note.md') // optional
const result = await shell.prepareLeave()
if (result.ok) shell.dispose() // then remove the child document
```

Required asynchronous host methods:

- `list()` returns `[{noteId,path}]` for the unlocked vault.
- `read(noteId)` returns `{kind:'opened',noteId,source,revision}` or a refusal.
- `write({noteId,baseRevision,source})` returns `{kind:'saved',revision}` or
  `{kind:'conflict'|'refused'|'failed'}`. A successful write must return a new
  opaque revision distinct from `baseRevision`; an acknowledgement is returned
  only once persistence succeeds.
- `create(title)` returns `{kind:'created',noteId,path,revision}` or a refusal;
  the resulting note must subsequently be readable by its ID.

Optional methods include `createAt(path)`, `listFolders()`, `listIndexable()`,
`statNote`, `createFolder` and note mutation methods. Unsupported operations
must remain unavailable or return explicit refusals. An optional `capabilities`
object supplies the same optional hooks used by the desktop shell, such as
`readOnly`, `openLink` or `editorMounted`; it must not grant access beyond the
unlocked vault. Host methods and data remain local to the child and its caller.

The PWO distribution must be in the parent directory: `../embed.js` and the
`../assets/` styles named in its `embed-manifest.json`. This build is validated
against the exact PWO commit and digest in `PROVENANCE.json`. No embed assets
are copied into the shell directory. The shell shares the notebook explorer,
tabs, editor (including PWO properties), search and reading split. The shared workbench provides the native start page, settings, About window and movable dock panels. The parent supplies the protection label and opens approved About links. The optional pane method `handleShortcut(event)` synchronously handles a cancelable shortcut delivered to the outer workspace. The child handles shortcuts inside its own document. The browser retains authority over application-specific features, such as vault storage and attachments.

On screens up to 700 CSS pixels the shell mounts the native phone toolbar, tab chooser and ribbon sheet. The optional host callback `openVaultActions()` opens the containing document's vault actions. `currentNote()` returns the active path and `openNote(path)` reopens it after changing editor. The parent keeps the old editor until its drafts are saved and removes the entire child document on exit.
