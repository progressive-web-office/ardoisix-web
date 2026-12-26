// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// The arrangement of the ribbon: order, hidden buttons and nested folders.
import {expect, test} from 'bun:test'
import {addFolder, arrangeRibbon, completeLayout, defaultLayout, foldersOf, GROUP_FROM, MAX_DEPTH, MAX_NAME, MAX_NODES, moveInto, moveNode, nodeAt, removeFolder, renameFolder, validLayout, validName, type LayoutNode} from '../../ardoisix-shell/ardoisix-ribbon-model.mts'

const ITEMS = [
  {id: 'search'}, {id: 'graph'},
  {id: 'p1', plugin: 'x', pluginName: 'Extension X'}, {id: 'p2', plugin: 'x'}, {id: 'p3', plugin: 'x'},
  {id: 'q1', plugin: 'y'},
]

test('an extension with enough buttons has them in a folder by default', () => {
  expect(GROUP_FROM).toBe(3)
  expect(defaultLayout(ITEMS)).toEqual([{item: 'search'}, {item: 'graph'}, {folder: 'Extension X', items: [{item: 'p1'}, {item: 'p2'}, {item: 'p3'}]}, {item: 'q1'}])
})

test('the saved layout loses unknown and repeated buttons and gets the others at the end', () => {
  const saved = [{item: 'graph'}, {item: 'gone'}, {folder: 'Mes outils', icon: '🛠', items: [{item: 'search'}, {item: 'graph'}, {folder: 'Vide', items: []}]}, 'junk']
  expect(completeLayout(ITEMS, saved)).toEqual([
    {item: 'graph'}, {folder: 'Mes outils', icon: '🛠', items: [{item: 'search'}, {folder: 'Vide', items: []}]},
    {folder: 'Extension X', items: [{item: 'p1'}, {item: 'p2'}, {item: 'p3'}]}, {item: 'q1'},
  ])
  expect(completeLayout(ITEMS, null)).toEqual(defaultLayout(ITEMS))
})

test('the ribbon shows neither hidden buttons nor empty folders', () => {
  const shown = arrangeRibbon(ITEMS, [{folder: 'F', items: [{item: 'search'}]}, {folder: 'Vide', items: []}], ['search', 'p1', 'p2', 'p3'])
  expect(shown).toEqual([{kind: 'item', item: {id: 'graph'}}, {kind: 'item', item: ITEMS[5]}])
  expect(arrangeRibbon(ITEMS, [{folder: 'F', icon: '★', items: [{item: 'graph'}]}]).slice(0, 1)).toEqual([{kind: 'folder', name: 'F', icon: '★', children: [{kind: 'item', item: {id: 'graph'}}]}])
})

const TREE: LayoutNode[] = [{item: 'a'}, {folder: 'F', items: [{item: 'b'}, {folder: 'G', items: [{item: 'c'}]}]}, {item: 'd'}]

test('nodes are found and moved by their path, the layout given unchanged when it cannot', () => {
  expect(nodeAt(TREE, [1, 1, 0])).toEqual({item: 'c'})
  expect(nodeAt(TREE, [5])).toBeNull()
  expect(moveNode(TREE, [2], -2)).toEqual([{item: 'd'}, TREE[0]!, TREE[1]!])
  expect(moveNode(TREE, [0], -1)).toBe(TREE)
  expect(moveInto(TREE, [0], [1, 1])).toEqual([{folder: 'F', items: [{item: 'b'}, {folder: 'G', items: [{item: 'c'}, {item: 'a'}]}]}, {item: 'd'}])
  expect(moveInto(TREE, [1, 1, 0], [])).toEqual([{item: 'a'}, {folder: 'F', items: [{item: 'b'}, {folder: 'G', items: []}]}, {item: 'd'}, {item: 'c'}])
  expect(moveInto(TREE, [1], [1, 1])).toBe(TREE)
  expect(moveInto(TREE, [0], [2])).toBe(TREE)
  expect(moveInto(TREE, [1, 0], [1])).toBe(TREE)
  expect(moveInto(TREE, [9], [])).toBe(TREE)
  const deep: LayoutNode[] = [{folder: 'A', items: [{folder: 'B', items: []}]}, {folder: 'C', items: [{folder: 'D', items: []}]}]
  expect(moveInto(deep, [1], [0, 0])).toBe(deep)
  expect(MAX_DEPTH).toBe(3)
})

test('folders are added, renamed with a short icon and removed, keeping what they held', () => {
  expect(addFolder(TREE, '  Neuf ', [1])).toEqual([TREE[0]!, {folder: 'F', items: [{item: 'b'}, {folder: 'G', items: [{item: 'c'}]}, {folder: 'Neuf', items: []}]}, TREE[2]!])
  expect(addFolder(TREE, ' ')).toBe(TREE)
  expect(addFolder(TREE, 'X', [0])).toBe(TREE)
  expect(addFolder(TREE, 'X', [1, 1, 0])).toBe(TREE)
  expect(renameFolder(TREE, [1], ' Outils ', ' 🛠️abcdef')).toEqual([TREE[0]!, {folder: 'Outils', icon: '🛠️ab', items: (TREE[1] as {items: LayoutNode[]}).items}, TREE[2]!])
  expect(renameFolder([{folder: 'F', icon: '★', items: []}] as LayoutNode[], [0], 'F', '')).toEqual([{folder: 'F', items: []}])
  expect(renameFolder(TREE, [0], 'X')).toBe(TREE)
  expect(removeFolder(TREE, [1])).toEqual([{item: 'a'}, {item: 'b'}, {folder: 'G', items: [{item: 'c'}]}, {item: 'd'}])
  expect(removeFolder(TREE, [0])).toBe(TREE)
  expect(foldersOf(TREE)).toEqual([{path: [1], name: 'F'}, {path: [1, 1], name: 'F › G'}])
})

test('a layout is valid when well formed and within its limits', () => {
  expect(validName('x'.repeat(MAX_NAME))).toBe(true)
  expect(validName('x'.repeat(MAX_NAME + 1))).toBe(false)
  expect(validName(null)).toBe(false)
  expect(validLayout(TREE)).toBe(true)
  expect(validLayout([{folder: 'A', items: [{folder: 'B', items: [{folder: 'C', items: [{folder: 'D', items: []}]}]}]}])).toBe(false)
  expect(validLayout([{item: ''}])).toBe(false)
  expect(validLayout([{item: 'x'.repeat(201)}])).toBe(false)
  expect(validLayout('x')).toBe(false)
  expect(validLayout(Array.from({length: MAX_NODES + 1}, (_, i) => ({item: `b${i}`})))).toBe(false)
})
