// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// Daily notes: settings, dates written in a format, the notes of each day, the month grid.
import {expect, test} from 'bun:test'
import {DAILY_KEY, dailyPatch, dailyPath, dailySettings, dailyText, dateOfNote, dayKey, DEFAULT_DAILY, DEFAULT_DAILY_TEMPLATE, fillTemplate, formatDate, formatHeading, isoWeek, loadDaily, monthGrid, notesByDay, saveDaily} from '../../ardoisix-shell/ardoisix-daily-model.mts'

const store = (value?: string) => {
  const kept = new Map<string, string>(value === undefined ? [] : [[DAILY_KEY, value]])
  return {getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, text: string) => { kept.set(key, text) }, kept}
}
const DAY = new Date(2026, 11, 26, 9, 5)

test('settings come from the storage or the vault, defaults for anything invalid', () => {
  expect(loadDaily(undefined)).toEqual({...DEFAULT_DAILY})
  expect(loadDaily(store('not json'))).toEqual({...DEFAULT_DAILY})
  expect(loadDaily(store(JSON.stringify({format: ' ', folder: '\\Journal\\2026/', template: ' Modèles/Jour.md ', heading: 'x'.repeat(201)})))).toEqual({format: DEFAULT_DAILY.format, folder: 'Journal/2026', template: 'Modèles/Jour.md', heading: 'full'})
  expect(dailySettings({dailyFormat: 'YYYY-MM-DD', dailyFolder: '/Jours/', dailyTemplate: 7, dailyHeading: 'short'})).toEqual({format: 'YYYY-MM-DD', folder: 'Jours', template: '', heading: 'short'})
  expect(dailySettings(null)).toEqual({...DEFAULT_DAILY})
  expect(dailyPatch({format: 'YYYY', folder: '/J/', heading: 'full'})).toEqual({dailyFolder: 'J', dailyFormat: 'YYYY', dailyHeading: 'full', dailyTemplate: ''})
  const kept = store()
  saveDaily(kept, {...DEFAULT_DAILY, folder: '/J/'})
  expect(JSON.parse(kept.kept.get(DAILY_KEY)!).folder).toBe('J')
  saveDaily({setItem: () => { throw new Error('full') }}, DEFAULT_DAILY)
})

test('a date is written in a format, literals in brackets kept', () => {
  expect(isoWeek(new Date(2026, 0, 1))).toBe(1)
  expect(isoWeek(new Date(2027, 0, 1))).toBe(53)
  expect(formatDate(DAY, 'YYYY/MM/YYYY-MM-DD', 'fr')).toBe('2026/12/2026-12-26')
  expect(formatDate(DAY, 'YY M D [semaine] ww HH:mm', 'fr')).toBe('26 12 26 semaine 52 09:05')
  expect(formatDate(DAY, 'dddd D MMMM', 'fr')).toBe('samedi 26 décembre')
  expect(formatDate(DAY, 'ddd MMM', 'en')).toBe('Sat Dec')
})

test('a note is a daily note by its path in the folder, or by its name', () => {
  const settings = {...DEFAULT_DAILY}
  expect(dateOfNote('Daily notes/2026/12/2026-12-26.md', settings)).toBe('2026-12-26')
  expect(dateOfNote('daily NOTES/Ailleurs/2026-12-25.md', settings)).toBe('2026-12-25')
  expect(dateOfNote('Daily notes/2026/12/2026-02-30.md', settings)).toBeUndefined()
  expect(dateOfNote('Autre/2026-12-26.md', settings)).toBeUndefined()
  expect(dateOfNote('Daily notes/2026-12-26.txt', settings)).toBeUndefined()
  expect(dateOfNote('26.12.26.md', {...settings, folder: '', format: 'DD.MM.YY'})).toBe('2026-12-26')
  expect(dateOfNote('a/26.12.26.md', {...settings, folder: '', format: 'DD.MM.YY'})).toBe('2026-12-26')
  expect(dateOfNote('2026-12-26.md', {...settings, folder: '', format: 'MMMM'})).toBeUndefined()
})

test('the notes of each day, the note at the path of the format first', () => {
  const settings = {...DEFAULT_DAILY}
  const days = notesByDay(['Daily notes/x/2026-12-26.md', 'Daily notes/2026/12/2026-12-26.md', 'Daily notes/y/2026-12-26.md', 'Daily notes/2026-12-24.md', 'Note.md'], settings)
  expect([...days]).toEqual([['2026-12-26', 'Daily notes/2026/12/2026-12-26.md'], ['2026-12-24', 'Daily notes/2026-12-24.md']])
})

test('a new daily note gets its path, its heading and its filled template', () => {
  const settings = {...DEFAULT_DAILY}
  expect(dailyPath(DAY, settings, 'fr')).toBe('Daily notes/2026/12/2026-12-26.md')
  expect(dailyPath(DAY, {...settings, folder: ''}, 'fr')).toBe('2026/12/2026-12-26.md')
  expect(formatHeading(DAY, 'full', 'fr')).toBe('Samedi 26 décembre 2026')
  expect(formatHeading(DAY, 'D/M', 'fr')).toBe('26/12')
  expect(fillTemplate('{{title}} {{date}} {{date:YYYY}} {{time}} {{time:HH}} {{heading:short}}', DAY, 'T', settings, 'fr', DAY)).toBe('T 2026-12-26 2026 09:05 09 26/12/2026')
  const text = dailyText(DAY, settings, undefined, 'fr', DAY)
  expect(text).toStartWith('---\ndate: 2026-12-26\ntimestamp: "2026-12-26T09:05"\nyear: "[[2026]]"')
  expect(text).toEndWith('# Samedi 26 décembre 2026\n\n')
  expect(DEFAULT_DAILY_TEMPLATE).toContain('{{heading}}')
  expect(dailyText(DAY, settings, '{{title}}', 'fr', DAY)).toBe('2026-12-26')
})

test('the day key and the month grid from Monday', () => {
  expect(dayKey(DAY)).toBe('2026-12-26')
  const grid = monthGrid(2026, 11)
  expect(grid.lead).toBe(1)
  expect(grid.days.length).toBe(31)
  expect(dayKey(grid.days[30]!)).toBe('2026-12-31')
  expect(monthGrid(2026, 1).lead).toBe(6)
})
