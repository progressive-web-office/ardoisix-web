// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later

// Arrangement of the ribbon: its buttons, in the order the user chose, some of them
// hidden, others kept in folders and subfolders shown as one button opening a menu.
// The layout is a device setting (`ribbonLayout`): a list of nodes, `{item}` for a
// button and `{folder, icon?, items}` for a folder; `null` keeps the default.
// Buttons not named by the layout (a new extension) take their default place at the end.

/** Folders nest at most this deep (a folder, its subfolders and theirs). */
export const MAX_DEPTH = 3
export const MAX_NODES = 400
export const MAX_NAME = 64
/** An extension with at least this many buttons has them in a folder by default. */
export const GROUP_FROM = 3

/** Default arrangement of `items` ([{id, plugin?, pluginName?}]). */
export function defaultLayout(items) {
  const counts = new Map()
  for (const item of items) if (item.plugin) counts.set(item.plugin, (counts.get(item.plugin) ?? 0) + 1)
  const nodes = []
  const folders = new Map()
  for (const item of items) {
    if (!item.plugin || counts.get(item.plugin) < GROUP_FROM) { nodes.push({item: item.id}); continue }
    let folder = folders.get(item.plugin)
    if (!folder) {
      folder = {folder: item.pluginName || item.plugin, items: []}
      folders.set(item.plugin, folder)
      nodes.push(folder)
    }
    folder.items.push({item: item.id})
  }
  return nodes
}

const isFolder = node => node && typeof node.folder === 'string'

/** Identifiers of the buttons a layout names, at any depth. */
function named(nodes, found = new Set()) {
  for (const node of nodes ?? []) {
    if (isFolder(node)) named(node.items, found)
    else if (typeof node?.item === 'string') found.add(node.item)
  }
  return found
}

/**
 * The full layout to edit: the saved one, without unknown or repeated buttons, followed
 * by the buttons it does not name in their default arrangement. Empty folders stay.
 */
export function completeLayout(items, layout) {
  const known = new Set(items.map(item => item.id))
  const seen = new Set()
  const clean = nodes => (Array.isArray(nodes) ? nodes : []).flatMap(node => {
    if (isFolder(node)) {
      const folder = {folder: node.folder, items: clean(node.items)}
      if (node.icon) folder.icon = node.icon
      return [folder]
    }
    if (typeof node?.item !== 'string' || !known.has(node.item) || seen.has(node.item)) return []
    seen.add(node.item)
    return [{item: node.item}]
  })
  if (!Array.isArray(layout)) return defaultLayout(items)
  const kept = clean(layout)
  const placed = named(kept)
  return [...kept, ...defaultLayout(items.filter(item => !placed.has(item.id)))]
}

/**
 * What the ribbon shows: buttons (`{kind: 'item', item}`) and folders (`{kind: 'folder',
 * name, icon, children}`) without hidden buttons or empty folders.
 */
export function arrangeRibbon(items, layout, hidden = []) {
  const byId = new Map(items.map(item => [item.id, item]))
  const off = new Set(hidden)
  const shown = nodes => nodes.flatMap(node => {
    if (isFolder(node)) {
      const children = shown(node.items)
      return children.length ? [{kind: 'folder', name: node.folder, icon: node.icon ?? '', children}] : []
    }
    return off.has(node.item) ? [] : [{kind: 'item', item: byId.get(node.item)}]
  })
  return shown(completeLayout(items, layout))
}

// --- Editing: nodes are found by their path, the indexes from the root ----------------
const clone = nodes => structuredClone(nodes)
function siblings(nodes, path) {
  let list = nodes
  for (const index of path.slice(0, -1)) list = list[index]?.items
  return Array.isArray(list) ? list : null
}
export function nodeAt(nodes, path) {
  return siblings(nodes, path)?.[path.at(-1)] ?? null
}
/** Depth of the folders inside `node`, itself included. */
function folderDepth(node) {
  return isFolder(node) ? 1 + Math.max(0, ...node.items.map(folderDepth)) : 0
}

/** Moves the node at `path` by `delta` among its siblings. */
export function moveNode(nodes, path, delta) {
  const next = clone(nodes)
  const list = siblings(next, path)
  const from = path.at(-1), to = from + delta
  if (!list || to < 0 || to >= list.length) return nodes
  list.splice(to, 0, ...list.splice(from, 1))
  return next
}

/** Puts the node at `path` at the end of the folder at `folder` (`[]` for the ribbon). */
export function moveInto(nodes, path, folder) {
  const node = nodeAt(nodes, path)
  if (!node) return nodes
  const inside = folder.length >= path.length && path.every((index, at) => folder[at] === index)
  const target = folder.length ? nodeAt(nodes, folder) : {items: nodes}
  if (inside || !target || (folder.length && !isFolder(target))) return nodes
  if (folder.length + folderDepth(node) > MAX_DEPTH) return nodes
  const parent = path.slice(0, -1)
  if (parent.length === folder.length && parent.every((index, at) => folder[at] === index)) return nodes
  const next = clone(nodes)
  const moved = clone(node)
  const destination = folder.length ? nodeAt(next, folder) : {items: next}
  destination.items.push(moved)
  // Removed after the insertion, the paths of the destination stay right.
  const list = siblings(next, path)
  list.splice(list.indexOf(nodeAt(next, path)), 1)
  return next
}

export function validName(name) {
  const text = String(name ?? '').trim()
  return text.length > 0 && [...text].length <= MAX_NAME
}

/** Adds an empty folder at the end of the folder at `parent`. */
export function addFolder(nodes, name, parent = []) {
  if (!validName(name) || parent.length >= MAX_DEPTH) return nodes
  const next = clone(nodes)
  const target = parent.length ? nodeAt(next, parent) : {items: next}
  if (!target || (parent.length && !isFolder(target))) return nodes
  target.items.push({folder: name.trim(), items: []})
  return next
}

/** Renames the folder at `path`; `icon` is a short text (an emoji) or empty. */
export function renameFolder(nodes, path, name, icon = '') {
  if (!validName(name) || !isFolder(nodeAt(nodes, path))) return nodes
  const next = clone(nodes)
  const folder = nodeAt(next, path)
  folder.folder = name.trim()
  const glyph = [...String(icon).trim()].slice(0, 4).join('')
  if (glyph) folder.icon = glyph; else delete folder.icon
  return next
}

/** Removes the folder at `path`; what it held takes its place. */
export function removeFolder(nodes, path) {
  const folder = nodeAt(nodes, path)
  if (!isFolder(folder)) return nodes
  const next = clone(nodes)
  siblings(next, path).splice(path.at(-1), 1, ...clone(folder.items))
  return next
}

/** Every folder with its path and its name preceded by those of its parents. */
export function foldersOf(nodes, path = [], names = []) {
  return nodes.flatMap((node, index) => isFolder(node)
    ? [{path: [...path, index], name: [...names, node.folder].join(' › ')},
      ...foldersOf(node.items, [...path, index], [...names, node.folder])]
    : [])
}

/** Whether a layout is well formed and within its limits. */
export function validLayout(nodes) {
  let count = 0
  const valid = (list, depth) => Array.isArray(list) && list.every(node => {
    count += 1
    if (isFolder(node)) return depth < MAX_DEPTH && validName(node.folder) && valid(node.items, depth + 1)
    return typeof node?.item === 'string' && node.item.length > 0 && node.item.length <= 200
  })
  return valid(nodes, 0) && count <= MAX_NODES
}
