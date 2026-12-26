// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// Links typed in the properties of a note, dropped links and suggested values.
import {expect, test} from 'bun:test'
import {bracketTyped, droppedLinks, insertLink, linkQuery, linkText, suggestLinks, suggestValues, wikiText} from '../../ardoisix-shell/ardoisix-property-links-model.mts'

const PATHS = ['Cours/Électricité.md', 'Cours/Électronique.md', 'TP/Électricité.md', 'Notes/Le cours.md', 'img/photo.png']

test('linkQuery finds the [[ left open before the caret', () => {
  expect(linkQuery('voir [[Élec', 11)).toEqual({from: 5, query: 'Élec'})
  expect(linkQuery('[[a]] et b', 10)).toBeNull()
  expect(linkQuery('[[a|b', 5)).toBeNull()
  expect(linkQuery('sans lien', 4)).toBeNull()
})

test('suggestLinks ranks names starting with the query, then names holding it, then paths', () => {
  expect(suggestLinks(PATHS, 'elec')).toEqual(['Cours/Électricité.md', 'TP/Électricité.md', 'Cours/Électronique.md'])
  expect(suggestLinks(PATHS, 'cours')).toEqual(['Notes/Le cours.md', 'Cours/Électricité.md', 'Cours/Électronique.md'])
  expect(suggestLinks(PATHS, '', 2)).toHaveLength(2)
})

test('linkText gives the name, or the path when two notes share it', () => {
  expect(linkText('Cours/Électronique.md', PATHS)).toBe('[[Électronique]]')
  expect(linkText('TP/Électricité.md', PATHS)).toBe('[[TP/Électricité]]')
  expect(linkText('img/photo.png', PATHS)).toBe('[[photo.png]]')
})

test('insertLink replaces the typed text and closing brackets after the caret', () => {
  expect(insertLink('a [[Ele]] b', 2, 7, '[[Électricité]]')).toEqual({text: 'a [[Électricité]] b', caret: 17})
  expect(insertLink('a [[Ele', 2, 7, '[[X]]')).toEqual({text: 'a [[X]]', caret: 7})
})

test('bracketTyped wraps a selection, then links it once wrapped twice', () => {
  expect(bracketTyped('a ', '', ' b')).toBeNull()
  expect(bracketTyped('a ', 'Note', ' b')).toEqual({kind: 'wrap'})
  expect(bracketTyped('a [', ' Note ', '] b')).toEqual({kind: 'link', name: 'Note'})
  expect(bracketTyped('a [', 'a|b', '] b')).toEqual({kind: 'wrap'})
})

test('wikiText writes the shown text only when it differs from the target', () => {
  expect(wikiText('wiki:Cours%2F%C3%89lec.md', 'Élec.md')).toBe('[[Cours/Élec.md]]')
  expect(wikiText('wiki:Cours/Élec.md', 'Élec')).toBe('[[Cours/Élec.md|Élec]]')
  expect(wikiText('wiki:Note', 'autre')).toBe('[[Note|autre]]')
  expect(wikiText('wiki:!img.png', '')).toBe('![[img.png]]')
  expect(wikiText('wiki:%E0', null)).toBe('[[%E0]]')
})

test('droppedLinks reads editor links, then wikilinks, then a note path, then web addresses', () => {
  expect(droppedLinks({html: '<a href="wiki:A&amp;B">A&amp;B</a><a href="wiki:C"><b>D</b></a>'})).toEqual(['[[A&B]]', '[[C|D]]'])
  expect(droppedLinks({text: 'x [[A]] ![[ B ]] [[A]]'})).toEqual(['[[A]]', '[[B]]'])
  expect(droppedLinks({text: 'cours/électronique'}, PATHS)).toEqual(['[[Électronique]]'])
  expect(droppedLinks({uris: 'https://a.org/x', text: 'voir http://b.org'})).toEqual(['https://a.org/x', 'http://b.org'])
  expect(droppedLinks()).toEqual([])
})

test('suggestValues keeps values holding the typed text, without those present or typed exactly', () => {
  const [link, tag, word, short] = [{value: '[[Électricité]]', count: 3}, {value: '#cours', count: 2}, {value: 'Électronique', count: 1}, {value: 'TP', count: 1}] as const
  const values = [link, tag, word, short]
  expect(suggestValues(values, 'elec')).toEqual([link, word])
  expect(suggestValues(values, '', ['cours', '[[electricite|x]]'])).toEqual([word, short])
  expect(suggestValues(values, 'tp')).toEqual([])
  expect(suggestValues(values, '', [], 1)).toEqual([link])
})
