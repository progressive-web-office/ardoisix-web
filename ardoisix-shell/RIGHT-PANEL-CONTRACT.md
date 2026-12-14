<!-- SPDX-FileCopyrightText: 2026 Sébastien Celles -->
<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
# Shared right panel, first slice

Overlay these files into the same dedicated document directory as the shared
notebook shell. The shell's `discovery.js`, `modules.js` and PWO distribution
remain required. Link `./ardoisix-shared-right-panel.css` in that document.

```js
const {mountSharedRightPanel} = await import('./ardoisix-shared-right-panel.mjs')
const panel = mountSharedRightPanel({
  container, shell: globalThis.ardoisixShell,
  isCurrent: () => vaultGeneration === activeGeneration,
  // Optional; no outgoing-links panel without this capability:
  graph: async (options, {signal}) => loadGraph(options, {signal}),
})
// After a confirmed saved/create/rename/delete operation:
panel.refresh()
// Before locking, switching vaults, or disposing the child document:
panel.dispose()
```

`shell` is the current notebook bridge in the same child document. `isCurrent`
must be bound to the exact unlocked vault generation, not merely a path. The
optional graph returns `{nodes:[{path,kind,tags?}],edges:[[from,to]],skipped}`
or null when unavailable; indexes refer to `nodes`. Kinds are `note`, `file`,
`missing` and `attachment`. It must not read files outside the authorized
vault. A partial producer must disclose its limitations; this view does not
turn unknown links into a complete graph. The provider may ignore cancellation:
late results are still rejected by the panel scope.

Incoming links reuse the PWO notebook snapshot/resolver over `listIndexable()`
and revision-acknowledged `read(id)`. The scope checks the vault generation
before and after each read. If `listIndexable` is absent, incoming links are
unavailable, not a claim that none exist. The original shell's incoming node is
detached during mounting, so its independent pending requests cannot become
visible after revocation. The panel and shell must be destroyed together rather
than remounted in the same document.

The shared calendar uses the native month grid, dates, indicators and stylesheet
(`ardoisix-calendar.css` together with the PWO embed styles). Its time zone is
the local machine’s. A host exposing `documentKinds` including `md` and
`createDocument(path,source)` can open and create daily notes. Creation must
commit the complete note atomically or return an explicit refusal. Reopening
an existing day preserves its contents. A host without that capability can
navigate existing notes. Inject `dailySettings()` and `saveDaily(settings)`
for the folder, name format, heading and template. The web settings are scoped
to the open session. Calendar servers are disabled in this embedded view.
On `dispose`, observers, listeners, timers, pending scoped reads and visible
content are cleared; late graph and incoming reads cannot repopulate the panel.
The host must also revoke its own vault/file access and destroy the child.

The underlying calendar and outgoing-link components are from Ardoisix; the
notebook snapshot/resolver remains PWO. All files in this overlay are
AGPL-3.0-or-later; see LICENSE.md. The overlay contains no PWO embed assets,
user data, credentials, native bridge, or network implementation.
