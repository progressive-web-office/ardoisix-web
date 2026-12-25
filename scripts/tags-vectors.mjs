// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later

// Golden vectors of the tag model (WEB-013): the outputs of the JavaScript reference for
// fixed inputs, which the Rust panel builder (crates/panel-view) must reproduce.
// `node scripts/tags-vectors.mjs` writes tests/fixtures/tags-vectors.json;
// `--check` fails when the model and the file disagree.
import {readFileSync, writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {filterNames, notesWithTag, sortItems, tagTree} from '../ardoisix-shell/ardoisix-vault-panels-model.mjs'

const file = fileURLToPath(new URL('../tests/fixtures/tags-vectors.json', import.meta.url))
const ORDERS = ['count', 'name', 'name-desc']

const TAGS = [
  {name: 'projet', count: 3},
  {name: 'projet/ardoisix', count: 5},
  {name: 'Projet/PWO', count: 2},
  {name: 'projet/pwo/calc', count: 1},
  {name: 'été', count: 4},
  {name: 'Ete', count: 1},
  {name: 'école', count: 4},
  {name: 'zèbre', count: 4},
  {name: 'item10', count: 1},
  {name: 'item2', count: 1},
  {name: 'item_b', count: 1},
  {name: 'item-a', count: 1},
  {name: 'a//b/', count: 2},
  {name: 'Œuvre', count: 1},
  {name: 'ça', count: 1},
  {name: 'zero', count: 0},
]

const NODES = [
  {path: 'Notes/b.md', tags: ['projet/PWO']},
  {path: 'Notes/a.md', tags: ['Projet']},
  {path: 'Notes/É.md', tags: ['projet/ardoisix', 'été']},
  {path: 'Notes/c.md', tags: ['projets']},
  {path: 'Notes/d.md', tags: []},
  {path: 'Notes/e.md'},
]

// Plain data for JSON: nested Maps never leave tagTree, but keep only the public fields.
const plain = nodes => nodes.map(({name, tag, count, total, children}) => ({name, tag, count, total, children: plain(children)}))
const sortedTree = (nodes, order) => sortItems(nodes, order).map(node => ({...node, children: sortedTree(node.children, order)}))

export function vectors() {
  const tree = tagTree(TAGS)
  const flat = TAGS.map(tag => ({...tag, total: tag.count}))
  return {
    tags: TAGS,
    tree: plain(tree),
    sorted: Object.fromEntries(ORDERS.map(order => [order, plain(sortedTree(tree, order))])),
    filtered: ['', '  ', 'e', 'ÉTÉ', 'pwo', 'item', 'œ', 'zz'].map(query => ({
      query,
      names: Object.fromEntries(ORDERS.map(order => [order, sortItems(filterNames(flat, query), order).map(item => item.name)])),
    })),
    nodes: NODES,
    notes: ['projet', 'PROJET/pwo', 'été', 'ete', 'projets', 'absent'].map(tag => ({tag, paths: notesWithTag({nodes: NODES}, tag)})),
  }
}

const text = `${JSON.stringify(vectors(), null, 2)}\n`
if (process.argv.includes('--check')) {
  if (readFileSync(file, 'utf8') !== text) {
    console.error('tests/fixtures/tags-vectors.json differs from the tag model: run node scripts/tags-vectors.mjs')
    process.exit(1)
  }
} else writeFileSync(file, text)
