// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// Generated from ardoisix-property-links-model.mts by scripts/build-shell.ts: edit the source, not this file.
import { fold } from "./ardoisix-fold.mjs";
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
const label = (path) => String(path).replace(/\.md$/i, "");
const nameOf = (path) => label(path).slice(label(path).lastIndexOf("/") + 1);
export function linkQuery(text, caret) {
  const before = String(text).slice(0, caret);
  const from = before.lastIndexOf("[[");
  if (from < 0 || before.lastIndexOf("]]") > from)
    return null;
  const query = before.slice(from + 2);
  return /[|\n\]]/.test(query) ? null : { from, query };
}
export function suggestLinks(paths, query, limit = 30) {
  const folded = fold(query).trim();
  const words = folded.split(/\s+/).filter(Boolean);
  const scored = [];
  for (const path of paths) {
    const whole = fold(label(path));
    if (!words.every((word) => whole.includes(word)))
      continue;
    const name = fold(nameOf(path));
    const score = !words.length || name.startsWith(folded) ? 0 : words.every((word) => name.includes(word)) ? 1 : 2;
    scored.push([score, path]);
  }
  scored.sort((a, b) => a[0] - b[0] || collator.compare(nameOf(a[1]), nameOf(b[1])) || collator.compare(a[1], b[1]));
  return scored.slice(0, limit).map(([, path]) => path);
}
export function linkText(path, paths) {
  const markdown = /\.md$/i.test(path);
  const name = markdown ? nameOf(path) : String(path).split("/").pop() ?? "";
  const key = name.toLowerCase();
  const twins = paths.filter((other) => (/\.md$/i.test(other) ? nameOf(other) : String(other).split("/").pop() ?? "").toLowerCase() === key);
  return `[[${twins.length > 1 ? markdown ? label(path) : path : name}]]`;
}
export function insertLink(text, from, caret, link) {
  let rest = String(text).slice(caret);
  rest = rest.replace(/^[^\]\n|]*\]\]/, "");
  return { text: String(text).slice(0, from) + link + rest, caret: from + link.length };
}
const decode = (text) => {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
};
const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", apos: "'", nbsp: " " };
const entities = (text) => String(text).replace(/&(amp|lt|gt|quot|#39|apos|nbsp);/g, (_, name) => ENTITIES[name] ?? "");
export function bracketTyped(before, selected, after) {
  if (!selected)
    return null;
  const name = selected.trim();
  if (before.endsWith("[") && after.startsWith("]") && name && !/[[\]|#\n]/.test(name))
    return { kind: "link", name };
  return { kind: "wrap" };
}
export function wikiText(href, text) {
  const embed = href.startsWith("wiki:!");
  const target = decode(href.slice(embed ? 6 : 5));
  const shown = String(text ?? "").trim();
  const plain = !shown || shown === target || shown === target.split("/").pop() || shown === target.replace(/\.md$/i, "");
  return `${embed ? "!" : ""}[[${target}${plain ? "" : `|${shown}`}]]`;
}
export function droppedLinks({ html = "", text = "", uris = "" } = {}, paths = []) {
  const links = [];
  const add = (link) => {
    if (link && !links.includes(link))
      links.push(link);
  };
  for (const match of String(html).matchAll(/<a\b[^>]*\bhref="(wiki:[^"]*)"[^>]*>([\s\S]*?)<\/a>/gi)) {
    add(wikiText(entities(match[1]), entities(match[2].replace(/<[^>]*>/g, ""))));
  }
  if (!links.length)
    for (const match of String(text).matchAll(/!?\[\[([^\]\n]+)\]\]/g))
      add(`[[${match[1].trim()}]]`);
  if (!links.length) {
    const typed = String(text).trim().toLowerCase();
    const path = typed && paths.find((candidate) => candidate.toLowerCase() === typed || candidate.toLowerCase() === `${typed}.md`);
    if (path)
      add(linkText(path, paths));
  }
  if (!links.length) {
    for (const word of `${uris}
${text}`.split(/\s+/))
      if (/^https?:\/\/\S+$/i.test(word))
        add(word);
  }
  return links;
}
const bare = (value) => fold(String(value).replace(/^\[\[([^\]|]*)(\|[^\]]*)?\]\]$/, "$1").replace(/^#/, "")).trim();
export function suggestValues(values, typed, present = [], limit = 50) {
  const wanted = fold(typed).trim();
  const there = new Set(present.map(bare));
  return values.filter((item) => {
    const text = fold(item.value);
    return !there.has(bare(item.value)) && text.includes(wanted) && !(wanted && text === wanted);
  }).slice(0, limit);
}
