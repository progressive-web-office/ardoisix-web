// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// Interface themes: the built-in palettes, colour arithmetic and the style sheet.
import {expect, test} from 'bun:test'
import {accentTokens, contrast, paperFor, readable, themeById, themeCss, THEMES} from '../../ardoisix-shell/ardoisix-themes.mts'
import * as palette from '../../ardoisix-shell/ardoisix-theme-palette.mts'

test('the entry gives the palette of the helper', () => {
  expect(THEMES).toEqual(palette.THEMES)
  expect(themeCss(THEMES[1]!, '#aa0000')).toBe(palette.themeCss(palette.THEMES[1]!, '#aa0000'))
})

test('every built-in theme keeps WCAG contrast for the pairs carrying text', () => {
  expect(THEMES.map(theme => theme.id)).toEqual(['slate', 'coast', 'paper', 'forest', 'heather', 'midnight', 'ink'])
  for (const theme of THEMES) for (const c of [theme.light, theme.dark]) {
    for (const ground of [c.surface, c.library, c.bg, c.note]) {
      expect(contrast(c.text, ground)).toBeGreaterThanOrEqual(7)
      expect(contrast(c.muted, ground)).toBeGreaterThanOrEqual(4.5)
    }
    expect(contrast(c.accentContrast, c.accent)).toBeGreaterThanOrEqual(4.5)
  }
})

test('themeById falls back to the first theme', () => {
  expect(themeById('ink').label).toBe('Encre')
  expect(themeById('absent')).toBe(THEMES[0]!)
})

test('contrast runs from 1 to 21 whatever the order', () => {
  expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5)
  expect(contrast('#ffffff', '#000000')).toBeCloseTo(21, 5)
  expect(contrast('#777777', '#777777')).toBe(1)
})

test('readable mixes towards black on light grounds and white on dark ones', () => {
  const dark = readable('#888888', ['#ffffff', '#f0f0f0'], 7)
  expect(contrast(dark, '#ffffff')).toBeGreaterThanOrEqual(7)
  expect(dark < '#888888').toBe(true)
  const light = readable('#444444', ['#000000'], 7)
  expect(contrast(light, '#000000')).toBeGreaterThanOrEqual(7)
  expect(readable('#808080', ['#ffffff', '#000000'], 21)).toBe('#ffffff')
})

test('accentTokens gives a readable accent and its text colour for both modes', () => {
  const tokens = accentTokens('#ffcc00', THEMES[0]!)
  for (const mode of ['light', 'dark'] as const) {
    const base = THEMES[0]![mode]
    expect(contrast(tokens[mode].accent, base.surface)).toBeGreaterThanOrEqual(4.5)
    expect(tokens[mode].mark).toBe(tokens[mode].accent)
    expect(['#ffffff', '#000000']).toContain(tokens[mode].accentContrast)
  }
})

test('paperFor undoes the dark filter of the page', () => {
  expect(paperFor('#000000')).toBe('#ffffff')
  expect(paperFor('#ffffff')).toBe('#000000')
})

test('themeCss scopes the variables of a theme and takes a valid accent only', () => {
  const css = themeCss(THEMES[0]!)
  expect(css.startsWith('html body[data-ardoisix-theme="slate"] {\n  --library: light-dark(#e9edf1, #22272d);')).toBe(true)
  expect(css).toContain('--paper-white: light-dark(#f6f8f9, ')
  expect(css).toContain('.note-tab-group:has([aria-selected=true])')
  expect(themeCss(THEMES[0]!, 'red')).toBe(css)
  expect(themeCss(THEMES[0]!, '#ff0000')).not.toBe(css)
})
