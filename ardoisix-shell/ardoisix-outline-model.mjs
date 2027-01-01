// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// The outline of a note (WEB-022): the headings of its Markdown source, their indent and the
// empty state of the panel. Pure: the panel (`ardoisix-outline.mts`) reads the note shown.
// Generated from ardoisix-outline-model.mts by scripts/build-shell.ts: edit the source, not this file.
const FRONT_MATTER = /^\uFEFF?---[ \t]*\r?\n[\s\S]*?\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/;
const FENCE = /^ {0,3}(`{3,}|~{3,})(.*)$/;
const ATX = /^ {0,3}(#{1,6})(?:[ \t]+(.*))?$/;
export function markdownHeadings(source) {
  const headings = [];
  const front = FRONT_MATTER.exec(source);
  let offset = front ? front[0].length : 0;
  let fence = null;
  for (const raw of source.slice(offset).split(`
`)) {
    const line = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
    if (fence) {
      if (new RegExp(`^ {0,3}${fence[0] === "`" ? "`" : "~"}{${fence.length},}[ \\t]*$`).test(line))
        fence = null;
    } else {
      const opening = FENCE.exec(line);
      if (opening && !(opening[1][0] === "`" && opening[2].includes("`")))
        fence = opening[1];
      else {
        const match = ATX.exec(line);
        const text = match && (match[2] ?? "").trim().replace(/(^|[ \t]+)#+$/, "").trim();
        if (match && text)
          headings.push({ level: match[1].length, text, offset });
      }
    }
    offset += raw.length + 1;
  }
  return headings;
}
export function headingIndents(headings) {
  const top = Math.min(...headings.map((heading) => heading.level));
  return headings.map((heading) => heading.level - top);
}
export function sameHeadings(a, b) {
  return a.length === b.length && a.every((heading, i) => heading.level === b[i].level && heading.text === b[i].text);
}
export function outlineMessage(shown, count) {
  if (!shown)
    return "Aucune note ouverte.";
  return count ? "" : "Aucun titre dans cette note.";
}
export function lineOf(source, offset) {
  return source.slice(0, offset).split(`
`).length - 1;
}
