// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// Generated from ardoisix-note-picker-model.mts by scripts/build-shell.ts: edit the source, not this file.
import { fold } from "./ardoisix-fold.mjs";
const TEMPLATES = /(^|\/)[^\p{L}\p{N}\/]*(templates?|mod[eèé]les?)\//iu;
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
export const noteLabel = (path) => String(path).replace(/\.md$/i, "");
function templateTest(folder) {
  const chosen = typeof folder === "string" ? folder.trim().replace(/^\/+|\/+$/g, "") : "";
  if (!chosen)
    return (path) => TEMPLATES.test(path);
  const prefix = `${chosen.toLocaleLowerCase()}/`;
  return (path) => String(path).toLocaleLowerCase().startsWith(prefix);
}
export function matchNotes(paths, query, { templatesFirst = false } = {}) {
  const words = fold(query).split(/\s+/).filter(Boolean);
  const template = templatesFirst === false ? () => false : templateTest(templatesFirst);
  const scored = [];
  for (const path of paths) {
    const label = fold(noteLabel(path));
    if (!words.every((word) => label.includes(word)))
      continue;
    const name = label.slice(label.lastIndexOf("/") + 1);
    const inName = words.length > 0 && words.every((word) => name.includes(word));
    scored.push([(template(path) ? 0 : 2) + (inName || !words.length ? 0 : 1), path]);
  }
  scored.sort((a, b) => a[0] - b[0] || collator.compare(a[1], b[1]));
  return scored.map(([, path]) => path);
}
