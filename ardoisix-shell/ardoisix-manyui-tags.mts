// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later

// The experimental ManyUI tags panel (WEB-013): the pinned manyui-web package (ManyUI-rs,
// MIT) draws the document that the Rust panel builder (crates/panel-view) makes of the tags.
// Every file is checked against its pinned digest before it is used; any failure gives the
// reason, and the caller shows its usual panel.
import type {ManyUI} from './vendor/manyui-web/engine.js'
import type {mount as Mount} from './vendor/manyui-web/component.js'

/** The input of a panel document (crates/panel-view: src/document.rs, src/links.rs). */
export type PanelInput = Record<string, unknown>
/** Builds the JSON of a panel document from its input, or throws why not. */
export type Build = (input: PanelInput) => string
/** What loading gives: the checked package and builders, or why not. */
export type Loaded =
  | {ok: true, manyui: ManyUI, mount: typeof Mount, build: Build, buildLinks: Build}
  | {ok: false, reason: string}

type Entry = 'tags_document' | 'links_document'
type PanelBuilder = {memory: WebAssembly.Memory, reserve_input(length: number): number, output_ptr(): number} & Record<Entry, () => number>

/** The vendored package, vendor/manyui-web, and the SHA-256 of the files used. */
export const MANYUI_WEB = Object.freeze({
  revision: '49bb03899441',
  manifest: '1514bb5cda8f9e246b455527901f1749420674a9296817117eb4244024fe3c29',
  files: Object.freeze({
    'engine.js': '73a46c543a5722cd83290a67e81163a70701256d95c9dea7c8a2012c6a1c72a8',
    'component.js': '16fcf6e2affdb0b97be0bdcb0f46d2672d0325473a0c23ca84a7879c49e344a1',
    'manyui-web.css': 'bc01cd31071725e17c9f3c876f281e9321a2ae4e52e9604de9ebe344dabbe513',
    'manyui_web-49bb03899441-core-ebb59d91b0ab.wasm': '09483277a0f6c1675e25dca92f9209d4cd32b30fd1db71e49f0c4e97cfbf78cf',
  }),
})
/** The SHA-256 of panel-view.wasm, built by crates/panel-view/build.sh. */
export const PANEL_VIEW_SHA256 = '7f0023195706cabe9156b6ff7ca7a4c01b528a5bb8aa9bfe072d48dbd447dbb5'

const hex = (buffer: ArrayBuffer): string => [...new Uint8Array(buffer)].map(byte => byte.toString(16).padStart(2, '0')).join('')

async function verified(url: URL, digest: string): Promise<ArrayBuffer> {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`missing ${url.pathname}`)
  const bytes = await response.arrayBuffer()
  if (hex(await crypto.subtle.digest('SHA-256', bytes)) !== digest) throw new Error(`${url.pathname} does not match its digest`)
  return bytes
}

function builder(instance: WebAssembly.Instance, entry: Entry, refused: string): Build {
  const engine = instance.exports as unknown as PanelBuilder
  return input => {
    const bytes = new TextEncoder().encode(JSON.stringify(input))
    const address = engine.reserve_input(bytes.length)
    if (!address) throw new Error('the panel builder refused its input')
    new Uint8Array(engine.memory.buffer, address, bytes.length).set(bytes)
    const length = engine[entry]()
    if (!length) throw new Error(`the panel builder refused ${refused}`)
    return new TextDecoder().decode(new Uint8Array(engine.memory.buffer, engine.output_ptr(), length))
  }
}

let loading: Promise<Loaded> | null = null
// A variable, not import.meta.url itself: bundlers rewrite `new URL('…', import.meta.url)`,
// and this file is served as it is by every host.
const here = import.meta.url

/**
 * Load and check the package and the builder once: `{ok: true, manyui, mount, build, buildLinks}`, or
 * `{ok: false, reason}`. `base` is the folder of the package, for tests.
 */
export function loadManyUITags(base?: URL): Promise<Loaded> {
  if (base) return load(base)
  loading ??= load(new URL('./vendor/manyui-web/', here))
  return loading
}

async function load(base: URL): Promise<Loaded> {
  try {
    const {files} = MANYUI_WEB
    const wasmName = Object.keys(files).find(name => name.endsWith('.wasm')) as keyof typeof files
    const [engineBytes, componentBytes, , wasmBytes, panelBytes] = await Promise.all([
      verified(new URL('engine.js', base), files['engine.js']),
      verified(new URL('component.js', base), files['component.js']),
      verified(new URL('manyui-web.css', base), files['manyui-web.css']),
      verified(new URL(wasmName, base), files[wasmName]),
      verified(new URL('./panel-view.wasm', here), PANEL_VIEW_SHA256),
    ])
    // Imported from the same origin once checked (Tauri's CSP allows no blob: scripts).
    void engineBytes; void componentBytes
    const [{init}, {mount}] = await Promise.all([
      import(new URL('engine.js', base).href) as Promise<typeof import('./vendor/manyui-web/engine.js')>,
      import(new URL('component.js', base).href) as Promise<typeof import('./vendor/manyui-web/component.js')>,
    ])
    const manyui = await init(wasmBytes)
    const {instance} = await WebAssembly.instantiate(panelBytes)
    const href = new URL('manyui-web.css', base).href
    if (![...document.styleSheets].some(sheet => sheet.href === href)) {
      document.head.append(Object.assign(document.createElement('link'), {rel: 'stylesheet', href}))
    }
    return {ok: true, manyui, mount,
      build: builder(instance, 'tags_document', 'the tags (a tag or note path it cannot hold)'),
      buildLinks: builder(instance, 'links_document', 'the links (a path it cannot hold)')}
  } catch (error) {
    return {ok: false, reason: (error instanceof Error && error.message) || String(error)}
  }
}
