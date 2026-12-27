// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// WEB-018: inserting a template into the open note, with a fake editor and host.
import {expect, test} from 'bun:test'
import {applyTemplate, insertTemplate, type TemplateEditor, type TemplateHost} from '../../ardoisix-shell/ardoisix-template-insert.mts'

function fakeEditor({meta = {}, frontMatter, text = '', readOnly = false}: {meta?: Record<string, unknown>, frontMatter?: string, text?: string, readOnly?: boolean} = {}) {
  const log: string[] = []
  let content = text
  const editor: TemplateEditor & {content: () => string, log: string[]} = {
    log, content: () => content, readOnly,
    doc: {meta, extras: frontMatter === undefined ? {} : {frontMatter}},
    view: {
      state: {selection: {from: 0}, doc: {textBetween: (from: number, to: number) => content.slice(from, to)}, tr: {delete: (from: number, to: number) => ['delete', from, to]}},
      dispatch: (tr: unknown) => { const [, from, to] = tr as [string, number, number]; content = content.slice(0, from) + content.slice(to); log.push('dispatch') },
    },
    insertSnippetBody: (markdown: string) => { content = markdown + content; log.push('insert') },
    renderFurniture: () => { log.push('furniture') },
    changed: () => { log.push('changed') },
    focus: () => { log.push('focus') },
  }
  return editor
}

function fakeHost(editor: TemplateEditor | null, overrides: Partial<TemplateHost> = {}) {
  const said: string[] = []
  const offered: string[][] = []
  const host: TemplateHost = {
    editor: () => editor,
    current: () => 'Projets/Plan.md',
    notes: () => ['Projets/Plan.md', 'Modèles/Réunion.md', 'Dessins/Trait.inkml', 'Autre.markdown'],
    read: async path => path === 'Modèles/Réunion.md' ? '---\ntype: réunion\ntags: []\n---\n## {{title}}\n' : null,
    choose: async notes => { offered.push([...notes]); return 'Modèles/Réunion.md' },
    fill: (source, title) => source.replaceAll('{{title}}', title),
    translate: text => `«${text}»`,
    say: text => { said.push(text) },
    ...overrides,
  }
  return {host, said, offered}
}

test('the chosen template goes at the caret, its fields filled, adding the missing properties', async () => {
  const editor = fakeEditor({meta: {tags: ['a']}, text: 'suite'})
  const {host, said, offered} = fakeHost(editor)
  expect(await insertTemplate(host)).toBe('inserted')
  expect(offered).toEqual([['Modèles/Réunion.md', 'Autre.markdown']])
  expect(editor.doc?.extras?.['frontMatter']).toBe('type: réunion\n')
  expect(editor.content()).toBe('\n\n## Plan\nsuite')
  expect(editor.log).toEqual(['furniture', 'changed', 'insert', 'dispatch', 'focus'])
  expect(said).toEqual([])
})

test('existing properties are kept and extended on a line of their own', async () => {
  const editor = fakeEditor({frontMatter: 'type: note'})
  await applyTemplate(editor, '---\nType: autre\nstatut: brouillon\n---\nTexte')
  expect(editor.doc?.extras?.['frontMatter']).toBe('type: note\nstatut: brouillon\n')
  expect(editor.content()).toBe('Texte')
  expect(editor.log).toEqual(['furniture', 'changed', 'insert', 'focus'])
})

test('a template with nothing to add changes nothing but the focus', async () => {
  const editor = fakeEditor({meta: {type: 'x'}})
  await applyTemplate(editor, '---\ntype: y\n---\n\n')
  expect(editor.log).toEqual(['focus'])
})

test('without an open note, or in a read-only note, nothing is offered', async () => {
  const none = fakeHost(null)
  expect(await insertTemplate(none.host)).toBe('refused')
  expect(none.said).toEqual(['«Ouvrez une note pour y insérer un modèle.»'])
  expect(none.offered).toEqual([])
  const locked = fakeHost(fakeEditor({readOnly: true}))
  expect(await insertTemplate(locked.host)).toBe('refused')
  expect(locked.said).toEqual(['«Cette note est en lecture seule.»'])
})

test('cancelling, an unreadable template or another note opened meanwhile leave the note alone', async () => {
  const editor = fakeEditor({text: 'x'})
  expect(await insertTemplate(fakeHost(editor, {choose: async () => null}).host)).toBe('cancelled')
  const unreadable = fakeHost(editor, {read: async () => null})
  expect(await insertTemplate(unreadable.host)).toBe('refused')
  expect(unreadable.said).toEqual(['«Lecture du modèle impossible.»'])
  let current = 'Projets/Plan.md'
  const moved = fakeHost(editor, {current: () => current, choose: async () => { current = 'Autre.md'; return 'Modèles/Réunion.md' }})
  expect(await insertTemplate(moved.host)).toBe('refused')
  expect(moved.said).toEqual(['«La note ouverte a changé.»'])
  const failing = fakeHost(editor, {fill: () => { throw new Error('broken') }})
  expect(await insertTemplate(failing.host)).toBe('refused')
  expect(failing.said).toEqual(['«Insertion du modèle impossible.»'])
  expect(editor.content()).toBe('x')
  expect(editor.log).toEqual([])
})
