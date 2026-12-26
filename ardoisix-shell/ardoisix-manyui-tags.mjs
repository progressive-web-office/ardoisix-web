// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// Generated from ardoisix-manyui-tags.mts by scripts/build-shell.ts: edit the source, not this file.
export const MANYUI_WEB = Object.freeze({
  revision: "1c7fbb7294a7",
  manifest: "42348bb44a40aa8ec93d69b547f1ddb8fb8d666927852bb4c7507e45555ac0da",
  files: Object.freeze({
    "engine.js": "73a46c543a5722cd83290a67e81163a70701256d95c9dea7c8a2012c6a1c72a8",
    "component.js": "7d5b1453e6eef82fdc7f3f33a6ccf6e13d912d63691a0983615bfb7f5381c7c4",
    "manyui-web.css": "6b8099f8a6bd79f0009dc4ff4567b3b376efcce204b37c90be17858c69d81c75",
    "manyui_web-1c7fbb7294a7-core-ebb59d91b0ab.wasm": "6750a69caeac625919968ffd538c37409a3ffc822e422a536245563020cfbe67"
  })
});
export const PANEL_VIEW_SHA256 = "00271e15507d7d38f6b61af96fa0589ca0cd76dcc74e8aad631cb9c8435206cc";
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
      buildLinks: builder(instance, "links_document", "the links (a path it cannot hold)"),
      buildBacklinks: builder(instance, "backlinks_document", "the incoming links (a path it cannot hold)")
    };
  } catch (error) {
    return { ok: false, reason: error instanceof Error && error.message || String(error) };
  }
}
