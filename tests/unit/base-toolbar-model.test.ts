// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// The toolbar of a base view: sort, filters, search and new bases.
import {expect, test} from 'bun:test'
import {cellText, embeddedBase, FILE_PROPERTIES, filterExpression, freeBasePath, isAdjusted, nextSort, OPERATORS, propertyExpression, searchResult, type Cell, type Result} from '../../ardoisix-shell/ardoisix-base-toolbar-model.mts'

test('the toolbar says when it changed what a view says', () => {
  expect(FILE_PROPERTIES).toContain('file.mtime')
  expect(OPERATORS.map(([id]) => id)).toEqual(['contains', 'notContains', 'equals', 'differs', 'greater', 'less', 'empty', 'filled'])
  expect(isAdjusted(null)).toBe(false)
  expect(isAdjusted({})).toBe(false)
  expect(isAdjusted({groupBy: null})).toBe(true)
  expect(isAdjusted({filters: []})).toBe(false)
  expect(isAdjusted({filters: ['x']})).toBe(true)
})

test('a click on a header sorts up, then down, then not', () => {
  expect(nextSort(undefined, 'titre')).toEqual([{property: 'titre', descending: false}])
  expect(nextSort([{property: 'titre', descending: false}], 'titre')).toEqual([{property: 'titre', descending: true}])
  expect(nextSort([{property: 'titre', descending: true}], 'titre')).toEqual([])
  expect(nextSort([{property: 'date', descending: true}], 'titre')).toEqual([{property: 'titre', descending: false}])
})

test('filters are written as expressions, the property quoted when it needs to be', () => {
  expect(propertyExpression('file.name')).toBe('file.name')
  expect(propertyExpression('année')).toBe('année')
  expect(propertyExpression('avec espace')).toBe('note["avec espace"]')
  expect(filterExpression('titre', 'contains', ' Été ')).toBe('titre.toString().lower().contains("été")')
  expect(filterExpression('titre', 'notContains', 'a')).toBe('!titre.toString().lower().contains("a")')
  expect(filterExpression('pages', 'greater', ' 12.5 ')).toBe('pages > 12.5')
  expect(filterExpression('pages', 'less', '-3')).toBe('pages < -3')
  expect(filterExpression('auteur', 'equals', 'Hugo')).toBe('auteur == "Hugo"')
  expect(filterExpression('auteur', 'differs', undefined)).toBe('auteur != ""')
  expect(filterExpression('x', 'empty')).toBe('x.isEmpty()')
  expect(filterExpression('x', 'filled')).toBe('!x.isEmpty()')
  expect(filterExpression('x', 'unknown', 1)).toBeNull()
})

test('the search keeps the rows holding every word, ignoring case and accents', () => {
  const row = (...texts: string[]): {cells: Cell[]} => ({cells: texts.map(text => ({kind: 'text', text}))})
  const result: Result & {groups: {key: string, rows: {cells: Cell[]}[]}[]} = {total: 3, groups: [
    {key: 'a', rows: [row('Les Misérables', 'Hugo'), row('Notre-Dame', 'Hugo')]},
    {key: 'b', rows: [{cells: [{kind: 'list', items: [{kind: 'link', name: 'Été'}, {kind: 'image', src: 'x.png'}]}]}]},
  ]}
  expect(searchResult(result, '  ')).toBe(result)
  expect(searchResult(result, 'miserables hugo')).toEqual({total: 1, groups: [{key: 'a', rows: [result.groups[0]!.rows[0]!]}]})
  expect(searchResult(result, 'ete x.png').total).toBe(1)
  expect(cellText(null)).toBe('')
  expect(cellText({kind: 'number'})).toBe('')
})

test('a new base gets a free path, and an embed names its base and view', () => {
  expect(freeBasePath(['Bases/Livres.base'], 'Bases', 'livres')).toBe('Bases/livres 2.base')
  expect(freeBasePath([], '', ' a/b:c.base')).toBe('a-b-c.base')
  expect(freeBasePath([], '', '  ')).toBe('Sans titre.base')
  expect(embeddedBase('wiki:!Livres.base#Par%20auteur')).toEqual({file: 'Livres.base', view: 'Par auteur'})
  expect(embeddedBase('wiki:!Livres.base#')).toEqual({file: 'Livres.base', view: null})
  expect(embeddedBase('wiki:!Livres.base')).toEqual({file: 'Livres.base', view: null})
  expect(embeddedBase('wiki:!Note.md')).toBeNull()
  expect(embeddedBase('wiki:Livres.base')).toBeNull()
  expect(embeddedBase(undefined)).toBeNull()
})
