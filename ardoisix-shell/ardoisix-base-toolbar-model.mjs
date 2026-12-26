// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// Generated from ardoisix-base-toolbar-model.mts by scripts/build-shell.ts: edit the source, not this file.
export const FILE_PROPERTIES = ["file.name", "file.folder", "file.path", "file.ctime", "file.mtime", "file.size", "file.tags", "file.links"];
export const OPERATORS = [
  ["contains", "contient"],
  ["notContains", "ne contient pas"],
  ["equals", "est égal à"],
  ["differs", "est différent de"],
  ["greater", "est supérieur à"],
  ["less", "est inférieur à"],
  ["empty", "est vide"],
  ["filled", "n’est pas vide"]
];
export function isAdjusted(adjustment) {
  return Boolean(adjustment && (adjustment.sort || adjustment.groupBy !== undefined || adjustment.order || adjustment.filters?.length));
}
export function nextSort(sort, property) {
  const first = sort?.[0];
  if (first?.property !== property)
    return [{ property, descending: false }];
  return first.descending ? [] : [{ property, descending: true }];
}
export function propertyExpression(property) {
  const name = String(property);
  return /^(?:(?:file|note|formula)\.)?[\p{L}_][\p{L}\p{N}_]*$/u.test(name) ? name : `note[${JSON.stringify(name)}]`;
}
const literal = (value) => {
  const text = String(value ?? "").trim();
  return /^-?\d+(?:\.\d+)?$/.test(text) ? text : JSON.stringify(text);
};
export function filterExpression(property, operator, value) {
  const read = propertyExpression(property);
  const lower = JSON.stringify(String(value ?? "").trim().toLowerCase());
  switch (operator) {
    case "contains":
      return `${read}.toString().lower().contains(${lower})`;
    case "notContains":
      return `!${read}.toString().lower().contains(${lower})`;
    case "equals":
      return `${read} == ${literal(value)}`;
    case "differs":
      return `${read} != ${literal(value)}`;
    case "greater":
      return `${read} > ${literal(value)}`;
    case "less":
      return `${read} < ${literal(value)}`;
    case "empty":
      return `${read}.isEmpty()`;
    case "filled":
      return `!${read}.isEmpty()`;
    default:
      return null;
  }
}
const fold = (text) => String(text ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
export function cellText(cell) {
  if (!cell)
    return "";
  if (cell.kind === "list")
    return (cell.items ?? []).map(cellText).join(" ");
  return cell.text ?? cell.src ?? cell.name ?? "";
}
export function searchResult(result, query) {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length)
    return result;
  const keep = (row) => {
    const text = fold(row.cells.map(cellText).join(" "));
    return words.every((word) => text.includes(word));
  };
  const groups = result.groups.map((group) => ({ ...group, rows: group.rows.filter(keep) })).filter((group) => group.rows.length);
  return { ...result, groups, total: groups.reduce((sum, group) => sum + group.rows.length, 0) };
}
export function freeBasePath(paths, folder, name) {
  const taken = new Set(paths.map((path) => path.toLowerCase()));
  const stem = String(name ?? "").replace(/[\\/:*?"<>|#^[\]]/g, "-").replace(/\.base$/i, "").trim() || "Sans titre";
  const at = (stem) => [folder, `${stem}.base`].filter(Boolean).join("/");
  let path = at(stem);
  for (let index = 2;taken.has(path.toLowerCase()); index++)
    path = at(`${stem} ${index}`);
  return path;
}
export function embeddedBase(href) {
  if (!String(href ?? "").startsWith("wiki:!"))
    return null;
  let target = String(href).slice(6);
  try {
    target = decodeURIComponent(target);
  } catch {}
  const hash = target.indexOf("#");
  const file = hash < 0 ? target : target.slice(0, hash);
  return /\.base$/i.test(file.trim()) ? { file: file.trim(), view: hash < 0 ? null : target.slice(hash + 1).trim() || null } : null;
}
