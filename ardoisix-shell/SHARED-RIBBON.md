<!-- SPDX-FileCopyrightText: 2026 Sébastien Celles -->
<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# Shared notebook ribbon

`mountRibbon({notebook,kind,apple,dock,openCommands,openSettings,run,click,
arrangement,moduleOn,supports})` mounts the same component used by the native
workbench. Load `ardoisix-shared-ribbon.css` in the same document. The host
provides a notebook element, the actions and a dock adapter with `panels()`,
`layout()` and `setOpen(side,open)`. The component opens no vault and does not
persist settings. `kind` distinguishes encrypted vaults for the lock action.

`supports(id)` filters the corresponding action; omitting it preserves the
native defaults. IDs are `goto`, `search`, `today`, `events`, `graph`,
`newNote`, `template`, `palette`, `left`, `right`, `lock`, `close`, and
`settings`. `moduleOn(id)` gates optional core modules. Omit unsupported
actions: an enabled control must call a real host operation. The host defines
`click` for `#find`, `#body-find` and `#new`, and `run` for the other named
actions. The host decides whether to expose plugin entries.

`arrangement()` returns `{layout,hidden}`, the saved ribbon layout and hidden
item IDs; after changing those settings, call `render()`. The returned object
also provides `element`, `items()`, `setExtensions(entries)`,
`setVisible(boolean)` and `dispose()`. The host must persist visibility and
layout itself and call `dispose()` at teardown. Menus and listeners are scoped
to the mounted instance. Keyboard, pointer and touch actions share the same
buttons; keyboard shortcut execution remains the host's responsibility.

Dependencies are `ardoisix-ribbon-icons.js`, `ardoisix-ribbon-model.mjs`,
`ardoisix-phone-model.mjs` and the stylesheet. The host supplies theme tokens
such as `--library`, `--border`, `--muted`, `--text` and `--accent`.
