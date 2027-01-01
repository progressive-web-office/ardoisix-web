// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// WEB-019: the properties of the notes of a vault, as the Ardoisix vault summary gives them.
import {expect, test} from 'bun:test'
import {indexProperties} from '../../ardoisix-shell/browser-properties.mts'

const wasm = await WebAssembly.compile(await Bun.file(new URL('../../src/base-view.wasm', import.meta.url)).arrayBuffer())
const index = (notes: {path:string, source:string}[]) => indexProperties(notes, new AbortController().signal, async () => wasm)
const single = (source: string) => index([{path:'A.md', source}])
async function kinds(source: string) {
  return Object.fromEntries((await single(source)).properties.map(p => [p.name, p.kind]))
}
async function texts(source: string) {
  const snapshot = await single(source)
  return Object.fromEntries(snapshot.properties.map(p => [p.name, snapshot.values(p.name).map(row => row.value).join(',')]))
}

test('WEB-021 distinct sessions do not share data and a cancelled read stops', async () => {
  const first = await single('---\nname: original\n---')
  const second = await single('---\nname: replacement\n---')
  expect(first.values('name')[0]?.value).toBe('original')
  expect(second.values('name')[0]?.value).toBe('replacement')
  const controller = new AbortController()
  await expect(indexProperties([], controller.signal, async () => { controller.abort(); return wasm })).rejects.toThrow()
})

const front = (...lines: string[]) => `---\n${lines.join('\n')}\n---\nTexte.\n`

test('frontMatterProperties types each value as the Ardoisix base engine reads it', async () => {
  expect(await kinds(front(
    'title: Plan', 'count: 3', 'ratio: -1.5e2', 'done: true', 'due: 2024-02-29', 'at: 2024-03-01 10:30',
    'tags: [a, b]', 'aliases:', '  - P', '  - "Q"', 'meta:', '  owner: Ana', 'empty:', 'zip: 01234', 'link: [[Note]]',
    'quoted: "2024-01-05"', 'answer: yes', 'nothing: ~',
  ))).toEqual({
    title: 'text', count: 'number', ratio: 'number', done: 'checkbox', due: 'date', at: 'datetime', tags: 'list',
    aliases: 'list', meta: 'object', empty: 'text', zip: 'text', link: 'text', quoted: 'date', answer: 'text', nothing: 'text',
  })
})

test('frontMatterProperties reads quoted, block and multi-line scalars, comments and flow collections', async () => {
  expect(await texts(front(
    '# a comment', 'a: "tab\\tquote\\" \\u00e9"', "b: 'it''s'", 'c: |', '  line one', '  line two', 'd: >-', '  folded', '  text',
    'e: plain # comment', 'f: a long', '  text', 'g: {x: 1, y: [2, 3]}', 'h: 0x1A', 'i: .inf', 'j: 2023-02-30', 'k:', '- [[A]]', '- b',
    'l: !custom 12', '"m n": 1', 'o: True', 'p: 1.0',
  ))).toEqual({
    a: 'tab\tquote" é', b: "it's", c: 'line one\nline two\n', d: 'folded text', e: 'plain', f: 'a long text',
    g: '{"x":1.0,"y":[2.0,3.0]}', h: '26', i: 'Infinity', j: '2023-02-30', k: '[[A]],b', l: '12', 'm n': '1', o: 'true', p: '1',
  })
})

test('frontMatterProperties gives no properties where YAML refuses the front matter, or without one', async () => {
  for (const source of [
    front('a: 1', 'a: 2'), front('title: Note: sous-titre'), front('- a', '- b'), front('a: *unknown'),
    front('a: [1, 2'), front('a: "open'), front('a: 1', '  b: 2'), '---\na: 1\nTexte sans fin.\n', 'a: 1\n', '',
  ]) expect((await single(source)).properties.length).toBe(0)
  expect(await kinds('\uFEFF---\r\na: 1\r\n---\r\nTexte.')).toEqual({a: 'number'})
  // Keys that are not text are left out.
  expect(await kinds(front('2024: x', 'true: y', 'b: z'))).toEqual({b: 'text'})
})

test('valueText writes values as the Ardoisix base engine does', async () => {
  const valueText = async (source: string) => (await single(front(`v: ${source}`))).values('v')[0]?.value ?? ''
  expect(await valueText('2024-03-01T10:30:15.250+02:00')).toBe('2024-03-01T10:30:15')
  expect(await valueText('2024-03-01')).toBe('2024-03-01')
  expect(await valueText('0.0000001')).toBe('0.0000001')
  expect(await valueText('12')).toBe('12')
  expect(await valueText('1e21')).toBe('1000000000000000000000')
  expect(await valueText('{b: x, a: 2024-01-02, c: [true, null]}')).toBe('{"a":"2024-01-02","b":"x","c":[true,null]}')
  expect(await valueText('')).toBe('')
})

