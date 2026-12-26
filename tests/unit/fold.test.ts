// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// Folding case and accents, shared by the TypeScript models.
import {expect, test} from 'bun:test'
import {fold, foldMarks} from '../../ardoisix-shell/ardoisix-fold.mts'
import {normalize} from '../../ardoisix-shell/ardoisix-graph-model.mts'
// @ts-expect-error The settings core is still JavaScript, without types.
import {fold as settingsFold} from '../../ardoisix-shell/ardoisix-settings-core.mjs'

test('fold drops case and accents', () => {
  expect(fold('Thème Élève ÇA')).toBe('theme eleve ca')
  expect(fold('e\u0301te\u0301')).toBe('ete')
  expect(fold(42)).toBe('42')
  expect(fold('日本 ß')).toBe('日本 ß')
})

test('the JavaScript settings core folds the same way until it is converted', () => {
  for (const text of ['Thème', 'ÉLÈVE', 'e\u0301', 'Ångström', 'naïve café', 'ǅ', '']) expect(fold(text)).toBe(settingsFold(text))
})

test('foldMarks drops case and combining marks only, and reads null as nothing', () => {
  expect(foldMarks('Thème Élève')).toBe('theme eleve')
  expect(foldMarks(null)).toBe('')
  expect(foldMarks(undefined)).toBe('')
  expect(foldMarks('a\u0308^`')).toBe('a^`')
  expect(fold('a^`')).toBe('a')
})

test('the graph model searches with foldMarks', () => {
  for (const text of ['Thème', 'ÉLÈVE', 'a^`', null, '']) expect(normalize(text)).toBe(foldMarks(text))
})
