// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// WEB-022: the outline panel over a fake document, fake note panes and an injected watch.
import {expect, test} from 'bun:test'
import {activePaneIn, createOutline, headingsOf} from '../../ardoisix-shell/ardoisix-outline.mts'

class Fake {
  children: Fake[] = []
  listeners = new Map<string, () => void>()
  style: Record<string, string> = {}
  dataset: Record<string, string> = {}
  classes = new Set<string>()
  hidden = false
  id = ''
  type = ''
  value = ''
  scrollTop = 0
  scrolled: unknown[] = []
  focused = false
  selection: [number, number] | null = null
  private text = ''
  constructor(readonly tagName: string, text = '') { this.text = text }
  get className() { return [...this.classes].join(' ') }
  set className(value: string) { this.classes = new Set(value.split(' ').filter(Boolean)) }
  get classList() { return {contains: (name: string) => this.classes.has(name)} }
  get textContent(): string { return this.children.length ? this.children.map(child => child.textContent).join('') : this.text }
  set textContent(value: string) { this.children = []; this.text = value }
  append(...nodes: Fake[]) { this.children.push(...nodes) }
  replaceChildren(...nodes: Fake[]) { this.children = nodes }
  addEventListener(name: string, listener: () => void) { this.listeners.set(name, listener) }
  click() { this.listeners.get('click')?.() }
  focus() { this.focused = true }
  setSelectionRange(start: number, end: number) { this.selection = [start, end] }
  scrollIntoView(options: unknown) { this.scrolled.push(options) }
  /** Enough of a selector: `.class`, `tag`, `tag.class`, or a list of tags. */
  matches(selector: string): boolean {
    return selector.split(',').map(part => part.trim()).some(part => {
      const [tag, ...classes] = part.split('.')
      return (!tag || tag.toUpperCase() === this.tagName) && classes.every(name => this.classes.has(name))
    })
  }
  querySelectorAll(selector: string): Fake[] {
    return this.children.flatMap(child => [...(child.matches(selector) ? [child] : []), ...child.querySelectorAll(selector)])
  }
  querySelector(selector: string): Fake | null {
    if (selector.includes(' ')) {
      const [outer, ...inner] = selector.split(' ')
      for (const node of this.querySelectorAll(outer!)) { const found = node.querySelector(inner.join(' ')); if (found) return found }
      return null
    }
    return this.querySelectorAll(selector)[0] ?? null
  }
}

const document = {createElement: (tag: string) => new Fake(tag.toUpperCase())} as unknown as Document
const node = (tag: string, text = '', className = '') => Object.assign(new Fake(tag.toUpperCase(), text), {className})

function readingPane(...headings: [string, string][]) {
  const pane = node('div', '', 'note-pane'), article = node('article', '', 'note-reading')
  pane.dataset.mode = 'reading'
  article.append(...headings.map(([tag, text]) => node(tag, text)))
  pane.append(node('h1', 'Nom du fichier', 'note-file-title'), article)
  return pane
}

function codePane(value: string) {
  const pane = node('div', '', 'note-pane'), source = node('textarea', '', 'note-source')
  pane.dataset.mode = 'code'
  source.value = value
  pane.append(node('h1', 'Nom du fichier', 'note-file-title'), source)
  return {pane, source}
}

function mount(pane: () => Fake | null) {
  let changed: (() => void) | undefined, stopped = false, pending: (() => void) | null = null
  const outline = createOutline({document, activePane: () => pane() as unknown as Element,
    watch: listener => { changed = listener; return () => { stopped = true } },
    schedule: run => { pending = run; return () => { pending = null } },
    lineHeight: () => 20})
  const root = outline.element as unknown as Fake
  const list = root.children[0]!, empty = root.children[1]!
  return {outline, root, list, empty, buttons: () => list.querySelectorAll('button'),
    change: () => changed?.(), run: () => { const run = pending; pending = null; run?.() }, stopped: () => stopped}
}

test('the panel lists the headings of a reading pane, without the title of the file, indented by level', () => {
  const pane = readingPane(['h2', 'Premiers pas'], ['h3', 'Détail'], ['h2', '  '], ['h2', 'Suite'])
  const {root, buttons, empty} = mount(() => pane)
  expect(root.id).toBe('ardoisix-outline')
  expect(root.classList.contains('ardoisix-outline')).toBe(true)
  expect(buttons().map(button => button.textContent)).toEqual(['Premiers pas', 'Détail', 'Suite'])
  expect(buttons().map(button => button.style.paddingInlineStart)).toEqual(['0.5rem', '1.4rem', '0.5rem'])
  expect(empty.hidden).toBe(true)
  buttons()[1]!.click()
  expect(pane.querySelectorAll('h3')[0]!.scrolled).toEqual([{block: 'start', behavior: 'smooth'}])
})

