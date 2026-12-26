// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// Languages of the interface: a catalog by French text, with {0}, {1}… for values.
import {expect, test} from 'bun:test'
import {chooseLanguage, createTranslator, format, labelNames, LANGUAGES, placeholders} from '../../ardoisix-shell/ardoisix-i18n-model.mts'

test('the setting, then the system languages, then English choose the language', () => {
  expect(LANGUAGES.map(([code]) => code)).toEqual(['fr', 'en'])
  expect(chooseLanguage('fr', ['en-US'])).toBe('fr')
  expect(chooseLanguage('system', ['de-DE', 'fr_CA'])).toBe('fr')
  expect(chooseLanguage('system', [null, 'de'])).toBe('en')
  expect(chooseLanguage(undefined)).toBe('en')
})

test('a translator finds the text as written, then the templates with their values', () => {
  const t = createTranslator({'Base créée : {0}': 'Base created: {0}', '{0} sur {1}': '{0} of {1}', 'Ouvrir': 'Open'}, {minFixed: 8})
  expect(t('  Ouvrir ')).toBe('  Open ')
  expect(t('Base créée : Livres.base')).toBe('Base created: Livres.base')
  expect(t('Base créée : {0}')).toBe('Base created: {0}')
  expect(t('3 sur 4')).toBeUndefined()
  expect(t('   ')).toBeUndefined()
  expect(t('Inconnu')).toBeUndefined()
  expect(createTranslator()('Ouvrir')).toBeUndefined()
})

test('a label is known by its French and English names', () => {
  expect(labelNames({'Ouvrir la note': 'Open the note'})('Open the note')).toEqual(['Open the note', 'Ouvrir la note'])
  expect(labelNames({'Ouvrir la note': 'Open the note'})('Ouvrir la note')).toEqual(['Ouvrir la note', 'Open the note'])
  expect(labelNames()('Seul')).toEqual(['Seul'])
})

test('values go into their placeholders, and a translation keeps the same ones', () => {
  expect(format('{0} sur {total}, {absent}', {0: 3, total: 4})).toBe('3 sur 4, {absent}')
  expect(format('{0} sur {1}, {2}', ['3', 4])).toBe('3 sur 4, {2}')
  expect(placeholders('{1} puis {0}')).toEqual(['0', '1'])
})
