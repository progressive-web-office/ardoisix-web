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

The browser uses the AGPL-3.0-or-later [Ardoisix base engine](https://github.com/progressive-web-office/ardoisix-core/tree/7cf830af2af4e870a86eb06e99dfc144a3bb86ce/crates/ardoisix-bases) by Sébastien Celles. The adapter in crates/base-view pins its package and all Rust dependencies. Its input, result projection and worker lifecycle are specific to the browser. The compiled module was built with Rust 1.97.1 targeting wasm32-unknown-unknown. Rebuild with `crates/base-view/build.sh` using this toolchain and the target installed. The SHA-256 of src/base-view.wasm is `b2c887cc2fffc3ed490f4f6a96e24c7385f821be3d1a63d684b8ab380d5b47e9`. Rust dependency and standard-library notices accompany the binary in LICENSES/ardoisix-bases-wasm.txt.

The calendar and scoped contextual panels in `ardoisix-shell/` come from
Ardoisix revision `3af57667f97e552346f0527083299a9b73bf5c48`. The source
archive SHA-256 is `d44db39a6c1d8cdedbb805dfaa5c837b55425ed8ee277c5b8572d38a89f7a18e`.
The corresponding notices and integration contract are included as
`RIGHT-PANEL-LICENSE.md` and `RIGHT-PANEL-CONTRACT.md`.
