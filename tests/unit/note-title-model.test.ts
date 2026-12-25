// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// The title above a note: typed over, it renames or moves the note.
import {expect, test} from 'bun:test'
import {placeChange, placeOf, renameArgument, titleChange, titleOf} from '../../ardoisix-shell/ardoisix-note-title-model.mts'

test('the title is the file name without its extension', () => {
  expect(titleOf('Projets/Idées.md')).toBe('Idées')
  expect(titleOf('Lire.markdown')).toBe('Lire')
  expect(placeOf('Projets/Idées.MD')).toBe('Projets/Idées')
})

test('a new name renames, a path moves, nothing new asks nothing', () => {
  expect(titleChange('Projets/Idées.md', ' Pistes ')).toEqual({kind: 'rename', name: 'Pistes'})
  expect(titleChange('Projets/Idées.md', 'Idées')).toBeNull()
  expect(titleChange('Projets/Idées.md', '  ')).toBeNull()
  expect(titleChange('Projets/Idées.md', 'Archives/Idées')).toEqual({kind: 'move', folder: 'Archives', name: 'Idées'})
  expect(titleChange('Projets/Idées.md', '/Idées')).toEqual({kind: 'move', folder: '', name: 'Idées'})
  expect(titleChange('Projets/Idées.md', 'Projets/Pistes')).toEqual({kind: 'rename', name: 'Pistes'})
  expect(titleChange('Projets/Idées.md', 'Projets/Idées')).toBeNull()
})

test('a path with an empty, dot or dot-dot part asks nothing', () => {
  for (const typed of ['a//b', '../b', 'a/./b', 'a/', 'a/..']) expect(titleChange('N.md', typed)).toBeNull()
})

test('the host is given the new name or the vault path of the move', () => {
  expect(renameArgument({kind: 'rename', name: 'Pistes'})).toBe('Pistes')
  expect(renameArgument({kind: 'move', folder: 'Archives', name: 'Idées'})).toBe('Archives/Idées')
  expect(renameArgument({kind: 'move', folder: '', name: 'Idées'})).toBe('/Idées')
  expect(renameArgument(null)).toBeNull()
})

test('a place without folder means the top of the vault', () => {
  expect(placeChange('Projets/Idées.md', 'Idées')).toEqual({kind: 'move', folder: '', name: 'Idées'})
  expect(placeChange('Idées.md', 'Idées')).toBeNull()
  expect(placeChange('Idées.md', 'Projets/Idées')).toEqual({kind: 'move', folder: 'Projets', name: 'Idées'})
  expect(placeChange('Idées.md', ' ')).toBeNull()
})