test('in Markdown mode a heading puts the caret at the start of its line and scrolls the source to it', () => {
  const {pane, source} = codePane('# Un\n\nTexte\n## Deux\n')
  const {buttons} = mount(() => pane)
  expect(buttons().map(button => button.textContent)).toEqual(['Un', 'Deux'])
  buttons()[1]!.click()
  expect(source.focused).toBe(true)
  expect(source.selection).toEqual([12, 12])
  expect(source.scrollTop).toBe(60)
})

test('the empty state tells a missing note from a note without headings', () => {
  let pane: Fake | null = null
  const {outline, empty, buttons} = mount(() => pane)
  expect(empty.hidden).toBe(false)
  expect(empty.textContent).toBe('Aucune note ouverte.')
  pane = readingPane(['p', 'Texte'])
  outline.refresh()
  expect(empty.textContent).toBe('Aucun titre dans cette note.')
  expect(buttons()).toEqual([])
})

test('the list is rebuilt only when the headings change, and a click reaches the heading shown now', () => {
  let pane = readingPane(['h2', 'Un'], ['h2', 'Deux'])
  const {outline, buttons} = mount(() => pane)
  const first = buttons()
  // The pane is drawn again with the same headings: the buttons (and their focus) stay.
  pane = readingPane(['h2', 'Un'], ['h2', 'Deux'])
  outline.refresh()
  expect(buttons()[0]).toBe(first[0]!)
  expect(buttons()[1]).toBe(first[1]!)
  first[1]!.click()
  expect(pane.querySelectorAll('h2')[1]!.scrolled).toHaveLength(1)
  pane = readingPane(['h2', 'Un'], ['h2', 'Trois'])
  outline.refresh()
  expect(buttons().map(button => button.textContent)).toEqual(['Un', 'Trois'])
  expect(buttons()[0]).not.toBe(first[0])
})

test('a change is read after the delay; once disposed the panel stops watching and reading', () => {
  let pane = readingPane(['h1', 'Un'])
  const {outline, buttons, change, run, stopped} = mount(() => pane)
  pane = readingPane(['h1', 'Un'], ['h2', 'Deux'])
  change()
  expect(buttons()).toHaveLength(1)
  run()
  expect(buttons()).toHaveLength(2)
  change()
  outline.dispose()
  expect(stopped()).toBe(true)
  pane = readingPane()
  run()
  outline.refresh()
  expect(buttons()).toHaveLength(2)
})

test('the headings of a pane, whatever its mode, and the active pane of the notebook', () => {
  expect(headingsOf(null)).toBe(null)
  const visual = node('div', '', 'note-pane'), editor = node('div', '', 'ProseMirror')
  visual.dataset.mode = 'visual'
  editor.append(node('h1', 'Titre'), node('p', 'Texte'), node('h4', 'Bas'))
  visual.append(node('h1', 'Nom du fichier', 'note-file-title'), editor)
  expect(headingsOf(visual as unknown as Element)!.headings.map(({level, text}) => [level, text])).toEqual([[1, 'Titre'], [4, 'Bas']])
  // A source shown in another mode is not read.
  const {pane} = codePane('# Un\n')
  pane.dataset.mode = 'visual'
  expect(headingsOf(pane as unknown as Element)).toEqual({headings: []})

  const root = node('main'), main = node('section', '', 'dock-group dock-active'), view = node('div')
  view.id = 'view'
  const shown = readingPane()
  main.append(view)
  view.append(shown)
  root.append(main)
  expect(activePaneIn(root as unknown as ParentNode)).toBe(shown as unknown as Element)
  expect(activePaneIn(node('main') as unknown as ParentNode)).toBe(null)
})

test('a heading selected before the change is read goes to the note shown now, if it is still there', () => {
  let pane = readingPane(['h2', 'Un'], ['h2', 'Deux'])
  const {buttons} = mount(() => pane)
  // Another mode is drawn, not yet read by the panel.
  pane = readingPane(['h2', 'Un'], ['h2', 'Deux'])
  buttons()[1]!.click()
  expect(pane.querySelectorAll('h2')[1]!.scrolled).toHaveLength(1)
  // The heading at that place changed: nothing scrolls, the list shows the note.
  const old = buttons()[1]!
  pane = readingPane(['h2', 'Un'], ['h2', 'Trois'])
  old.click()
  expect(pane.querySelectorAll('h2')[1]!.scrolled).toEqual([])
  expect(buttons().map(button => button.textContent)).toEqual(['Un', 'Trois'])

  const code = codePane('# Un\n')
  pane = code.pane
  const {buttons: lines} = mount(() => pane)
  // Typed above the heading since the list was drawn: the caret goes to its line now.
  code.source.value = 'Avant\n# Un\n'
  lines()[0]!.click()
  expect(code.source.selection).toEqual([6, 6])
})
