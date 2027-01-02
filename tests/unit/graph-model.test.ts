// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// The graph of the notes: view settings, search, the nodes and links shown, their layout.
import {expect, test} from 'bun:test'
import {buildGraph, createLayout, GRAPH_DEFAULTS, GROUP_COLOURS, graphView, matches, meaningPairs, namesFile, nodeRadius, normalize, parseSearch} from '../../ardoisix-shell/ardoisix-graph-model.mts'

const DATA = {
  nodes: [
    {path: 'A.md', kind: 'note', tags: ['projet/pwo']},
    {path: 'Dossier/B.md', kind: 'note', tags: ['Été']},
    {path: 'C.md', kind: 'note', tags: []},
    {path: 'img/plan.png', kind: 'attachment'},
    {path: 'Absente', kind: 'missing'},
    {path: 'schema.svg', kind: 'missing'},
    {path: 'Seule.md', kind: 'note', tags: []},
  ],
  // A → B, B → C, A → plan.png, C → Absente, A → schema.svg, B → A.
  edges: [[0, 1], [1, 2], [0, 3], [2, 4], [0, 5], [1, 0], [9, 0], [2, 2]],
}
const paths = (graph: {nodes: {path: string}[]}) => graph.nodes.map(node => node.path)

test('a link target names a file when its extension is not that of a note', () => {
  expect(namesFile('img/plan.PNG')).toBe(true)
  expect(namesFile('Note 1.2')).toBe(false)
  expect(namesFile('Livres.base')).toBe(false)
  expect(namesFile('Note')).toBe(false)
  expect(namesFile('a.toolong')).toBe(false)
})

test('view settings are completed with defaults and kept within bounds', () => {
  expect(graphView(null)).toEqual({...GRAPH_DEFAULTS, groups: []})
  const view = graphView({tags: true, labels: 9999, depth: 0.4, repel: '70', distance: null, direction: 'in', layout: 'spiral', search: 'a\u0000b', meaning: 'yes',
    groups: [{query: 'tag:x', colour: '#ABCDEF'}, {query: ' ', colour: '#000000'}, {query: 'y', colour: 'red'}, null]})
  expect(view).toMatchObject({tags: true, labels: 400, depth: 1, repel: 70, distance: 60, direction: 'in', layout: 'force', search: 'a b', meaning: false})
  expect(view.groups).toEqual([{query: 'tag:x', colour: '#abcdef'}])
  expect(graphView({groups: Array.from({length: 20}, () => ({query: 'q', colour: GROUP_COLOURS[0]}))}).groups.length).toBe(16)
})

test('a search has words, phrases, fields and exclusions, ignoring case and accents', () => {
  expect(normalize('Été')).toBe('ete')
  expect(parseSearch('-tag:#Projet path:"Mon dossier" file:b été')).toEqual([
    {field: 'tag', value: 'projet', negate: true}, {field: 'path', value: 'mon dossier', negate: false},
    {field: 'file', value: 'b', negate: false}, {field: 'any', value: 'ete', negate: false},
  ])
  const node = {path: 'Dossier/B.md', tags: ['Été', 'projet/pwo']}
  expect(matches(node, parseSearch('tag:projet'))).toBe(true)
  expect(matches(node, parseSearch('tag:proj'))).toBe(false)
  expect(matches(node, parseSearch('file:dossier'))).toBe(false)
  expect(matches(node, parseSearch('dossier ete'))).toBe(true)
  expect(matches(node, parseSearch('-ete'))).toBe(false)
  expect(matches(node, [])).toBe(true)
})

test('the pairs nearest by meaning name two different notes, once per pair', () => {
  const answer = [['A.md', [{path: 'Dossier/B.md'}, {path: 'A.md'}, {path: 'C.md'}, {path: 'Seule.md'}]], ['Dossier/B.md', [{path: 'A.md'}]], ['img/plan.png', [{path: 'A.md'}]], 'junk']
  expect(meaningPairs(DATA, answer, 2)).toEqual([[0, 1], [0, 2]])
  expect(meaningPairs(DATA, null, 2)).toEqual([])
})

test('the whole graph shows the notes and missing notes, linked once, both ways marked', () => {
  const graph = buildGraph(DATA, graphView({}))
  expect(paths(graph)).toEqual(['A.md', 'Dossier/B.md', 'C.md', 'Absente', 'Seule.md'])
  expect(graph.total).toBe(7)
  expect(graph.links).toEqual([{source: 0, target: 1, both: true}, {source: 1, target: 2, both: false}, {source: 2, target: 3, both: false}])
  expect(graph.nodes.map(node => [node.label, node.degree])).toEqual([['A', 1], ['B', 2], ['C', 2], ['Absente', 1], ['Seule', 0]])
  expect(paths(buildGraph(DATA, graphView({attachments: true})))).toEqual(['A.md', 'Dossier/B.md', 'C.md', 'img/plan.png', 'Absente', 'schema.svg', 'Seule.md'])
  expect(paths(buildGraph(DATA, graphView({missing: false, orphans: false})))).toEqual(['A.md', 'Dossier/B.md', 'C.md'])
  expect(paths(buildGraph(DATA, graphView({search: 'tag:ete'})))).toEqual(['Dossier/B.md'])
  expect(buildGraph({}, graphView({}))).toEqual({nodes: [], links: [], total: 0})
})

