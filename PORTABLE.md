# Encrypted Markdown notebooks (notes/1)

The unit of exchange is a complete password-protected KDBX 4.0 file. The codec uses kdbxweb 2.1.1 and hash-wasm 4.12.0. See the [KDBX format](https://keepass.info/help/kb/kdbx.html) and this repository's dependency notices. Hosts shipping the standalone bundle must also ship its applicable third-party notices.

## File profile

- Outer header: AES, no compression, Argon2id v19, 64 MiB of memory, 3 iterations, 2 lanes. The portable loader checks the header before passing the file to the KDF. Maximum encrypted file size: 16 MiB.
- The encrypted metadata includes the vault name and custom data item `Ardoisix.Profile` = `notes/1`. There is one root group. The optional KDBX recycle bin must be empty. Notes live directly in the root. Paths in Title may include folder segments.
- Each entry has a unique KDBX UUID, a unique .md path in Title, Markdown in Notes, and a nonempty opaque Revision field. New writes encode Notes as a KDBX protected string to preserve tabs and CRLF exactly. The reader also accepts ordinary text in this field. The JS API exposes the UUID in its KDBX Base64 representation. Standard username, URL and password fields must be empty. The importer refuses additional entry fields, populated subgroups, attachments, entry tags, entry custom data and entry history. This is a notebook profile for application-produced files.
- Names in the web vault chooser are visible before opening. The exported filename also reveals its name. The note records are inside the encrypted file.
- Changing a note updates its opaque revision while keeping its UUID. A read-only export returns the original bytes. New files use fresh keys/parameters as produced by the codec. Hosts must not expect identical ciphertext from independent edits.

## Host API

Import the ES module produced by `npm run build:portable`, or import `@progressive-web-office/ardoisix-web/portable` with a bundler. Use a secure browser context or a WebView with WebCrypto and WebAssembly. Calls do not request storage permissions.

```js
const doc = await openPortableVault(ciphertext, password)
try {
  const note = doc.read(doc.list()[0].noteId)
  const update = doc.write({...note, baseRevision: note.revision, source: editedMarkdown})
  if (update.kind === 'saved') {
    const nextBytes = await doc.exportBytes()
    // The host checks the original file version and persists nextBytes.
    // Mark the editor saved only when that operation succeeds.
  }
} finally {
  doc.lock()
}
```

`createPortableVault(name,password)` creates an in-memory document. `doc.create(path,source)` returns the new entry identifier and revision. Both creation and opening accept an optional third argument `{signal}`. Export accepts `{signal}` as its sole argument. Cancellation discards the result at an async boundary. It does not interrupt an already running key derivation. A cancelled system file picker is handled by the host before opening. Error codes distinguish `cancelled`, `wrong-password`, `unsupported-profile`, `invalid-file`, `invalid-input`, `busy`, `locked` and `file-too-large`. A stale note revision returns `{kind:'conflict'}`. See [the typed interface](src/portable.d.ts).

`lock()` releases the codec's references and prevents further use and late export results. It cannot revoke a plaintext string or a ciphertext buffer already returned to a caller. The host owns session identity, draft retention and checking that the file has not changed since opening. A successful in-memory write is not a disk acknowledgement. Imports in the browser always create a new copy. They never merge or overwrite another vault.

The synthetic return-file test in tests/portable.spec.js covers a write through Ardoisix's Rust file port followed by reopening in the web UI. The test does not cover installation of the native application or interoperability of older native vault formats.
