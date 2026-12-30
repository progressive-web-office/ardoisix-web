// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// WEB-022: the headings of a Markdown source, their indent and the empty state of the outline.
import {expect, test} from 'bun:test'
import {headingIndents, lineOf, markdownHeadings, outlineMessage, sameHeadings} from '../../ardoisix-shell/ardoisix-outline-model.mts'

test('the ATX headings of a source, in order, with their level and the offset of their line', () => {
  const source = '# Premiers pas\n\nTexte.\n\n## Détail\n### Plus bas\n'
  expect(markdownHeadings(source)).toEqual([
    {level: 1, text: 'Premiers pas', offset: 0},
    {level: 2, text: 'Détail', offset: 24},
    {level: 3, text: 'Plus bas', offset: 34},
  ])
  expect(source.slice(24, 33)).toBe('## Détail')
})

test('a heading needs a space after its marks, at most six marks and three spaces before', () => {
  const source = '#mot-clé\n####### Sept\n    # Code indenté\n   # Trois espaces\n#\tTabulation\n###### Six\n'
  expect(markdownHeadings(source).map(heading => [heading.level, heading.text])).toEqual([[1, 'Trois espaces'], [1, 'Tabulation'], [6, 'Six']])
})

test('the closing sequence is left out, a # inside the text stays', () => {
  expect(markdownHeadings('## Titre ##\n## C#\n## Fin #   \n### ###\n#\n').map(heading => heading.text)).toEqual(['Titre', 'C#', 'Fin'])
})

test('headings inside fenced code blocks are not headings, until the fence closes', () => {
  const source = '# Avant\n```md\n# Dans le code\n~~~\n# Toujours dedans\n```\n## Après\n~~~~\n# Code\n~~~\n# Encore\n~~~~\n### Fin\n'
  expect(markdownHeadings(source).map(heading => heading.text)).toEqual(['Avant', 'Après', 'Fin'])
  expect(markdownHeadings('```\n# Jamais fermé\n').map(heading => heading.text)).toEqual([])
})

test('front matter is not read for headings, and offsets count it', () => {
  const source = '---\n# commentaire: yaml\ntitre: Note\n---\n# Vrai titre\n'
  expect(markdownHeadings(source)).toEqual([{level: 1, text: 'Vrai titre', offset: 40}])
  expect(markdownHeadings('Texte\n---\n# Pas une propriété\n').map(heading => heading.text)).toEqual(['Pas une propriété'])
})

test('Windows line ends keep the offsets of the source', () => {
  const source = '# Un\r\n\r\n## Deux\r\n'
  expect(markdownHeadings(source)).toEqual([{level: 1, text: 'Un', offset: 0}, {level: 2, text: 'Deux', offset: 8}])
})

test('the indent of a heading counts from the highest level of the note', () => {
  expect(headingIndents([{level: 2}, {level: 3}, {level: 2}, {level: 4}])).toEqual([0, 1, 0, 2])
  expect(headingIndents([{level: 3}, {level: 1}])).toEqual([2, 0])
  expect(headingIndents([])).toEqual([])
})

test('two outlines are the same when their levels and texts are', () => {
  expect(sameHeadings([{level: 1, text: 'A'}], [{level: 1, text: 'A'}])).toBe(true)
  expect(sameHeadings([{level: 1, text: 'A'}], [{level: 2, text: 'A'}])).toBe(false)
  expect(sameHeadings([{level: 1, text: 'A'}], [{level: 1, text: 'B'}])).toBe(false)
  expect(sameHeadings([{level: 1, text: 'A'}], [])).toBe(false)
  expect(sameHeadings([], [])).toBe(true)
})

test('the empty state says whether a note is shown', () => {
  expect(outlineMessage(false, 0)).toBe('Aucune note ouverte.')
  expect(outlineMessage(true, 0)).toBe('Aucun titre dans cette note.')
  expect(outlineMessage(true, 2)).toBe('')
})

test('the line of an offset, from zero', () => {
  expect(lineOf('a\nb\nc', 0)).toBe(0)
  expect(lineOf('a\nb\nc', 2)).toBe(1)
  expect(lineOf('a\nb\nc', 4)).toBe(2)
})
