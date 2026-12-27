// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// WEB-018: the dialog choosing a template, over a fake document and a fake note picker.
import {expect, test} from 'bun:test'
import {templateChooser, type PickerOptions} from '../../ardoisix-shell/ardoisix-template-dialog.mts'

class Node {
  children: Node[] = []
  attributes = new Map<string, string>()
  listeners = new Map<string, () => void>()
  className = ''
  textContent = ''
  parent: Node | null = null
  constructor(readonly tag: string) {}
  append(...nodes: Node[]) { for (const node of nodes) { node.parent = this; this.children.push(node) } }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter(child => child !== this); this.parent = null }
  setAttribute(name: string, value: string) { this.attributes.set(name, value) }
  addEventListener(name: string, listener: () => void) { this.listeners.set(name, listener) }
  querySelector(tag: string): Node | null { for (const child of this.children) { if (child.tag === tag) return child; const found = child.querySelector(tag); if (found) return found } return null }
  showModal() { this.attributes.set('open', '') }
  close() { this.attributes.delete('open'); this.listeners.get('close')?.() }
  click() { this.listeners.get('click')?.() }
}

function fixture(answer: (options: PickerOptions) => void) {
  const body = new Node('body')
  const document = {body, createElement: (tag: string) => new Node(tag)} as unknown as Document
  let given: PickerOptions | undefined
  const createNotePicker = (options: PickerOptions) => {
    given = options
    const root = new Node('div'), button = new Node('button')
    button.addEventListener('click', () => answer(options))
    root.append(button)
    return {element: root as unknown as HTMLElement}
  }
  let folder = ''
  const choose = templateChooser({createNotePicker, translate: text => `«${text}»`, folder: () => folder, document})
  return {body, choose, given: () => given!, setFolder: (value: string) => { folder = value }}
}

test('the dialog opens the picker at once and gives the chosen note', async () => {
  const {body, choose, given} = fixture(options => options.choose('Modèles/Réunion.md'))
  expect(await choose(['Modèles/Réunion.md', 'A.md'])).toBe('Modèles/Réunion.md')
  expect(given().notes()).toEqual(['Modèles/Réunion.md', 'A.md'])
  expect(given().none).toBe('«Annuler»')
  expect(given().templatesFirst()).toBe(true)
  expect(body.children).toEqual([])
})

test('cancelling gives null; the chosen templates folder comes first', async () => {
  let dialog: Node | undefined
  const {body, choose, given, setFolder} = fixture(() => { dialog = body.children[0] })
  setFolder('🗂 Modèles')
  const pending = choose(['A.md'])
  expect(dialog?.attributes.get('aria-label')).toBe('«Insérer un modèle»')
  expect(given().templatesFirst()).toBe('🗂 Modèles')
  dialog?.close()
  expect(await pending).toBe(null)
  const empty = fixture(options => options.choose(''))
  expect(await empty.choose(['A.md'])).toBe(null)
})
