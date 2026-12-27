// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// WEB-018: what a template brings to a note, and the filling of its fields.
import {expect, test} from 'bun:test'
import {propertyKeys, splitFrontMatter, templateInsertion} from '../../ardoisix-shell/ardoisix-template-model.mts'
import {newNoteText} from '../../ardoisix-shell/ardoisix-daily-model.mts'

const MEETING = `---
type: réunion
tags:
  - réunion
participants: []
---

## Réunion du {{date:DD/MM/YYYY}} — {{title}}

- Ordre du jour
`

test('a template is split into its properties and its text', () => {
  expect(splitFrontMatter('---\na: 1\n---\nTexte\n')).toEqual({yaml: 'a: 1\n', body: 'Texte\n'})
  expect(splitFrontMatter('---\r\na: 1\r\n---')).toEqual({yaml: 'a: 1\n', body: ''})
  expect(splitFrontMatter('Texte seul\n---\n')).toEqual({yaml: '', body: 'Texte seul\n---\n'})
  expect(splitFrontMatter('---\nnon fermé\n')).toEqual({yaml: '', body: '---\nnon fermé\n'})
})

test('the properties of a template are named by their top-level keys', () => {
  expect(propertyKeys('type: réunion\ntags:\n  - a\n"date de fin": 2026\n# commentaire\n')).toEqual(['type', 'tags', 'date de fin'])
})

test('the fields of a template are filled with the title, date and time', () => {
  expect(newNoteText('# {{title}}\ncréée le {{date}} à {{time}} ({{date:DD/MM}})\n', 'Idée', new Date(2026, 11, 9, 14, 30)))
    .toBe('# Idée\ncréée le 2026-12-09 à 14:30 (09/12)\n')
})

test('inserting a template adds only the properties the note lacks, whatever their case', () => {
  const filled = newNoteText(MEETING, 'Point projet', new Date(2026, 11, 11, 9, 30))
  const inserted = templateInsertion(filled, ['Tags', 'title'])
  expect(inserted.properties).toBe('type: réunion\nparticipants: []\n')
  expect(inserted.body).toBe('## Réunion du 11/12/2026 — Point projet\n\n- Ordre du jour\n')
  expect(templateInsertion('Bonjour Note')).toEqual({properties: '', body: 'Bonjour Note'})
  expect(templateInsertion('---\ntags:\n  - a\n---\nTexte', []).properties).toBe('tags:\n  - a\n')
})
