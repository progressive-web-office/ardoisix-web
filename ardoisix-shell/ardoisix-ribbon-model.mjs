// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// Generated from ardoisix-ribbon-model.mts by scripts/build-shell.ts: edit the source, not this file.
export const MAX_DEPTH = 3;
export const MAX_NODES = 400;
export const MAX_NAME = 64;
export const GROUP_FROM = 3;
export function defaultLayout(items) {
  const counts = new Map;
  for (const item of items)
    if (item.plugin)
      counts.set(item.plugin, (counts.get(item.plugin) ?? 0) + 1);
  const nodes = [];
  const folders = new Map;
  for (const item of items) {
    if (!item.plugin || (counts.get(item.plugin) ?? 0) < GROUP_FROM) {
      nodes.push({ item: item.id });
      continue;
    }
    let folder = folders.get(item.plugin);
    if (!folder) {
      folder = { folder: item.pluginName || item.plugin, items: [] };
      folders.set(item.plugin, folder);
      nodes.push(folder);
    }
    folder.items.push({ item: item.id });
  }
  return nodes;
}
const isFolder = (node) => typeof node?.folder === "string";
function named(nodes, found = new Set) {
  for (const node of nodes ?? []) {
    if (isFolder(node))
      named(node.items, found);
    else if (typeof node?.item === "string")
      found.add(node.item);
  }
  return found;
}
export function completeLayout(items, layout) {
  const known = new Set(items.map((item) => item.id));
  const seen = new Set;
  const clean = (nodes) => (Array.isArray(nodes) ? nodes : []).flatMap((node) => {
    if (isFolder(node)) {
      const folder = { folder: node.folder, items: clean(node.items) };
      if (node.icon)
        folder.icon = node.icon;
      return [folder];
    }
    const item = node?.item;
    if (typeof item !== "string" || !known.has(item) || seen.has(item))
      return [];
    seen.add(item);
    return [{ item }];
  });
  if (!Array.isArray(layout))
    return defaultLayout(items);
  const kept = clean(layout);
  const placed = named(kept);
  return [...kept, ...defaultLayout(items.filter((item) => !placed.has(item.id)))];
}
export function arrangeRibbon(items, layout, hidden = []) {
  const byId = new Map(items.map((item) => [item.id, item]));
  const off = new Set(hidden);
  const shown = (nodes) => nodes.flatMap((node) => {
    if (isFolder(node)) {
      const children = shown(node.items);
      return children.length ? [{ kind: "folder", name: node.folder, icon: node.icon ?? "", children }] : [];
    }
    return off.has(node.item) ? [] : [{ kind: "item", item: byId.get(node.item) }];
  });
  return shown(completeLayout(items, layout));
}
const clone = (nodes) => structuredClone(nodes);
function siblings(nodes, path) {
  let list = nodes;
  for (const index of path.slice(0, -1))
    list = list?.[index]?.items;
  return Array.isArray(list) ? list : null;
}
export function nodeAt(nodes, path) {
  return siblings(nodes, path)?.[path.at(-1) ?? -1] ?? null;
}
function folderDepth(node) {
  return isFolder(node) ? 1 + Math.max(0, ...node.items.map(folderDepth)) : 0;
}
export function moveNode(nodes, path, delta) {
  const next = clone(nodes);
  const list = siblings(next, path);
  const from = path.at(-1) ?? -1, to = from + delta;
  if (!list || to < 0 || to >= list.length)
    return nodes;
  list.splice(to, 0, ...list.splice(from, 1));
  return next;
}
export function moveInto(nodes, path, folder) {
  const node = nodeAt(nodes, path);
  if (!node)
    return nodes;
  const inside = folder.length >= path.length && path.every((index, at) => folder[at] === index);
  const target = folder.length ? nodeAt(nodes, folder) : { items: nodes };
  if (inside || !target || folder.length && !isFolder(target))
    return nodes;
  if (folder.length + folderDepth(node) > MAX_DEPTH)
    return nodes;
  const parent = path.slice(0, -1);
  if (parent.length === folder.length && parent.every((index, at) => folder[at] === index))
    return nodes;
  const next = clone(nodes);
  const moved = clone(node);
  const destination = folder.length ? nodeAt(next, folder) : { items: next };
  destination.items.push(moved);
  const list = siblings(next, path);
  list.splice(list.indexOf(nodeAt(next, path)), 1);
  return next;
}
export function validName(name) {
  const text = String(name ?? "").trim();
  return text.length > 0 && [...text].length <= MAX_NAME;
}
export function addFolder(nodes, name, parent = []) {
  if (!validName(name) || parent.length >= MAX_DEPTH)
    return nodes;
  const next = clone(nodes);
  const target = parent.length ? nodeAt(next, parent) : { items: next };
  if (!target || !("items" in target) || parent.length && !isFolder(target))
    return nodes;
  target.items.push({ folder: name.trim(), items: [] });
  return next;
}
export function renameFolder(nodes, path, name, icon = "") {
  if (!validName(name) || !isFolder(nodeAt(nodes, path)))
    return nodes;
  const next = clone(nodes);
  const folder = nodeAt(next, path);
  folder.folder = name.trim();
  const glyph = [...String(icon).trim()].slice(0, 4).join("");
  if (glyph)
    folder.icon = glyph;
  else
    delete folder.icon;
  return next;
}
export function removeFolder(nodes, path) {
  const folder = nodeAt(nodes, path);
  if (!isFolder(folder))
    return nodes;
  const next = clone(nodes);
  siblings(next, path).splice(path.at(-1) ?? -1, 1, ...clone(folder.items));
  return next;
}
export function foldersOf(nodes, path = [], names = []) {
  return nodes.flatMap((node, index) => isFolder(node) ? [
    { path: [...path, index], name: [...names, node.folder].join(" › ") },
    ...foldersOf(node.items, [...path, index], [...names, node.folder])
  ] : []);
}
export function validLayout(nodes) {
  let count = 0;
  const valid = (list, depth) => Array.isArray(list) && list.every((node) => {
    count += 1;
    if (isFolder(node))
      return depth < MAX_DEPTH && validName(node.folder) && valid(node.items, depth + 1);
    const item = node?.item;
    return typeof item === "string" && item.length > 0 && item.length <= 200;
  });
  return valid(nodes, 0) && count <= MAX_NODES;
}
