// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// Generated from ardoisix-manyui-tags.mts by scripts/build-shell.ts: edit the source, not this file.
export const MANYUI_WEB = Object.freeze({
  revision: "49bb03899441",
  manifest: "1514bb5cda8f9e246b455527901f1749420674a9296817117eb4244024fe3c29",
  files: Object.freeze({
    "engine.js": "73a46c543a5722cd83290a67e81163a70701256d95c9dea7c8a2012c6a1c72a8",
    "component.js": "16fcf6e2affdb0b97be0bdcb0f46d2672d0325473a0c23ca84a7879c49e344a1",
    "manyui-web.css": "bc01cd31071725e17c9f3c876f281e9321a2ae4e52e9604de9ebe344dabbe513",
    "manyui_web-49bb03899441-core-ebb59d91b0ab.wasm": "09483277a0f6c1675e25dca92f9209d4cd32b30fd1db71e49f0c4e97cfbf78cf"
  })
});
export const PANEL_VIEW_SHA256 = "7f0023195706cabe9156b6ff7ca7a4c01b528a5bb8aa9bfe072d48dbd447dbb5";
const hex = (buffer) => [...new Uint8Array(buffer)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
async function verified(url, digest) {
  const response = await fetch(url);
  if (!response.ok)
    throw new Error(`missing ${url.pathname}`);
  const bytes = await response.arrayBuffer();
  if (hex(await crypto.subtle.digest("SHA-256", bytes)) !== digest)
    throw new Error(`${url.pathname} does not match its digest`);
  return bytes;
}
function builder(instance, entry, refused) {
  const engine = instance.exports;
  return (input) => {
    const bytes = new TextEncoder().encode(JSON.stringify(input));
    const address = engine.reserve_input(bytes.length);
    if (!address)
      throw new Error("the panel builder refused its input");
    new Uint8Array(engine.memory.buffer, address, bytes.length).set(bytes);
    const length = engine[entry]();
    if (!length)
      throw new Error(`the panel builder refused ${refused}`);
    return new TextDecoder().decode(new Uint8Array(engine.memory.buffer, engine.output_ptr(), length));
  };
}
let loading = null;
const here = import.meta.url;
export function loadManyUITags(base) {
  if (base)
    return load(base);
  loading ??= load(new URL("./vendor/manyui-web/", here));
  return loading;
}
async function load(base) {
  try {
    const { files } = MANYUI_WEB;
    const wasmName = Object.keys(files).find((name) => name.endsWith(".wasm"));
    const [engineBytes, componentBytes, , wasmBytes, panelBytes] = await Promise.all([
      verified(new URL("engine.js", base), files["engine.js"]),
      verified(new URL("component.js", base), files["component.js"]),
      verified(new URL("manyui-web.css", base), files["manyui-web.css"]),
      verified(new URL(wasmName, base), files[wasmName]),
      verified(new URL("./panel-view.wasm", here), PANEL_VIEW_SHA256)
    ]);
    const [{ init }, { mount }] = await Promise.all([
      import(new URL("engine.js", base).href),
      import(new URL("component.js", base).href)
    ]);
    const manyui = await init(wasmBytes);
    const { instance } = await WebAssembly.instantiate(panelBytes);
    const href = new URL("manyui-web.css", base).href;
    if (![...document.styleSheets].some((sheet) => sheet.href === href)) {
      document.head.append(Object.assign(document.createElement("link"), { rel: "stylesheet", href }));
    }
    return {
      ok: true,
      manyui,
      mount,
      build: builder(instance, "tags_document", "the tags (a tag or note path it cannot hold)"),
      buildLinks: builder(instance, "links_document", "the links (a path it cannot hold)")
    };
  } catch (error) {
    return { ok: false, reason: error instanceof Error && error.message || String(error) };
  }
}
