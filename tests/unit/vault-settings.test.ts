// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// WEB-020: the settings a browser vault keeps, the recent notes among them.
import {expect, test} from 'bun:test'
import {SETTINGS_KEY, afterChange, kdbxSettings, mergeSettings, readSettings, storeKdbxSettings, storedSettings} from '../../src/vault-settings.ts'

const DEFAULTS = {recentCount: 20, recentNotes: []}

test('settings read from storage are checked, each unreadable value falling back to its default', () => {
  expect(readSettings(undefined)).toEqual(DEFAULTS)
  expect(readSettings('{}')).toEqual(DEFAULTS)
  expect(readSettings({recentCount: 10, recentNotes: ['A.md', 'B.md']})).toEqual({recentCount: 10, recentNotes: ['A.md', 'B.md']})
  expect(readSettings({recentCount: 101, recentNotes: 'A.md'})).toEqual(DEFAULTS)
  expect(readSettings({recentCount: 2.5, recentNotes: ['A.md', 7, 'A.md', '', 'B.md']})).toEqual({recentCount: 20, recentNotes: ['A.md', 'B.md']})
  expect(readSettings({recentCount: 0}).recentCount).toBe(0)
  const many = Array.from({length: 150}, (_, i) => `N${i}.md`)
  expect(readSettings({recentNotes: many}).recentNotes.length).toBe(100)
})

test('a change of the settings is refused when it is not one the vault keeps', () => {
  expect(mergeSettings(DEFAULTS, {recentCount: 50})).toEqual({recentCount: 50, recentNotes: []})
  expect(mergeSettings({recentCount: 50, recentNotes: ['A.md']}, {recentNotes: []})).toEqual({recentCount: 50, recentNotes: []})
  expect(mergeSettings(DEFAULTS, {recentCount: -1})).toBeNull()
  expect(mergeSettings(DEFAULTS, {recentCount: '20'})).toBeNull()
  expect(mergeSettings(DEFAULTS, {recentNotes: [1]})).toBeNull()
  expect(mergeSettings(DEFAULTS, {theme: 'dark'})).toBeNull()
  expect(mergeSettings(DEFAULTS, null)).toBeNull()
})

test('edits of the vault put the note first; renamed notes follow, deleted files leave, drawings are not listed', () => {
  let settings = readSettings({recentCount: 10, recentNotes: ['A.md']})
  settings = afterChange(settings, {kind: 'created', path: 'B.md'})
  settings = afterChange(settings, {kind: 'saved', path: 'A.md'})
  expect(settings).toEqual({recentCount: 10, recentNotes: ['A.md', 'B.md']})
  settings = afterChange(settings, {kind: 'renamed', from: 'B.md', to: 'Projets/B.md'})
  expect(settings.recentNotes).toEqual(['A.md', 'Projets/B.md'])
  settings = afterChange(settings, {kind: 'saved', path: 'Dessins/Croquis.svg'})
  settings = afterChange(settings, {kind: 'created', path: 'Dessins/Trait.inkml'})
  expect(settings.recentNotes).toEqual(['A.md', 'Projets/B.md'])
  settings = afterChange(settings, {kind: 'deleted', path: 'A.md'})
  expect(settings.recentNotes).toEqual(['Projets/B.md'])
  expect(afterChange(settings, {kind: 'saved', path: 'Base.base'}).recentNotes).toEqual(['Base.base', 'Projets/B.md'])
})

test('only settings that differ from their defaults are stored', () => {
  expect(storedSettings(DEFAULTS)).toBeUndefined()
  expect(storedSettings({recentCount: 0, recentNotes: []})).toEqual({recentCount: 0, recentNotes: []})
  expect(storedSettings({recentCount: 20, recentNotes: ['A.md']})).toEqual({recentCount: 20, recentNotes: ['A.md']})
})

test('an encrypted vault keeps its settings in the custom data of its KDBX file', () => {
  const data = new Map<string, {value?: string}>([['Ardoisix.Profile', {value: 'notes/1'}]])
  expect(kdbxSettings(data)).toEqual(DEFAULTS)
  storeKdbxSettings(data, {recentCount: 30, recentNotes: ['Secret.md']})
  expect(JSON.parse(data.get(SETTINGS_KEY)?.value ?? '')).toEqual({recentCount: 30, recentNotes: ['Secret.md']})
  expect(kdbxSettings(data)).toEqual({recentCount: 30, recentNotes: ['Secret.md']})
  // Back to the defaults, the file is left as a vault that never kept any.
  storeKdbxSettings(data, DEFAULTS)
  expect([...data.keys()]).toEqual(['Ardoisix.Profile'])
  data.set(SETTINGS_KEY, {value: 'not json'})
  expect(kdbxSettings(data)).toEqual(DEFAULTS)
})
