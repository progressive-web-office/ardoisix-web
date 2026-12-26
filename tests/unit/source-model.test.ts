// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// The language shown on the source mode of an open file.
import {expect, test} from 'bun:test'
import {sourceFormat} from '../../ardoisix-shell/ardoisix-source-model.mts'

test('names the language of each kind of vault file', () => {
  expect(sourceFormat('Projets/Idées.md')).toBe('Markdown')
  expect(sourceFormat('Plan.canvas')).toBe('JSON')
  expect(sourceFormat('Livres.BASE')).toBe('YAML')
  expect(sourceFormat('Dessin.inkml')).toBe('InkML')
  expect(sourceFormat('logo.svg')).toBe('SVG')
})

test('takes a path without extension for a note and another one for text', () => {
  expect(sourceFormat('Sans extension')).toBe('Markdown')
  expect(sourceFormat('dossier.v2/Note')).toBe('Markdown')
  expect(sourceFormat(undefined)).toBe('Markdown')
  expect(sourceFormat('notes.txt')).toBe('Texte')
})