const NOTES = await index([
  {path: 'b.md', source: front('type: réunion', 'tags: [projet, projet]', 'note: 3', 'Statut: ouvert')},
  {path: 'A.md', source: front('type: cours', 'tags:', '  - projet', '  - cours', 'note: "trois"', 'vide:')},
  {path: 'c.MD', source: front('type: réunion', 'note: 4', 'vide:')},
  {path: 'd.canvas', source: front('type: canevas')},
  {path: 'e.md', source: 'Sans propriétés.\n'},
])

test('notesProperties keeps the Markdown notes in the order of the Ardoisix hosts', () => {
  expect(NOTES.notes).toBe(4)
  expect(NOTES.values('type')[0]!.notes).toEqual(['b.md', 'c.MD'])
})

test('propertySummary counts each property once per note, typed as most of its notes give it', async () => {
  expect(NOTES.properties).toEqual([
    {name: 'note', kind: 'number', count: 3},
    {name: 'type', kind: 'text', count: 3},
    {name: 'tags', kind: 'list', count: 2},
    {name: 'vide', kind: 'text', count: 2},
    {name: 'Statut', kind: 'text', count: 1},
  ])
  // A tie gives the first type in alphabetical order.
  const tie = await index([{path: 'a.md', source: front('x: 1')}, {path: 'b.md', source: front('x: un')}])
  expect(tie.properties).toEqual([{name: 'x', kind: 'number', count: 2}])
  expect((await index([])).properties).toEqual([])
})

test('propertyValues lists each item of a list on its own, with its notes, most notes first', () => {
  expect(NOTES.values('tags')).toEqual([
    {value: 'projet', count: 2, notes: ['A.md', 'b.md']},
    {value: 'cours', count: 1, notes: ['A.md']},
  ])
  expect(NOTES.values('type')).toEqual([
    {value: 'réunion', count: 2, notes: ['b.md', 'c.MD']},
    {value: 'cours', count: 1, notes: ['A.md']},
  ])
  expect(NOTES.values('vide')).toEqual([])
  expect(NOTES.values('statut')).toEqual([])
})

test('propertyValues keeps at most 500 values of 200 characters, each with its first 100 notes by path', async () => {
  const many = await index(Array.from({length: 600}, (_, i) => ({path: `n${String(i).padStart(3, '0')}.md`,
    source: front(`v: [commun, v${i}, "${'x'.repeat(250)}"]`)})))
  const values = many.values('v')
  expect(values).toHaveLength(500)
  expect(values[0]!.count).toBe(600)
  expect(values[0]!.notes).toHaveLength(100)
  expect(values[0]!.notes[0]).toBe('n000.md')
  expect(values.find(value => value.value.startsWith('x'))!.value).toHaveLength(200)
})

// The shared corpus (ardoisix-shell/vault-properties-fixtures.json): what the desktop's Rust code
// gives, or the browser's own answer where it differs by design.
interface Fixture {
  name: string
  notes?: {path: string, source: string}[]
  generate?: {count: number, path: string, source: string}
  unreadable?: string[]
  expected: unknown
  browser?: {expected: unknown, why: string}
}
const CORPUS = await Bun.file(new URL('../../ardoisix-shell/vault-properties-fixtures.json', import.meta.url)).json() as {format: string, fixtures: Fixture[]}

function notesOf(fixture: Fixture): {path: string, source: string}[] {
  if (!fixture.generate) return fixture.notes ?? []
  const {count, path, source} = fixture.generate
  return Array.from({length: count}, (_, i) => {
    const index = String(i).padStart(5, '0')
    return {path: path.replaceAll('{index}', index), source: source.replaceAll('{index}', index)}
  })
}
/** What the browser notebook gives: unavailable as soon as a note cannot be read. */
async function browserSummary(fixture: Fixture): Promise<unknown> {
  if (fixture.unreadable?.length) return 'unavailable'
  const result = await index(notesOf(fixture))
  const properties = result.properties
  return {notes: result.notes, skipped: 0, properties, values: Object.fromEntries(properties.map(({name}) => [name, result.values(name)]))}
}

test('the shared corpus has its format and a fixture for each case named', () => {
  expect(CORPUS.format).toBe('ardoisix/vault-properties-fixtures/1')
  expect(CORPUS.fixtures.map(fixture => fixture.name)).toContain('anchors-aliases')
  expect(new Set(CORPUS.fixtures.map(fixture => fixture.name)).size).toBe(CORPUS.fixtures.length)
})

for (const fixture of CORPUS.fixtures) {
  test(`WEB-021 corpus: ${fixture.name}`, async () => {
    expect(await browserSummary(fixture)).toEqual(fixture.browser ? fixture.browser.expected : fixture.expected)
  })
}
