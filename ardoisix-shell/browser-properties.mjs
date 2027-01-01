// SPDX-FileCopyrightText: 2027 Progressive Web Office contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Generated from browser-properties.mts by scripts/build-shell.ts: edit the source, not this file.
let compiled;
async function loadEngine() {
  if (compiled)
    return compiled;
  const response = await fetch(new URL("../src/base-view.wasm", import.meta.url));
  if (!response.ok)
    throw new Error("Cannot read the Ardoisix engine");
  return compiled = await WebAssembly.compile(await response.arrayBuffer());
}
function byCodePoint(a, b) {
  const x = a[Symbol.iterator](), y = b[Symbol.iterator]();
  for (;; ) {
    const p = x.next(), q = y.next();
    if (p.done || q.done)
      return p.done === q.done ? 0 : p.done ? -1 : 1;
    const d = p.value.codePointAt(0) - q.value.codePointAt(0);
    if (d)
      return d;
  }
}
const byHostPath = (a, b) => byCodePoint(a.normalize("NFC").toLowerCase(), b.normalize("NFC").toLowerCase()) || byCodePoint(a, b);
const MAX_NOTE = 8 * 1024 * 1024;
export async function indexProperties(notes, signal, load = loadEngine) {
  signal.throwIfAborted();
  const module = await load();
  signal.throwIfAborted();
  const engine = new WebAssembly.Instance(module).exports;
  const encoder = new TextEncoder, decoder = new TextDecoder("utf-8", { fatal: true });
  function write(key, source = "") {
    const name = encoder.encode(key);
    const bytes = encoder.encode(source.length <= MAX_NOTE ? source : "");
    const body = bytes.length <= MAX_NOTE ? bytes : new Uint8Array;
    const length = name.length + body.length;
    const address = engine.reserve_property_input(length);
    if (!address)
      throw new Error("Ardoisix input too large");
    const view = new Uint8Array(engine.memory.buffer, address, length);
    view.set(name);
    view.set(body, name.length);
    return name.length;
  }
  function read(length) {
    if (!length)
      throw new Error("Invalid Ardoisix response");
    return JSON.parse(decoder.decode(new Uint8Array(engine.memory.buffer, engine.output_ptr(), length)));
  }
  const markdown = Array.from(notes).filter((note) => /\.md$/i.test(note.path)).sort((a, b) => byHostPath(a.path, b.path));
  let count = 0, processed = 0;
  for (const { path, source } of markdown) {
    if (processed && processed % 512 === 0)
      await new Promise((resolve) => setTimeout(resolve, 0));
    signal.throwIfAborted();
    count = engine.add_note(write(path, source));
    if (!count)
      throw new Error("Invalid Ardoisix note");
    processed++;
  }
  return {
    notes: count,
    properties: read(engine.list_properties()),
    values(name) {
      signal.throwIfAborted();
      write(name);
      return read(engine.list_values());
    }
  };
}
