// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// Inserting a template into the open note: its text goes at the caret, and its properties
// join those of the note without replacing any. Pure functions over Markdown text.
// Generated from ardoisix-template-model.mts by scripts/build-shell.ts: edit the source, not this file.
export function splitFrontMatter(source) {
  const text = String(source).replace(/\r\n?/g, `
`);
  const found = /^---\n([\s\S]*?\n)?---(?:\n|$)/.exec(text);
  if (!found)
    return { yaml: "", body: String(source) };
  return { yaml: found[1] ?? "", body: text.slice(found[0].length) };
}
function blocks(yaml) {
  const found = [];
  for (const line of String(yaml).split(`
`)) {
    const key = /^(?:"([^"]+)"|'([^']+)'|([^\s#"'][^:]*?))\s*:(?:\s|$)/.exec(line);
    const last = found.at(-1);
    if (key)
      found.push({ key: key[1] ?? key[2] ?? key[3] ?? "", lines: [line] });
    else if (last && (/^\s/.test(line) || /^-/.test(line)))
      last.lines.push(line);
  }
  return found;
}
export function propertyKeys(yaml) {
  return blocks(yaml).map((block) => block.key);
}
export function templateInsertion(filled, present = []) {
  const { yaml, body } = splitFrontMatter(filled);
  const known = new Set(present.map((key) => String(key).toLowerCase()));
  const properties = blocks(yaml).filter((block) => !known.has(block.key.toLowerCase())).map((block) => block.lines.join(`
`).replace(/\s+$/, "") + `
`).join("");
  return { properties, body: body.replace(/^\n+/, "") };
}
