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
`statNote`, `createFolder` and note mutation methods. A host that keeps vault
settings offers `vaultSettings()`, which returns `{recentCount,recentNotes}`
synchronously, and `setVaultSettings(patch)`, which returns `{kind:'saved'}` or a
refusal. The host records the notes edited last itself, on every successful edit;
the shell offers them on the start page and in the tab chooser (WEB-020). Unsupported operations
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

## Opening linked media

The shared media tab accepts a raster image, audio or video from a user-activated
link in a note. Format support ultimately depends on the browser's decoders.
The host owns path resolution, vault access and any external opening action.

- Supply `attachmentModes` in the settings context. The canonical
  `attachmentOpen` row in Files and links offers the supported choices when
  there are at least two. The default is `tab`. Native hosts can offer
  `['tab', 'system']`. The browser host for imported clear folders offers
  `['tab', 'download']`.
- The browser host's `readAttachment(notePath, reference)` resolves the original
  link against the current vault and returns `{path, mediaType, bytes}` or
  `undefined`. Keep the resolved spelling. Reject escaped separators, target
  paths outside the vault, hidden files and stale generations. The browser
  limit is 16 MiB per media file. Download uses a separate host capability.
- Both shells can import `createAttachmentNavigation` and
  `showAttachmentEntry` from `ardoisix-attachment-tabs.mjs`. Inject the
  open-entry map, active group, navigation lock, active draft session, save
  and show callbacks. Call `open(path, pane, valid)` after a successful scoped
  read. Supply a synchronous validity check for the originating note, request
  and vault. On refusal or error the caller destroys the candidate pane.
  Success transfers ownership to the shell. Reopening an existing tab reuses
  its pane and disposes of a redundant candidate. Use `select(entry, valid)`
  for subsequent tab selection.
- `createAttachmentPane({path, mediaType, bytes}, active)` in
  `ardoisix-attachment-media.mjs` creates the read-only view. Load
  `ardoisix-attachment-tabs.css` in the same document. Suspend playback when
  switching tabs. Destroy the pane on close, lock or teardown to release its
  object URL. An application-system launcher must independently recheck the
  vault session at launch time.
