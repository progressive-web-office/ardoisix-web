// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// WEB-023: the graph views of the notes over a fake document, with injected frames and timers.
import {expect, test} from 'bun:test'
import {mountGraphView, openGlobalGraph, type GraphEnvironment, type GraphViewOptions, type LoadedGraph} from '../../ardoisix-shell/ardoisix-graph-view.mts'
import type {GraphView} from '../../ardoisix-shell/ardoisix-graph-model.mts'

type Listener = (event: FakeEvent) => void
interface FakeEvent {type: string, key?: string, preventDefault(): void, stopPropagation(): void}

class Fake {
  children: (Fake | string)[] = []
  parent: Fake | null = null
  listeners = new Map<string, Set<Listener>>()
  attributes = new Map<string, string>()
  style: Record<string, string> = {}
  dataset: Record<string, string> = {}
  className = ''
  hidden = false
  disabled = false
  checked = false
  value = ''
  type = ''
  open = false
  isConnected = true
  clientWidth = 400
  clientHeight = 300
  width = 0
  height = 0
  focused = false
  private text = ''
  constructor(readonly tagName: string) {}
  get textContent(): string { return this.children.length ? this.children.map(child => typeof child === 'string' ? child : child.textContent).join('') : this.text }
  set textContent(value: string) { this.children = []; this.text = value }
  append(...nodes: (Fake | string)[]) { for (const node of nodes) { if (typeof node !== 'string') { node.parent?.removeChild(node); node.parent = this } this.children.push(node) } }
  replaceChildren(...nodes: (Fake | string)[]) { this.children = []; this.append(...nodes) }
  removeChild(node: Fake) { this.children = this.children.filter(child => child !== node); node.parent = null }
  remove() { this.parent?.removeChild(this) }
  replaceWith(node: Fake) { const at = this.parent!.children.indexOf(this); node.parent = this.parent; this.parent!.children[at] = node; this.parent = null }
  setAttribute(name: string, value: string) { this.attributes.set(name, String(value)) }
  getAttribute(name: string) { return this.attributes.get(name) ?? null }
  addEventListener(type: string, listener: Listener) { if (!this.listeners.has(type)) this.listeners.set(type, new Set()); this.listeners.get(type)!.add(listener) }
  removeEventListener(type: string, listener: Listener) { this.listeners.get(type)?.delete(listener) }
  dispatch(type: string, fields: Partial<FakeEvent> = {}) {
    const event = {type, preventDefault() {}, stopPropagation() {}, ...fields}
    for (const listener of this.listeners.get(type) ?? []) listener(event)
  }
  click() { if (!this.disabled) this.dispatch('click') }
  focus() { this.focused = true }
  select() {}
  getContext() { return null }
  showModal() { this.open = true }
  close() { if (!this.open) return; this.open = false; this.dispatch('close') }
  /** Every node below, depth first. */
  all(): Fake[] { return this.children.flatMap(child => typeof child === 'string' ? [] : [child, ...child.all()]) }
  find(test: (node: Fake) => boolean): Fake | undefined { return this.all().find(test) }
  /** Enough of a selector: `tag.class`. */
  querySelector(selector: string): Fake | null {
    const [tag, name] = selector.split('.')
    return this.all().find(node => node.tagName === tag!.toUpperCase() && node.className.split(' ').includes(name!)) ?? null
  }
}

function fakeDocument() {
  const body = new Fake('BODY')
  const listeners = new Map<string, Set<() => void>>()
  const document = {
    body,
    createElement: (tag: string) => new Fake(tag.toUpperCase()),
    createElementNS: (_: string, tag: string) => new Fake(tag),
    querySelector: (selector: string) => body.querySelector(selector),
    addEventListener(type: string, listener: () => void) { if (!listeners.has(type)) listeners.set(type, new Set()); listeners.get(type)!.add(listener) },
    removeEventListener(type: string, listener: () => void) { listeners.get(type)?.delete(listener) },
    dispatch(type: string) { for (const listener of listeners.get(type) ?? []) listener() },
    listeners,
  }
  return document
}

