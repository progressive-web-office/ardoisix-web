// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// Choosing a note among many: matching and ordering.
import {expect, test} from 'bun:test'
import {matchNotes, noteLabel} from '../../ardoisix-shell/ardoisix-note-picker-model.mts'

const PATHS = ['Projets/Réunion 10.md', 'Projets/Réunion 2.md', 'Archives/reunion.md', 'Réunions/Bilan.md', 'templates/Réunion.md', '⛩️ Modèles/Jour.md', 'Notes/Idée.md']

test('noteLabel drops the .md extension whatever its case', () => {
  expect(noteLabel('a/B.MD')).toBe('a/B')
  expect(noteLabel('a/b.canvas')).toBe('a/b.canvas')
})

test('matchNotes keeps the paths holding every word, ignoring case and accents, names first in natural order', () => {
  expect(matchNotes(PATHS, 'reunion')).toEqual(['Archives/reunion.md', 'Projets/Réunion 2.md', 'Projets/Réunion 10.md', 'templates/Réunion.md', 'Réunions/Bilan.md'])
  expect(matchNotes(PATHS, 'REUNION bilan')).toEqual(['Réunions/Bilan.md'])
  expect(matchNotes(PATHS, 'absent')).toEqual([])
})

test('matchNotes with an empty query keeps every path in natural order', () => {
  expect(matchNotes(PATHS, '  ')).toEqual(['⛩️ Modèles/Jour.md', 'Archives/reunion.md', 'Notes/Idée.md', 'Projets/Réunion 2.md', 'Projets/Réunion 10.md', 'Réunions/Bilan.md', 'templates/Réunion.md'])
})

test('matchNotes puts the templates first, under a folder named for them or the folder chosen', () => {
  expect(matchNotes(PATHS, '', {templatesFirst: true}).slice(0, 2)).toEqual(['⛩️ Modèles/Jour.md', 'templates/Réunion.md'])
  expect(matchNotes(PATHS, 'reunion', {templatesFirst: true})[0]).toBe('templates/Réunion.md')
  expect(matchNotes(PATHS, '', {templatesFirst: ' /notes/ '})[0]).toBe('Notes/Idée.md')
  expect(matchNotes(PATHS, '', {templatesFirst: ''}).slice(0, 2)).toEqual(['⛩️ Modèles/Jour.md', 'templates/Réunion.md'])
})
