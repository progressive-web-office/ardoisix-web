// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// What the side panels over the whole vault show: tags, summary, sorting, links.
import {expect, test} from 'bun:test'
import {cachedLoad, filterNames, MAX_SUMMARY_ITEMS, notesWithTag, outgoingLinks, sortItems, summaryFromGraph, tagTree} from '../../ardoisix-shell/ardoisix-vault-panels-model.mts'

const GRAPH = {
  nodes: [
    {path: 'b.md', kind: 'note', tags: ['Cours/GEII', 'cours/geii', 'tp']},
    {path: 'A.md', kind: 'note', tags: ['cours', 'TP']},
    {path: 'img.png', kind: 'attachment'},
    {path: 'absent.md', kind: 'missing'},
    {path: 'c.canvas', kind: 'note', tags: ['tp']},
  ],
  edges: [[0, 1], [0, 2], [0, 3], [0, 4], [1, 0]] as [number, number][],
  skipped: 2,
}

test('tagTree nests tags by their parts, counting each and its children', () => {
  const tree = tagTree([{name: 'cours/geii', count: 2}, {name: 'Cours', count: 1}, {name: 'b', count: 'x'}, {name: '//', count: 4}])
  expect(tree.map(node => [node.name, node.tag, node.count, node.total])).toEqual([['b', 'b', 0, 0], ['cours', 'cours', 1, 3]])
  expect(tree[1]!.children.map(node => [node.name, node.tag, node.total])).toEqual([['geii', 'cours/geii', 2]])
  expect(tagTree(null)).toEqual([])
})

test('summaryFromGraph counts each tag once per Markdown note, named as first written in the hosts order', () => {
  expect(summaryFromGraph(GRAPH)).toEqual({tags: [{name: 'TP', count: 2}, {name: 'cours', count: 1}, {name: 'Cours/GEII', count: 1}], properties: null, notes: 2, skipped: 2})
  expect(summaryFromGraph(null)).toBeNull()
  expect(summaryFromGraph({nodes: []})).toEqual({tags: [], properties: null, notes: 0, skipped: 0})
  expect(MAX_SUMMARY_ITEMS).toBe(10_000)
})

test('sortItems orders by size, then name, or by name both ways', () => {
  const items = [{name: 'b', count: 1}, {name: 'a', total: 3, count: 1}, {name: 'c', count: 1}, {name: 'd'}]
  expect(sortItems(items).map(item => item.name)).toEqual(['a', 'b', 'c', 'd'])
  expect(sortItems(items, 'name-desc').map(item => item.name)).toEqual(['d', 'c', 'b', 'a'])
  expect(sortItems(items, 'name').map(item => item.name)).toEqual(['a', 'b', 'c', 'd'])
})

test('filterNames keeps names holding the query, ignoring case and accents', () => {
  const items = [{name: 'Électricité'}, {name: 'TP'}]
  expect(filterNames(items, ' ELEC ')).toEqual([items[0]!])
  expect(filterNames(items, '')).toBe(items)
})

test('notesWithTag finds the notes using a tag or one nested under it', () => {
  expect(notesWithTag(GRAPH, 'COURS')).toEqual(['A.md', 'b.md'])
  expect(notesWithTag(GRAPH, 'cours/geii')).toEqual(['b.md'])
  expect(notesWithTag(null, 'x')).toEqual([])
})

test('outgoingLinks sorts the targets of a note into found, files and missing', () => {
  expect(outgoingLinks(GRAPH, 'b.md')).toEqual({found: [{path: 'A.md', kind: 'note'}, {path: 'c.canvas', kind: 'note'}], files: [{path: 'img.png', kind: 'attachment'}], missing: [{path: 'absent.md', kind: 'missing'}]})
  expect(outgoingLinks(GRAPH, 'none.md')).toEqual({found: [], files: [], missing: []})
  expect(outgoingLinks(null, 'b.md')).toBeNull()
})

test('cachedLoad shares one read until invalidated and does not keep a failed one', async () => {
  let reads = 0
  let fail = true
  const cache = cachedLoad(() => { reads++; if (fail) throw new Error('no'); return reads })
  expect(await cache.get()).toBeNull()
  fail = false
  expect(await Promise.all([cache.get(), cache.get()])).toEqual([2, 2])
  cache.invalidate()
  expect(await cache.get()).toBe(3)
})
