# Sources

This release contains selected client-side components and a browser host. The following references identify the source trees used to prepare the first public version.

| Origin | Revision | Included code |
| --- | --- | --- |
| Ardoisix desktop implementation, copyright Sébastien Celles | `9ea37b23bacca64c2b40b04706023c920d6769c9` | `apps/desktop/ui/ardoisix-note-picker.js`, its search model, the `fold` function from the settings model, the incremental list renderer from the chunks module and the picker rules from the workbench stylesheet. The search model imports the extracted helper. |
| Progressive Web Office notebook prototype, copyright Progressive Web Office contributors | `0464479738a788a0a496457d8e8e6734c64dd900` | `createSaveSession` from `host.mjs`, extracted without the in-memory fixture host. Version 0.2 adapts keyboard navigation and tab layout from the same revision of notes-tabs.js and notes-tabs.css. |
| [Progressive Web Office](https://github.com/progressive-web-office/progressive-web-office.github.io/blob/672bd3d3e8f67a2d11d8ef5abfe8738e83b0aee3/src/vault/kdbx.ts) | `672bd3d3e8f67a2d11d8ef5abfe8738e83b0aee3` | KDBX creation, opening and serialisation, with the original Argon2id parameters. |

All three source components are AGPL-3.0-or-later. The browser storage adapter, notebook entry point and acceptance checks were written for this repository. No native bridge, update configuration or user notebooks are distributed.

The runtime dependencies are kdbxweb 2.1.1 and hash-wasm 4.12.0. Their notices and those of their runtime dependencies are under [LICENSES](LICENSES/). Exact dependency resolutions are in package-lock.json.

## Base views in version 0.3

The browser uses the AGPL-3.0-or-later [Ardoisix base engine](https://github.com/progressive-web-office/ardoisix-core/tree/7cf830af2af4e870a86eb06e99dfc144a3bb86ce/crates/ardoisix-bases) by Sébastien Celles. The adapter in crates/base-view pins its package and all Rust dependencies. Its input, result projection and worker lifecycle are specific to the browser. The browser build uses Rust 1.98.1 for `wasm32-unknown-unknown`. Rust dependency and standard-library notices accompany the binary in LICENSES/ardoisix-bases-wasm.txt.

From the repository root on x86-64 Linux, run these commands with rustup installed.

```sh
crates/base-view/build.sh
git diff --exit-code -- src/base-view.wasm
sha256sum src/base-view.wasm
```

The crate pins the compiler and target in `rust-toolchain.toml`. The script uses the locked dependencies and maps source paths inside the module to stable prefixes. CI also rebuilds with a separate Cargo home and an empty target directory. The SHA-256 of `src/base-view.wasm` is `feff1360f7d2e42c90c6d167353a9f49aff33ed5f01440be3865892acea1761d`.

The experimental ManyUI panels (WEB-013, WEB-015, WEB-016) use the AGPL-3.0-or-later panel builder in crates/panel-view by Sébastien Celles, on [ManyUI-rs](https://github.com/ManyUI-rs/manyui-rs/tree/ebb59d91b0ab3d66ae9f3dfce0bd0bab42a13c24) (MIT) `manyui-core` and `manyui-json` at ebb59d9. The crate pins all its Rust dependencies in its Cargo.lock. The compiled module was built with Rust 1.98.1 targeting wasm32-unknown-unknown. Rebuild with `crates/panel-view/build.sh` using this toolchain and the target installed. The SHA-256 of ardoisix-shell/panel-view.wasm is `00271e15507d7d38f6b61af96fa0589ca0cd76dcc74e8aad631cb9c8435206cc`. Rust dependency notices accompany the binary in LICENSES/panel-view-wasm.txt.

`ardoisix-shell/vendor/manyui-web/` is the [ManyUI-rs web package](https://github.com/ManyUI-rs/web/tree/1c7fbb7294a706cf32f2f0a3898e16a772bb8185) `manyui-web-1c7fbb7294a7` (MIT, copyright 2026 ManyUI-rs contributors), built on `manyui-core` and `manyui-json` at ebb59d9. The package files are copied unchanged, except `app.js` and `app.d.ts`, which the notebook does not use. Its MANIFEST.md, SHA-256 `42348bb44a40aa8ec93d69b547f1ddb8fb8d666927852bb4c7507e45555ac0da`, lists the digest of every file, and the MIT licence text is in its LICENSE.

The calendar and scoped contextual panels in `ardoisix-shell/` come from
Ardoisix revision `3af57667f97e552346f0527083299a9b73bf5c48`. The source
archive SHA-256 is `d44db39a6c1d8cdedbb805dfaa5c837b55425ed8ee277c5b8572d38a89f7a18e`.
The corresponding notices and integration contract are included as
`RIGHT-PANEL-LICENSE.md` and `RIGHT-PANEL-CONTRACT.md`.

## InkCommons drawings

`ardoisix-shell/inkcommons/` holds the InkCommons builds pinned by Ardoisix
(Core `3608f36f4137a75bd4d7a388cbf022198d03bcdf`, Plugin
`48199b00b582592065e8b26474c3d55ecdb367c8`, recogniser from the InkCommons
adapter `c1990b892b6fcfbb74b899d9e08e11c2f7eb4197`), copied unchanged with
`PIN.json`, which lists the SHA-256 digest of every file. They are MIT
licensed; their notices are `LICENSE-*.txt` and `THIRD-PARTY-LICENSES/`
beside them. Each Ardoisix host keeps its own pinned copy, so they are not
listed in `SHARED-UI-SHA256SUMS`. This shell does not offer handwriting
recognition yet.

## Verifying the shared notebook UI

Pin a Git commit of this repository. Inside `ardoisix-shell`,
`sha256sum -c SHARED-UI-SHA256SUMS` verifies the canonical Ardoisix UI sources,
including the panels, dock, About window, settings schema, themes, icons and
their local models. The host chooses the surfaces it mounts. The browser
mounting and revocation adapters have their own integration contract.

`SHELL-SHA256SUMS` additionally covers every file distributed in this shell,
including the adapters, module map, styles, assets, notices and vendored code.
It is an integrity inventory, not an instruction to install browser adapters
in a native application. The PWO embed and its compiled assets are supplied
and pinned separately by the consuming application. Run
`python3 scripts/shared-ui-manifest.py --check` to detect changed, missing and
new files. Omit `--check` to regenerate the inventories for a release.

The phone controller in `ardoisix-shell/ardoisix-phone.js` comes from Ardoisix native revision `1202fea23e605d91087757e881aded5fb1a66ab8`. Its stylesheet contains the Phone layout section of that revision's workbench CSS. Both are included in the shared source checksum manifest. Browser-specific side-panel selection and vault navigation live in the browser adapters.

The note-footer renderer, link highlighting model and note-footer CSS also come from that native revision. The renderer accepts an active pane lookup and can release its timers and listeners on unmount. The browser adapter supplies contexts from the unlocked notebook and resolves incoming links through PWO.

The shared media pane, tab transitions and styling are based on the Ardoisix
native attachment-tab implementation at revision
`7d5e88a670d679e076df9cf8072075a5824c0124`. The shared settings row is
filtered by host capabilities. The browser's scoped read and download adapters
are implemented in this repository.
