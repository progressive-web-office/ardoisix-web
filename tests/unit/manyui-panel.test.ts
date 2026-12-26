// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// The controller of a ManyUI panel (WEB-013, WEB-015), with a fake package and builder.
import {expect, test} from 'bun:test'
import {createManyUIPanel, type PanelDeps, type Slot} from '../../ardoisix-shell/ardoisix-manyui-panel.mts'

function fakes(over: Partial<PanelDeps> = {}) {
  const rendered: unknown[] = []
  const warnings: string[] = []
  const items: [string, unknown[], string][] = []
  const needs: number[] = []
  let intent: ((event: unknown) => void) | undefined
  let unmounted = 0
  const host = {} as HTMLElement
  const slot: Slot & {children: unknown[]} = {
    children: [],
    contains: node => slot.children.includes(node),
    replaceChildren: (...nodes) => { slot.children = nodes },
  }
  const loaded = {
    ok: true as const,
    manyui: {} as never,
    mount: ((_element: HTMLElement, options: {onIntent?: (event: unknown) => void}) => {
      intent = options.onIntent
      return {render: (doc: string) => { rendered.push(JSON.parse(doc)); return !String(doc).includes('refuse') }, unmount: () => { unmounted++ }}
    }) as never,
    build: () => '{}',
    buildLinks: (input: Record<string, unknown>) => JSON.stringify(input),
    buildBacklinks: () => '{}',
  }
  const deps: PanelDeps = {
    screen: 'ardoisix-links', name: 'outgoing links', host,
    load: async () => loaded, pick: l => l.buildLinks, options: {},
    onItem: (action, item, raw) => { items.push([action, item, raw]) },
    onNeed: first => { needs.push(first) },
    warn: message => { warnings.push(message) },
    ...over,
  }
  return {deps, slot, host, rendered, warnings, items, needs, intent: (e: unknown) => intent?.(e), unmounted: () => unmounted}
}

test('each draw is a new revision of the screen, mounted once in its slot', async () => {
  const f = fakes()
  const panel = createManyUIPanel(f.deps)
  expect(await panel.draw(f.slot, {found: ['A.md']})).toBe(true)
  expect(await panel.draw(f.slot, {found: ['B.md']})).toBe(true)
  expect(f.rendered).toEqual([{found: ['A.md'], screen: 'ardoisix-links', revision: 1}, {found: ['B.md'], screen: 'ardoisix-links', revision: 2}])
  expect(f.slot.children).toEqual([f.host])
})

test('only item intents of the screen and revision shown reach the host', async () => {
  const f = fakes()
  const panel = createManyUIPanel(f.deps)
  await panel.draw(f.slot, {})
  await panel.draw(f.slot, {})
  const item = JSON.stringify(['note', 'A.md'])
  f.intent({type: 'item', screen_id: 'ardoisix-links', revision: 1, widget: 'links', action: {type: 'activate', item}})
  f.intent({type: 'item', screen_id: 'ardoisix-tags', revision: 2, widget: 'links', action: {type: 'activate', item}})
  f.intent({type: 'item', screen_id: 'ardoisix-links', revision: 2, widget: 'links', action: {type: 'activate', item}})
  f.intent({type: 'item', screen_id: 'ardoisix-links', revision: 2, widget: 'links', action: {type: 'activate', item: 'not json'}})
  f.intent({type: 'item', screen_id: 'ardoisix-links', revision: 2, widget: 'links', action: {type: 'need', first: 4096, count: 4096}})
  expect(f.items).toEqual([['activate', ['note', 'A.md'], item]])
  expect(f.needs).toEqual([4096])
})

test('a failure says why once and gives the usual panel back', async () => {
  const f = fakes({load: async () => ({ok: false, reason: 'missing engine.js'})})
  const panel = createManyUIPanel(f.deps)
  expect(await panel.draw(f.slot, {})).toBe(false)
  expect(await panel.draw(f.slot, {})).toBe(false)
  expect(f.warnings).toEqual(['ManyUI outgoing links panel: missing engine.js; showing the usual panel.'])
})

test('a document the component refuses unmounts it', async () => {
  const f = fakes()
  const panel = createManyUIPanel(f.deps)
  expect(await panel.draw(f.slot, {})).toBe(true)
  expect(await panel.draw(f.slot, {refuse: true})).toBe(false)
  expect(f.unmounted()).toBe(1)
  expect(f.warnings[0]).toContain('the component refused the document')
})

test('a builder that throws gives the usual panel back', async () => {
  const f = fakes({pick: () => () => { throw new Error('the panel builder refused the links') }})
  expect(await createManyUIPanel(f.deps).draw(f.slot, {})).toBe(false)
  expect(f.warnings).toEqual(['ManyUI outgoing links panel: the panel builder refused the links; showing the usual panel.'])
})
