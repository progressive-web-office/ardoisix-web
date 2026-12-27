// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// WEB-018: new notes start from the template of new notes.
import {expect, test} from 'bun:test'
import {withNewNoteTemplate} from '../../ardoisix-shell/ardoisix-new-note.mts'

interface Note { path: string, source: string, rev: number }

function fakeHost(initial: Record<string, string>) {
  const notes = new Map<string, Note>(Object.entries(initial).map(([path, source], i) => [`n${i}`, {path, source, rev: 0}]))
  let next = notes.size
  const writes: string[] = []
  const add = (path: string) => {
    const noteId = `n${next++}`
    notes.set(noteId, {path, source: '', rev: 0})
    return {kind: 'created', noteId, path}
  }
  return {
    notes, writes, extra: 'kept',
    list: async () => [...notes].map(([noteId, note]) => ({noteId, path: note.path})),
    read: async (id: string) => {
      const note = notes.get(id)
      return note ? {kind: 'opened', noteId: id, path: note.path, source: note.source, revision: `r${note.rev}`} : {kind: 'refused'}
    },
    write: async ({noteId, baseRevision, source}: {noteId: string, baseRevision: unknown, source: string}) => {
      const note = notes.get(noteId)!
      if (`r${note.rev}` !== baseRevision) return {kind: 'conflict'}
      writes.push(noteId)
      note.source = source
      note.rev++
      return {kind: 'saved', revision: `r${note.rev}`}
    },
    createAt: async (path: string) => [...notes.values()].some(note => note.path === path) ? {kind: 'exists', path} : add(path),
    create: async (title: string) => add(`${title}.md`),
  }
}

const fill = (source: string, title: string) => source.replaceAll('{{title}}', title)
const sourceOf = (host: ReturnType<typeof fakeHost>, path: string) => [...host.notes.values()].find(note => note.path === path)?.source

test('new notes start with the chosen template; none keeps them empty; the rest of the host is kept', async () => {
  const host = fakeHost({'Modèles/Note.md': '---\ntags: []\n---\n# {{title}}\n'})
  let chosen = 'Modèles/Note.md'
  const wrapped = withNewNoteTemplate(host, {template: () => chosen, fill})
  expect(wrapped.extra).toBe('kept')
  const created = await wrapped.createAt('Projets/Plan.md') as {kind: string, revision?: string}
  expect(created.kind).toBe('created')
  expect(created.revision).toBe('r1')
  expect(sourceOf(host, 'Projets/Plan.md')).toBe('---\ntags: []\n---\n# Plan\n')
  await wrapped.create('Liste')
  expect(sourceOf(host, 'Liste.md')).toBe('---\ntags: []\n---\n# Liste\n')
  chosen = ''
  await wrapped.createAt('Vide.md')
  expect(sourceOf(host, 'Vide.md')).toBe('')
})

test('a missing template, an existing note or the template itself are left alone', async () => {
  const host = fakeHost({'Modèles/Note.md': '# {{title}}', 'A.md': 'texte'})
  const missing = withNewNoteTemplate(host, {template: () => 'Absent.md', fill})
  expect((await missing.createAt('B.md') as {kind: string}).kind).toBe('created')
  expect(sourceOf(host, 'B.md')).toBe('')
  const wrapped = withNewNoteTemplate(host, {template: () => 'Modèles/Note.md', fill})
  expect((await wrapped.createAt('A.md') as {kind: string}).kind).toBe('exists')
  expect(sourceOf(host, 'A.md')).toBe('texte')
  // A note created at the path of the template, whatever its case, stays as created.
  expect((await wrapped.createAt('modèles/note.md') as {kind: string}).kind).toBe('created')
  expect(sourceOf(host, 'modèles/note.md')).toBe('')
  expect(host.writes.length).toBe(0)
})

test('a failing template keeps the new note, empty', async () => {
  const host = fakeHost({'Modèle.md': '# {{title}}'})
  const wrapped = withNewNoteTemplate(host, {template: () => 'Modèle.md', fill: () => { throw new Error('broken') }})
  expect((await wrapped.create('Idée') as {kind: string}).kind).toBe('created')
  expect(sourceOf(host, 'Idée.md')).toBe('')
})

test('a new note goes to the folder chosen for new notes', async () => {
  const host = fakeHost({'Modèle.md': '# {{title}}\n'})
  let folder = 'Boîte/Entrée'
  const wrapped = withNewNoteTemplate(host, {template: () => 'Modèle.md', folder: () => folder, fill})
  expect((await wrapped.create('Idée') as {path: string}).path).toBe('Boîte/Entrée/Idée.md')
  expect(sourceOf(host, 'Boîte/Entrée/Idée.md')).toBe('# Idée\n')
  expect((await wrapped.createAt('Projets/Plan.md') as {path: string}).path).toBe('Projets/Plan.md')
  folder = ' / '
  expect((await wrapped.create('Racine') as {path: string}).path).toBe('Racine.md')
})

test('a host without createAt creates new notes at the root', async () => {
  const {createAt: _, ...host} = fakeHost({'Modèle.md': '# {{title}}\n'})
  const wrapped = withNewNoteTemplate(host, {template: () => 'Modèle.md', folder: () => 'Boîte', fill})
  expect('createAt' in wrapped).toBe(false)
  expect((await wrapped.create('Idée') as {path: string}).path).toBe('Idée.md')
  expect(sourceOf(host as ReturnType<typeof fakeHost>, 'Idée.md')).toBe('# Idée\n')
})
