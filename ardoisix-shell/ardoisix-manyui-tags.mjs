// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// Generated from ardoisix-manyui-tags.mts by scripts/build-shell.ts: edit the source, not this file.
export const MANYUI_WEB = Object.freeze({
  revision: "7b15015dd735",
  manifest: "8220b4ede2579f61ebf0b9bebb6cddd7af3013034a87ef363cd26ed3cca23b5c",
  files: Object.freeze({
    "engine.js": "74a60f4768098127d78304cf31a5d824bff27e2654b33b123f69e61f5ac9f94f",
    "component.js": "e98e60bd383adaeb8024b9d860db38901823612a7715678fb220090a257ba624",
    "manyui-web.css": "3cd7624d364f764579bd6bc36995659a391be732d976328ada768e2b4cfdb492",
    "manyui_web-7b15015dd735-core-ebb59d91b0ab.wasm": "09483277a0f6c1675e25dca92f9209d4cd32b30fd1db71e49f0c4e97cfbf78cf"
  })
});
export const PANEL_VIEW_SHA256 = "224d1e21cca366f51d5a6e554cadff0ef9ddb0eba0044e44233718b791235021";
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
function builder(instance) {
  const engine = instance.exports;
  return (input) => {
    const bytes = new TextEncoder().encode(JSON.stringify(input));
    const address = engine.reserve_input(bytes.length);
    if (!address)
      throw new Error("the panel builder refused its input");
    new Uint8Array(engine.memory.buffer, address, bytes.length).set(bytes);
    const length = engine.tags_document();
    if (!length)
      throw new Error("the panel builder refused the tags (a tag or note path it cannot hold)");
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
    return { ok: true, manyui, mount, build: builder(instance) };
  } catch (error) {
    return { ok: false, reason: error instanceof Error && error.message || String(error) };
  }
}