/** Frames, timers and intervals run by the test, one at a time. */
function fakeEnvironment(given: Partial<GraphEnvironment> = {}) {
  const document = fakeDocument()
  const frames: (() => void)[] = []
  const timers: {run: () => void, ms: number}[] = []
  const intervals = new Set<() => void>()
  let shown = true
  const environment: Partial<GraphEnvironment> = {
    document: document as unknown as Document,
    frame(run) { frames.push(run); return () => { const at = frames.indexOf(run); if (at >= 0) frames.splice(at, 1) } },
    reducedMotion: () => false,
    resized: () => () => {},
    every(run) { intervals.add(run); return () => intervals.delete(run) },
    after(run, ms) { const timer = {run, ms}; timers.push(timer); return () => { const at = timers.indexOf(timer); if (at >= 0) timers.splice(at, 1) } },
    shown: () => shown,
    ratio: () => 1,
    colours: () => ({text: '#000', accent: '#00f'}),
    ...given,
  }
  return {
    environment, document, frames, intervals,
    /** Run the frames asked for, each asking for the next; gives how many ran. */
    runFrames(limit = 10000) {
      let count = 0
      while (frames.length && count < limit) { frames.shift()!(); count++ }
      return count
    },
    runTimers() { for (const timer of timers.splice(0)) timer.run() },
    poll() { for (const run of intervals) run() },
    setShown(value: boolean) { shown = value },
  }
}

// A → B, B → C, A → Absente, Dossier/D alone; B and C share a tag.
const VAULT: LoadedGraph = {
  nodes: [
    {path: 'A.md', kind: 'note', tags: []},
    {path: 'B.md', kind: 'note', tags: ['projet']},
    {path: 'C.md', kind: 'note', tags: ['projet']},
    {path: 'Absente', kind: 'missing'},
    {path: 'Dossier/D.md', kind: 'note', tags: []},
    {path: 'schema.png', kind: 'missing'},
  ],
  edges: [[0, 1], [1, 2], [0, 3], [0, 5]],
  skipped: 0,
}

const settle = () => new Promise(resolve => setTimeout(resolve, 0))
const items = (root: Fake) => root.all().filter(node => node.tagName === 'BUTTON' && node.dataset['path'])
const status = (root: Fake) => root.find(node => node.className === 'ardoisix-graph-status')!.textContent
const setting = (root: Fake, key: string) => root.find(node => node.tagName === 'INPUT' && node.dataset['setting'] === key)

function mount(options: Partial<GraphViewOptions> = {}, given: Partial<GraphEnvironment> = {}) {
  const page = fakeEnvironment(given)
  const opened: string[] = [], saved: GraphView[] = []
  let loads = 0
  const view = mountGraphView({load: async () => { loads++; return VAULT }, open: path => opened.push(path), save: next => saved.push(next), ...options, environment: page.environment})
  return {page, view, root: view.element as unknown as Fake, opened, saved, loads: () => loads}
}

test('WEB-023 the graph of the vault says what it shows and lists its notes, most linked first, for keyboards', async () => {
  const {view, root, page, loads} = mount({attachments: false})
  expect(root.getAttribute('aria-label')).toBe('Graphe des notes')
  view.start()
  await settle()
  expect(loads()).toBe(1)
  // The missing file is shown only with the files of the vault.
  expect(status(root)).toBe('5 notes · 3 liens sur 6 éléments')
  expect(items(root).map(button => button.textContent)).toEqual(['A — 2 liens', 'B — 2 liens', 'Absente — 1 lien', 'C — 1 lien', 'D — 0 liens'])
  expect(items(root).find(button => button.dataset['path'] === 'Absente')!.disabled).toBe(true)
  expect(page.runFrames()).toBeGreaterThan(1)
  view.stop()
  expect(page.intervals.size).toBe(0)
})

test('WEB-023 the local graph follows the open note within the depth set, and says when no note is open', async () => {
  let open: string | null = null
  const {view, root, page, saved} = mount({local: true, current: () => open})
  expect(root.getAttribute('aria-label')).toBe('Graphe local')
  view.start()
  await settle()
  expect(status(root)).toBe('Ouvrez une note pour voir son graphe local.')
  expect(items(root)).toEqual([])
  open = 'C.md'
  page.poll()
  expect(status(root)).toBe('2 notes · 1 lien autour de la note')
  expect(items(root).map(button => button.dataset['path'])).toEqual(['B.md', 'C.md'])
  const depth = setting(root, 'depth')!
  depth.value = '2'
  depth.dispatch('input')
  expect(saved.at(-1)!.depth).toBe(2)
  expect(items(root).map(button => button.dataset['path'])).toEqual(['B.md', 'A.md', 'C.md'])
  expect(status(root)).toBe('3 notes · 2 liens autour de la note')
})

