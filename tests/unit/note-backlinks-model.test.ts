// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// The parts of a line citing a note, its links or its name marked.
import {expect, test} from 'bun:test'
import {linkParts, mentionParts} from '../../ardoisix-shell/ardoisix-note-backlinks-model.mts'

const marked = (parts: {text: string, mark: boolean}[]) => parts.filter(part => part.mark).map(part => part.text)

test('marks the wikilinks and Markdown links to the note', () => {
  const line = 'Voir [[Idées]], ![[Projets/Idées#Titre|ici]] et [texte](Projets/Id%C3%A9es.md) mais pas [[Autre]].'
  expect(marked(linkParts(line, 'Projets/Idées.md'))).toEqual(['[[Idées]]', '![[Projets/Idées#Titre|ici]]', '[texte](Projets/Id%C3%A9es.md)'])
  expect(linkParts(line, 'Projets/Idées.md').map(part => part.text).join('')).toBe(line)
})

test('leaves web links and other notes unmarked', () => {
  expect(marked(linkParts('[site](https://exemple.org/Idées.md) [[Idées bis]]', 'Idées.md'))).toEqual([])
  expect(linkParts('', 'Idées.md')).toEqual([])
})

test('marks the whole-word mentions of the name, whatever the case', () => {
  expect(marked(mentionParts('Idées, idées et Idéesbis', 'Projets/Idées.md'))).toEqual(['Idées', 'idées'])
  expect(mentionParts('rien', '.md')).toEqual([{text: 'rien', mark: false}])
})
