// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// WEB-016: the state and actions of the ManyUI incoming links panel, with a fake panel.
import {expect, test} from 'bun:test'
import {backlinksInput, createManyUIBacklinks} from '../../ardoisix-shell/ardoisix-manyui-backlinks.mts'
import type {PanelDeps, Slot} from '../../ardoisix-shell/ardoisix-manyui-panel.mts'

const FOUND = [{path: 'Journal/Lundi.md', contexts: ['Vu [[B]]', 'Encore [[B]]']}, {path: 'Plan.md', contexts: ['Voir [[B]]']}]

function fakes() {
  const drawn: Record<string, unknown>[] = []
  const opened: string[] = []
  let deps: PanelDeps | undefined
  let closed = 0
  const slot = {} as Slot
  const view = createManyUIBacklinks({
    load: async () => ({ok: false, reason: 'unused'}),
    open: path => { opened.push(path) },
    host: {} as HTMLElement,
    panel: given => {
      deps = given
      return {draw: async (_slot, input) => { drawn.push(input); return true }, close: () => { closed++ }}
    },
  })
  return {view, slot, drawn, opened, deps: () => deps!, closed: () => closed}
}

test('the input lists the citing notes in the host order with their lines', () => {
  expect(backlinksInput(FOUND, {collapsed: new Set(['Plan.md']), offset: 3, focused: '["incoming","Plan.md"]'})).toEqual({
    title: 'Liens entrants', labels: {note: 'Note', count: 'Lignes'},
    notes: [{path: 'Journal/Lundi.md', lines: ['Vu [[B]]', 'Encore [[B]]']}, {path: 'Plan.md', lines: ['Voir [[B]]']}],
    collapsed: ['Plan.md'], offset: 3, focused: '["incoming","Plan.md"]',
  })
})

test('the panel is the backlinks screen, drawn by the backlinks builder', () => {
  const {deps} = fakes()
  expect(deps().screen).toBe('ardoisix-backlinks')
  expect(deps().name).toBe('incoming links')
  const buildBacklinks = () => 'doc'
  expect(deps().pick({ok: true, manyui: {} as never, mount: {} as never, build: () => '', buildLinks: () => '', buildBacklinks})).toBe(buildBacklinks)
  expect(deps().options).toEqual({activateOn: 'click', showTitle: false, density: 'compact'})
})

test('activating a note or one of its lines opens the note', async () => {
  const {view, slot, opened, deps} = fakes()
  expect(await view.draw(slot, 'B.md', FOUND)).toBe(true)
  deps().onItem('activate', ['incoming', 'Plan.md'], '["incoming","Plan.md"]')
  deps().onItem('activate', ['line', 'Journal/Lundi.md', 1], '["line","Journal/Lundi.md",1]')
  deps().onItem('activate', ['line', 42, 1], '["line",42,1]')
  expect(opened).toEqual(['Plan.md', 'Journal/Lundi.md'])
})

test('toggling a note folds it, then unfolds it, without opening it', async () => {
  const {view, slot, drawn, opened, deps} = fakes()
  await view.draw(slot, 'B.md', FOUND)
  deps().onItem('toggle', ['incoming', 'Plan.md'], '["incoming","Plan.md"]')
  await Promise.resolve()
  expect(drawn.at(-1)).toMatchObject({collapsed: ['Plan.md'], focused: '["incoming","Plan.md"]'})
  deps().onItem('toggle', ['incoming', 'Plan.md'], '["incoming","Plan.md"]')
  await Promise.resolve()
  expect(drawn.at(-1)).toMatchObject({collapsed: []})
  expect(opened).toEqual([])
})

test('a window request redraws from that row; another note starts again at the top, unfolded', async () => {
  const {view, slot, drawn, deps} = fakes()
  await view.draw(slot, 'B.md', FOUND)
  deps().onItem('toggle', ['incoming', 'Plan.md'], '["incoming","Plan.md"]')
  deps().onNeed(4096)
  await Promise.resolve()
  expect(drawn.at(-1)).toMatchObject({offset: 4096, collapsed: ['Plan.md']})
  await view.draw(slot, 'C.md', FOUND)
  expect(drawn.at(-1)).toMatchObject({offset: 0, collapsed: [], focused: null})
})

test('closing closes the panel', () => {
  const {view, closed} = fakes()
  view.close()
  expect(closed()).toBe(1)
})