test('WEB-023 activating a note of a graph opens it, a tag searches its notes, and the canvas goes from note to note', async () => {
  const {view, root, opened, saved} = mount()
  view.start()
  await settle()
  items(root).find(button => button.dataset['path'] === 'B.md')!.click()
  expect(opened).toEqual(['B.md'])
  const canvas = root.find(node => node.tagName === 'CANVAS')!
  canvas.dispatch('keydown', {key: 'n'})
  expect(status(root)).toBe('A : 2 liens — Entrée pour ouvrir')
  canvas.dispatch('keydown', {key: 'n'})
  canvas.dispatch('keydown', {key: 'Enter'})
  expect(opened).toEqual(['B.md', 'B.md'])
  // A missing note cannot be opened.
  canvas.dispatch('keydown', {key: 'n'})
  expect(status(root)).toBe('Absente : 1 lien')
  canvas.dispatch('keydown', {key: 'Enter'})
  expect(opened).toEqual(['B.md', 'B.md'])
  // With the tags shown, the most linked note then the tag come first.
  const tags = setting(root, 'tags')!
  tags.checked = true
  tags.dispatch('change')
  expect(saved.at(-1)!.tags).toBe(true)
  expect(items(root).slice(0, 2).map(button => button.dataset['path'])).toEqual(['B.md', '#projet'])
  expect(items(root)[1]!.disabled).toBe(true)
  canvas.dispatch('keydown', {key: 'Escape'})
  canvas.dispatch('keydown', {key: 'n'})
  canvas.dispatch('keydown', {key: 'n'})
  canvas.dispatch('keydown', {key: 'Enter'})
  expect(saved.at(-1)!.search).toBe('tag:projet')
  expect(items(root).map(button => button.dataset['path']).sort()).toEqual(['#projet', 'B.md', 'C.md'])
  expect(opened).toEqual(['B.md', 'B.md'])
})

test('WEB-023 the graph is unavailable while the notes cannot be read, and is read again once a note is saved', async () => {
  let answer: LoadedGraph | null = null
  const {view, root, page} = mount({load: async () => answer})
  page.setShown(false)
  view.start()
  await settle()
  // A graph not shown does not read the vault.
  expect(status(root)).toBe('')
  page.setShown(true)
  page.poll()
  await settle()
  expect(status(root)).toBe('Graphe indisponible.')
  answer = VAULT
  page.poll()
  await settle()
  expect(status(root)).toStartWith('5 notes')
  let reads = 0
  const again = mount({load: async () => { reads++; return VAULT }})
  again.view.start()
  await settle()
  again.page.poll()
  expect(reads).toBe(1)
  again.page.document.dispatch('ardoisix:notes-changed')
  again.page.runTimers()
  await settle()
  expect(reads).toBe(2)
  again.view.stop()
  expect(again.page.document.listeners.get('ardoisix:notes-changed')!.size).toBe(0)
})

test('WEB-023 SHOULD-151 the force layout takes one step per frame, and comes to rest before it is drawn with reduced motion', async () => {
  const moving = mount()
  moving.view.start()
  await settle()
  expect(moving.page.runFrames()).toBeGreaterThan(200)
  const still = mount({}, {reducedMotion: () => true})
  still.view.start()
  await settle()
  expect(still.page.runFrames()).toBeLessThanOrEqual(2)
})

test('WEB-023 the settings offer files and links by meaning only when the host has them', () => {
  const browser = mount({attachments: false})
  expect(setting(browser.root, 'attachments')).toBeUndefined()
  expect(setting(browser.root, 'meaning')).toBeUndefined()
  expect(setting(browser.root, 'tags')).toBeDefined()
  expect(setting(browser.root, 'depth')).toBeUndefined()
  const desktop = mount({meaning: async () => null})
  expect(setting(desktop.root, 'attachments')).toBeDefined()
  expect(setting(desktop.root, 'meaning')).toBeDefined()
  // The radial layout does not use the forces.
  const radial = mount({settings: () => ({layout: 'radial'})})
  expect(setting(radial.root, 'repel')!.disabled).toBe(true)
  expect(setting(radial.root, 'distance')!.disabled).toBe(false)
})

test('WEB-023 the window of the graph of the vault opens once, and closes when a note is opened from it', async () => {
  const page = fakeEnvironment()
  const opened: string[] = []
  const options = {load: async () => VAULT, open: (path: string) => opened.push(path), environment: page.environment}
  const dialog = openGlobalGraph(options) as unknown as Fake
  expect(dialog.open).toBe(true)
  expect(openGlobalGraph(options) as unknown as Fake).toBe(dialog)
  expect(page.document.body.all().filter(node => node.tagName === 'DIALOG')).toHaveLength(1)
  await settle()
  items(dialog).find(button => button.dataset['path'] === 'C.md')!.click()
  expect(opened).toEqual(['C.md'])
  expect(dialog.open).toBe(false)
  expect(dialog.parent).toBeNull()
  expect(page.intervals.size).toBe(0)
})
