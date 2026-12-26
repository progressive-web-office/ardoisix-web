// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// Generated from ardoisix-format-bar-model.mts by scripts/build-shell.ts: edit the source, not this file.
export const FORMAT_TOOLS = Object.freeze([
  { id: "undo", label: "Annuler", source: "pwo", key: "common.undo" },
  { id: "redo", label: "Rétablir", source: "pwo", key: "common.redo" },
  { id: "style", label: "Style du paragraphe (titres, citation, code…)", source: "pwo", key: "style" },
  { id: "bold", label: "Gras", source: "pwo", key: "common.bold" },
  { id: "italic", label: "Italique", source: "pwo", key: "common.italic" },
  { id: "underline", label: "Souligné", source: "pwo", key: "common.underline" },
  { id: "strike", label: "Barré", source: "pwo", key: "common.strike" },
  { id: "code", label: "Code dans le texte", source: "pwo", key: "doc.inlineCode" },
  { id: "clear", label: "Effacer la mise en forme", source: "pwo", key: "fmt.clear", glyph: "T̸" },
  { id: "bullets", label: "Liste à puces", source: "pwo", key: "common.bullets" },
  { id: "numbering", label: "Liste numérotée", source: "pwo", key: "common.numbering" },
  { id: "wikilink", label: "Lien vers une note [[ ]]", source: "own", text: "[[ ]]" },
  { id: "link", label: "Lien web", source: "pwo", key: "doc.insertLink" },
  { id: "table", label: "Tableau", source: "pwo", key: "doc.insertTable" },
  { id: "equation", label: "Équation", source: "own", text: "∑" },
  { id: "drawing", label: "Croquis à main levée", source: "own", text: "✎", late: true },
  { id: "image", label: "Insérer une image", source: "pwo", key: "common.insertImage", late: true },
  { id: "diagram", label: "Dessin ou schéma…", source: "pwo", key: "draw.insert", late: true },
  { id: "rule", label: "Ligne de séparation", source: "pwo", key: "doc.insertRule" },
  { id: "find", label: "Rechercher dans la note", source: "pwo", key: "find.title" }
]);
export const DEFAULT_FORMAT_BAR = Object.freeze([
  "wikilink",
  "link",
  "style",
  "bold",
  "italic",
  "strike",
  "code",
  "bullets",
  "numbering",
  "table",
  "equation",
  "drawing"
]);
const KNOWN = new Set(FORMAT_TOOLS.map((tool) => tool.id));
export const FORMAT_BAR_MODES = Object.freeze(["always", "typing", "hidden"]);
export function formatBarMode(saved) {
  if (saved === false)
    return "hidden";
  return FORMAT_BAR_MODES.find((mode) => mode === saved) ?? "always";
}
export function formatBarItems(saved) {
  if (!Array.isArray(saved))
    return [...DEFAULT_FORMAT_BAR];
  return [...new Set(saved.filter((id) => KNOWN.has(id)))];
}
export function withNewTools(saved, seen) {
  const all = FORMAT_TOOLS.map((tool) => tool.id);
  if (!Array.isArray(saved))
    return { items: saved ?? null, seen: all };
  const offered = new Set(seen ?? FORMAT_TOOLS.filter((tool) => !tool.late).map((tool) => tool.id));
  const items = [...saved];
  DEFAULT_FORMAT_BAR.forEach((id, at) => {
    if (offered.has(id) || items.includes(id))
      return;
    const before = DEFAULT_FORMAT_BAR.slice(0, at).reverse().find((other) => items.includes(other));
    items.splice(before ? items.indexOf(before) + 1 : items.length, 0, id);
  });
  return { items, seen: all };
}
export function toggleTool(items, id, shown) {
  const rest = items.filter((item) => item !== id);
  return shown && KNOWN.has(id) ? [...rest, id] : rest;
}
export function moveTool(items, id, delta) {
  const from = items.indexOf(id);
  if (from < 0)
    return [...items];
  const to = Math.max(0, Math.min(items.length - 1, from + delta));
  const next = items.filter((item) => item !== id);
  next.splice(to, 0, id);
  return next;
}
export function wikiName(path, paths) {
  const bare = String(path).replace(/\.md$/i, "");
  const name = bare.split("/").at(-1) ?? "";
  const same = [...paths].filter((other) => (String(other).replace(/\.md$/i, "").split("/").at(-1) ?? "").toLowerCase() === name.toLowerCase());
  return same.length > 1 ? bare : name;
}
export const KEYBOARD_BAR = Object.freeze([
  { id: "insert", label: "Insérer", glyph: "＋" },
  { id: "commands", label: "Commandes", glyph: "⌘" },
  { id: "wikilink", label: "Lien vers une note", glyph: "[[ ]]" },
  { id: "undo", label: "Annuler", glyph: "↶" },
  { id: "redo", label: "Rétablir", glyph: "↷" },
  { id: "format", label: "Mise en forme", glyph: "Aa" },
  { id: "close", label: "Fermer le clavier", glyph: "⌄" }
]);
export const INSERT_TOOLS = Object.freeze(["image", "drawing", "table", "equation", "diagram", "rule"]);
export const PANEL_TOOLS = Object.freeze([
  "bold",
  "italic",
  "underline",
  "strike",
  "code",
  "clear",
  "bullets",
  "numbering",
  "outdent",
  "indent"
]);
export function panelStyles(values) {
  return ["normal", "h1", "h2", "h3", "h4", "h5"].filter((value) => values.includes(value));
}
