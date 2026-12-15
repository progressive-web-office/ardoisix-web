<!-- SPDX-FileCopyrightText: 2026 Sébastien Celles -->
<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# Notebook interface source

These files are an audited snapshot from the PWO desktop notes prototype at
`0464479738a788a0a496457d8e8e6734c64dd900`. The PWO-authored files are
copyright 2026 Progressive Web Office contributors, AGPL-3.0-or-later. They were
copied from that committed tree, not from its working directory. `snapshot.json`
records the exact file names and SHA-256 digests used by the desktop assembler.
The notebook data in `notes.mjs` are explicitly fictional sample content.

`vendor/fake-indexeddb` contains the JavaScript modules required by the imported
prototype from [fake-indexeddb 6.2.5](https://github.com/dumbmatter/fakeIndexedDB/tree/v6.2.5)
and its Apache License 2.0 text. Copyright 2017 Jeremy Scheff and fake-indexeddb
contributors. The full upstream package is not included. The selected JavaScript
files and licence were compared byte for byte with the npm package archive
`fake-indexeddb-6.2.5.tgz`, SHA-256
`f790f803ae4cfd7ebe2705b0f4c9116a387cd0d6988288eec15ff437e34cd6fb`.

The dock model, icons, separators and group renderer originate in Ardoisix
`1202fea23e605d91087757e881aded5fb1a66ab8` (AGPL-3.0-or-later). The host
supplies panel nodes and releases the dock with the unlocked editor. The settings,
About and start page modules and styles come from the shared-surface extraction of
the same workbench. Browser adapters live in `browser-workbench.mjs` and
`browser-dock.mjs`.
The shared surfaces with host-supplied shortcut labels are from extraction
`130d66f4a875ae39595862464944c5c623db46ed`.

The note actions, format bar, title and note picker models, ink model and
recorded/ordinal replay controls originate in Ardoisix native (source tree
`be4ad65047ca4ae30234a96b4af1565b15a96e81`). Files retain their original
copyright and AGPL-3.0-or-later identifiers. The browser adapters implement
document and vault lifetimes, scoped creation and rendering for this host.
