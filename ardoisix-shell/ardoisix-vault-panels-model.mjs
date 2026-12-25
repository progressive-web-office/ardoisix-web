// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later

// What the side panels over the whole vault show: the tree of tags, the properties and
// the outgoing links of the open note, from the summary and the graph of the vault read
// by the Rust side.
import {normalize} from './ardoisix-graph-model.mjs'

const collator = new Intl.Collator('fr', {sensitivity: 'base', numeric: true})

/**
 * Tags `a/b/c` as a tree. Each node has its `name` (last part), its whole `tag`, the
 * notes using exactly it (`count`), and `total`, its count plus those of its children.
 */
export function tagTree(tags) {
  const roots = new Map()
  const make = (name, tag) => ({name, tag, count: 0, total: 0, children: new Map()})
  for (const {name, count} of tags ?? []) {
    const parts = String(name).split('/').filter(Boolean)
    let level = roots
    let node = null
    parts.forEach((part, index) => {
      const key = part.toLowerCase()
      if (!level.has(key)) level.set(key, make(part, parts.slice(0, index + 1).join('/')))
      node = level.get(key)
      level = node.children
    })
    if (node) node.count += Number(count) || 0
  }
  const finish = level => [...level.values()].map(node => {
    const children = finish(node.children)
    return {...node, children, total: node.count + children.reduce((sum, child) => sum + child.total, 0)}
  }).sort((a, b) => collator.compare(a.name, b.name))
  return finish(roots)
}

/** Most tags listed in a vault summary, as the Ardoisix vault summary keeps. */
export const MAX_SUMMARY_ITEMS = 10_000

/** Compare by Unicode code points, as Rust compares strings (not by UTF-16 units). */
function byCodePoint(a, b) {
  const x = a[Symbol.iterator](), y = b[Symbol.iterator]()
  for (;;) {
    const p = x.next(), q = y.next()
    if (p.done || q.done) return p.done === q.done ? 0 : p.done ? -1 : 1
    const d = p.value.codePointAt(0) - q.value.codePointAt(0)
    if (d) return d
  }
}
/** The order of the Ardoisix hosts' note lists: NFC lower-case path, then the path itself. */
const byHostPath = (a, b) => byCodePoint(a.normalize('NFC').toLowerCase(), b.normalize('NFC').toLowerCase()) || byCodePoint(a, b)

/**
 * The vault summary from a link graph whose notes carry their tags, with the rules of the
 * Ardoisix vault summary: Markdown notes only, each tag once per note ignoring case (tags
 * are not normalised), named as the first note in the hosts' order writes it (NFC
 * lower-case path, then the path), most notes first, then by lower-case name, then as
 * written, by code points, at most MAX_SUMMARY_ITEMS. The graph holds no properties: they
 * are unknown (null).
 */
export function summaryFromGraph(graph) {
  if (!graph) return null
  const notes = (graph.nodes ?? [])
    .filter(node => node.kind === 'note' && /\.md$/i.test(node.path))
    .sort((a, b) => byHostPath(a.path, b.path))
  const tags = new Map()
  for (const node of notes) {
    const seen = new Set()
    for (const tag of node.tags ?? []) {
      const key = String(tag).toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)
      const entry = tags.get(key) ?? {name: String(tag), count: 0}
      entry.count++
      tags.set(key, entry)
    }
  }
  const ranked = [...tags.values()].sort((a, b) => b.count - a.count
    || byCodePoint(a.name.toLowerCase(), b.name.toLowerCase()) || byCodePoint(a.name, b.name))
  return {tags: ranked.slice(0, MAX_SUMMARY_ITEMS), properties: null, notes: notes.length, skipped: graph.skipped ?? 0}
}

/** Sort by `total` (or `count`), most first, or by name, ascending or descending. */
export function sortItems(items, order = 'count') {
  const size = item => item.total ?? item.count ?? 0
  const byName = (a, b) => collator.compare(a.name, b.name)
  return [...items].sort(order === 'name' ? byName : order === 'name-desc' ? (a, b) => byName(b, a)
    : (a, b) => size(b) - size(a) || byName(a, b))
}

/** Items whose name holds the query, ignoring case and accents. */
export function filterNames(items, query) {
  const wanted = normalize(query).trim()
  return wanted ? items.filter(item => normalize(item.name).includes(wanted)) : items
}

/** Paths of the notes using `tag` or a tag nested under it, whatever the case. */
export function notesWithTag(graph, tag) {
  const wanted = String(tag).toLowerCase()
  return (graph?.nodes ?? [])
    .filter(node => (node.tags ?? []).some(own => {
      const lower = own.toLowerCase()
      return lower === wanted || lower.startsWith(`${wanted}/`)
    }))
    .map(node => node.path)
    .sort(collator.compare)
}

/**
 * Targets linked from the note at `path` in a graph with its inserted files: notes and
 * other files the vault reads (`found`), files such as images (`files`), and missing ones.
 */
export function outgoingLinks(graph, path) {
  if (!graph) return null
  const from = graph.nodes.findIndex(node => node.path === path)
  const found = []
  const files = []
  const missing = []
  if (from >= 0) {
    for (const [a, b] of graph.edges) {
      if (a !== from) continue
      const {path: target, kind} = graph.nodes[b]
      ;(kind === 'missing' ? missing : kind === 'attachment' ? files : found).push({path: target, kind})
    }
  }
  const byPath = (a, b) => collator.compare(a.path, b.path)
  return {found: found.sort(byPath), files: files.sort(byPath), missing: missing.sort(byPath)}
}

/** One read shared by every caller until `invalidate()`; a failed read gives null and is not kept. */
export function cachedLoad(load) {
  let pending = null
  return {
    get() {
      pending ??= Promise.resolve().then(load).catch(() => null).then(value => {
        if (value === null || value === undefined) pending = null
        return value ?? null
      })
      return pending
    },
    invalidate() { pending = null },
  }
}