test('around the open note, only the notes within the depth in the direction are kept', () => {
  const view = graphView({depth: 1})
  expect(paths(buildGraph(DATA, view, {focus: 'C.md'}))).toEqual(['Dossier/B.md', 'C.md', 'Absente'])
  expect(paths(buildGraph(DATA, graphView({depth: 1, direction: 'out'}), {focus: 'C.md'}))).toEqual(['C.md', 'Absente'])
  expect(paths(buildGraph(DATA, graphView({depth: 2, direction: 'in'}), {focus: 'C.md'}))).toEqual(['A.md', 'Dossier/B.md', 'C.md'])
  const lone = buildGraph(DATA, graphView({orphans: false, search: 'nothing'}), {focus: 'Seule.md'})
  expect(lone.nodes.map(node => [node.path, node.focus])).toEqual([['Seule.md', true]])
  expect(buildGraph(DATA, view, {focus: 'Inconnue.md'}).nodes).toEqual([])
})

test('tags become nodes, groups colour the notes, and meaning links notes both ways', () => {
  const graph = buildGraph(DATA, graphView({tags: true, groups: [{query: 'tag:projet', colour: '#2e86ab'}]}))
  expect(paths(graph).slice(-2)).toEqual(['#projet/pwo', '#Été'])
  expect(graph.nodes.find(node => node.path === 'A.md')?.colour).toBe('#2e86ab')
  expect(graph.nodes.find(node => node.kind === 'tag')?.colour).toBeNull()
  const near = buildGraph(DATA, graphView({meaning: true}), {meaning: [[0, 6], [0, 1], [3, 3]]})
  expect(near.links.filter(link => 'meaning' in link)).toEqual([{source: 0, target: 4, both: true, meaning: true}])
  expect(paths(buildGraph(DATA, graphView({meaning: true, depth: 1}), {focus: 'Seule.md', meaning: [[0, 6]]}))).toEqual(['A.md', 'Seule.md'])
  expect(nodeRadius({degree: 4}, 200)).toBe(12)
  expect(nodeRadius({}, 100)).toBe(3)
})

test('the force layout cools down, keeps known places, and pinned nodes stay', () => {
  const graph = buildGraph(DATA, graphView({}))
  const layout = createLayout(graph, graphView({}))
  expect(layout.alpha()).toBe(1)
  layout.pin(0, 5, 7)
  const steps = layout.settle()
  expect(steps).toBeGreaterThan(200)
  expect(steps).toBeLessThan(400)
  expect(layout.settled()).toBe(true)
  expect([layout.x[0], layout.y[0]]).toEqual([5, 7])
  expect(Number.isFinite(layout.x[3]!) && Number.isFinite(layout.y[3]!)).toBe(true)
  const again = createLayout(graph, graphView({}), {previous: layout.positions()})
  expect(again.alpha()).toBe(0.3)
  expect(again.x[1]).toBe(layout.x[1]!)
  again.freeze()
  expect(again.settled()).toBe(true)
  again.reheat()
  expect(again.alpha()).toBe(0.3)
  again.unpin(0)
})

test('the radial layout gives fixed places: rings around the open note', () => {
  const view = graphView({layout: 'radial', depth: 2})
  const graph = buildGraph(DATA, view, {focus: 'A.md'})
  const layout = createLayout(graph, view)
  expect(layout.settled()).toBe(true)
  const at = (path: string) => graph.nodes.findIndex(node => node.path === path)
  expect([layout.x[at('A.md')], layout.y[at('A.md')]]).toEqual([0, 0])
  const radius = (path: string) => Math.hypot(layout.x[at(path)]!, layout.y[at(path)]!)
  expect(radius('C.md')).toBeGreaterThan(radius('Dossier/B.md'))
  layout.tick()
  layout.reheat()
  expect(layout.alpha()).toBe(0)
  const all = createLayout(buildGraph(DATA, view), view)
  expect(new Set([...all.positions().values()].map(p => `${p.x},${p.y}`)).size).toBe(5)
})

test('WEB-023 SHOULD-151 the same notes and links give the same layout, whatever order the vault lists them in', () => {
  const names = ['A.md', 'B.md', 'C.md', 'Dossier/E.md', 'F.md', 'G.md']
  const links = [['A.md', 'B.md'], ['B.md', 'C.md'], ['A.md', 'Dossier/E.md'], ['F.md', 'A.md'], ['G.md', 'F.md']]
  const vault = (order: string[]) => ({nodes: order.map(path => ({path, kind: 'note'})), edges: links.map(([a, b]) => [order.indexOf(a!), order.indexOf(b!)])})
  const places = (order: string[], run: boolean) => {
    const view = graphView({})
    const layout = createLayout(buildGraph(vault(order), view), view)
    if (run) layout.settle()
    return layout.positions()
  }
  const reversed = [...names].reverse()
  // The starting places depend on the paths only.
  const start = places(names, false), startReversed = places(reversed, false)
  for (const path of names) expect(startReversed.get(path)).toEqual(start.get(path)!)
  // At rest, the same run gives the same places, and another order the same up to rounding.
  const rest = places(names, true)
  expect(places(names, true)).toEqual(rest)
  const restReversed = places(reversed, true)
  for (const path of names) {
    expect(restReversed.get(path)!.x).toBeCloseTo(rest.get(path)!.x, 6)
    expect(restReversed.get(path)!.y).toBeCloseTo(rest.get(path)!.y, 6)
  }
})
