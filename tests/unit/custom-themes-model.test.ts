// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// Themes made by the user: generation, checks, theme files, the list kept and the accent.
import {expect, test} from 'bun:test'
import {chosenTheme, customId, exportTheme, generateTheme, importTheme, MAX_CUSTOM_THEMES, THEME_FORMAT, THEME_VERSION, themeProblems, withAccent, withTheme} from '../../ardoisix-shell/ardoisix-custom-themes-model.mts'
import {THEMES} from '../../ardoisix-shell/ardoisix-themes.mts'
import type {Colours} from '../../ardoisix-shell/ardoisix-themes.mts'

const KEYS = ['library', 'bg', 'surface', 'note', 'text', 'muted', 'accent', 'accentContrast', 'border', 'sel', 'mark']

test('customId makes lowercase ASCII words of a name', () => {
  expect(customId('Été à Paris !')).toBe('custom-ete-a-paris')
  expect(customId('???')).toBe('custom-theme')
  expect(customId('a'.repeat(39) + ' b')).toBe('custom-' + 'a'.repeat(39))
})

test('generateTheme gives every colour of both modes, readable, from a base and an accent', () => {
  for (const base of ['#ffcc00', '#36596f', '#000000', 'bad']) {
    const theme = generateTheme({name: ' Mon\u0007 thème ', base, accent: '#00AA00', description: 'd'})
    expect(theme.id).toBe('custom-mon-theme')
    expect(theme.label).toBe('Mon thème')
    expect(Object.keys(theme.light)).toEqual(KEYS)
    expect(Object.keys(theme.dark)).toEqual(KEYS)
    expect(themeProblems(theme)).toEqual([])
    expect(theme.source).toEqual({base: base === 'bad' ? '#36596f' : base, accent: '#00aa00'})
  }
  expect(generateTheme({name: 'x', base: '#123456'}).source.accent).toBe('#123456')
})

test('themeProblems names, in French, the contrasts a theme misses', () => {
  const grey = Object.fromEntries(KEYS.map(key => [key, '#808080'])) as unknown as Colours
  const problems = themeProblems({light: grey, dark: grey})
  expect(problems[0]).toBe('Mode clair : texte sur les fenêtres (1,0:1 au lieu de 7:1)')
  expect(problems.some(text => text.startsWith('Mode sombre : accent sur les panneaux'))).toBe(true)
})

test('a generated theme goes through its file and back', () => {
  const theme = generateTheme({name: 'Sable', base: '#c2a060', description: 'Doré'})
  const file = exportTheme(theme)
  const data = JSON.parse(file)
  expect([data.format, data.version, data.name, data.description, data.base]).toEqual([THEME_FORMAT, THEME_VERSION, 'Sable', 'Doré', '#c2a060'])
  expect(file.endsWith('\n')).toBe(true)
  expect(importTheme(file)).toEqual({theme})
  expect(JSON.parse(exportTheme(THEMES[0]!))).toEqual({format: THEME_FORMAT, version: THEME_VERSION, name: 'Ardoise', description: THEMES[0]!.description, light: THEMES[0]!.light, dark: THEMES[0]!.dark})
})

test('importTheme generates a theme from a base colour alone', () => {
  const result = importTheme(JSON.stringify({format: THEME_FORMAT, version: 1, name: 'B', base: '#336699'}))
  expect('theme' in result && result.theme.id).toBe('custom-b')
})

test('importTheme refuses files that are not readable themes', () => {
  const file = (data: object) => JSON.stringify({format: THEME_FORMAT, version: 1, name: 'T', ...data})
  expect(importTheme('x'.repeat(64 * 1024 + 1))).toEqual({error: 'Ce fichier est trop grand pour un thème.'})
  expect(importTheme('{')).toEqual({error: 'Ce fichier n’est pas un thème Ardoisix.'})
  expect(importTheme('null')).toEqual({error: 'Ce fichier n’est pas un thème Ardoisix.'})
  expect(importTheme(file({version: 2}))).toEqual({error: 'Ce thème vient d’une version plus récente d’Ardoisix.'})
  expect(importTheme(file({name: ' '}))).toEqual({error: 'Le thème n’a pas de nom.'})
  expect(importTheme(file({}))).toEqual({error: 'Le thème ne donne ni couleur de base ni couleurs.'})
  expect(importTheme(file({base: '#123456', accent: 'red'}))).toEqual({error: 'Couleur invalide : accent.'})
  expect(importTheme(file({light: THEMES[0]!.light}))).toEqual({error: 'Couleurs manquantes : dark.'})
  const grey = Object.fromEntries(KEYS.map(key => [key, '#808080'])) as unknown as Colours
  expect(importTheme(file({light: {...grey, note: 'gris'}, dark: grey}))).toEqual({error: 'Couleur invalide : light.note.'})
  expect(importTheme(file({light: grey, dark: []}))).toEqual({error: 'Couleurs manquantes : dark.'})
  const result = importTheme(file({light: grey, dark: grey}))
  expect('error' in result && result.error.startsWith('Ce thème serait peu lisible : Mode clair : texte sur les fenêtres')).toBe(true)
})

test('withTheme replaces a theme of the same name, renames a built-in name, and keeps a limit', () => {
  const a = generateTheme({name: 'A', base: '#336699'})
  const a2 = generateTheme({name: 'A', base: '#996633'})
  expect(withTheme([], a)).toEqual([a])
  expect(withTheme([a], a2)).toEqual([a2])
  const ink = withTheme([], generateTheme({name: 'encre', base: '#336699'}))!
  expect([ink[0]!.label, ink[0]!.id]).toEqual(['encre (personnel)', 'custom-encre-personnel'])
  const full = Array.from({length: MAX_CUSTOM_THEMES}, (_, index) => ({...a, id: `custom-${index}`}))
  expect(withTheme(full, generateTheme({name: 'Z', base: '#336699'}))).toBeNull()
})

test('chosenTheme takes the custom theme chosen, else the built-in style', () => {
  const a = generateTheme({name: 'A', base: '#336699'})
  expect(chosenTheme({customStyle: 'custom-a', customThemes: [a], style: 'ink'})).toBe(a)
  expect(chosenTheme({customStyle: 'custom-b', customThemes: [a], style: 'ink'}).id).toBe('ink')
  expect(chosenTheme(null).id).toBe('slate')
  expect(chosenTheme({customStyle: '', customThemes: [a], style: 'paper'}).id).toBe('paper')
})

test('withAccent applies a valid accent and keeps its source', () => {
  const a = generateTheme({name: 'A', base: '#336699'})
  expect(withAccent(a, 'nope')).toBe(a)
  const red = withAccent(a, '#CC0000')
  expect(red.source).toEqual({base: '#336699', accent: '#cc0000'})
  expect(red.light.accent).not.toBe(a.light.accent)
  expect(withAccent(THEMES[0]!, '#cc0000').source).toBeUndefined()
})
