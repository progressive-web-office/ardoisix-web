// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later

// Themes made by the user: generated from a name, a base colour tinting the grounds and
// an accent colour, or read from a theme file giving every colour. A theme file is JSON:
//
//   {"format": "ardoisix-theme", "version": 1, "name": "…", "description": "…",
//    "base": "#rrggbb", "accent": "#rrggbb",          (enough to generate the theme)
//    "light": {library, bg, surface, note, text, muted, accent, accentContrast,
//              border, sel, mark},                     (or every colour of each mode)
//    "dark": {…}}
//
// Every theme keeps the contrasts of the built-in ones, or is refused.

import {THEMES, accentTokens, contrast, readable, themeById} from './ardoisix-theme-palette.mjs'
import type {Colours, Mode, Theme} from './ardoisix-theme-palette.mjs'

/** A generated theme, which keeps the colours it was made from. */
export type GeneratedTheme = Theme & {source: {base: string, accent: string}}
/** The colours of one appearance before its accent is chosen. */
type Grounds = Omit<Colours, 'accent' | 'accentContrast' | 'mark'>
/** The device settings choosing a theme. */
export interface ThemeDevice {style?: unknown, customStyle?: unknown, customThemes?: readonly Theme[]}

export const THEME_FORMAT = 'ardoisix-theme'
export const THEME_VERSION = 1
export const MAX_CUSTOM_THEMES = 32
const MAX_FILE = 64 * 1024
const MAX_NAME = 64
const MAX_DESCRIPTION = 200
const COLOUR = /^#[0-9a-f]{6}$/
const KEYS: readonly (keyof Colours)[] = ['library', 'bg', 'surface', 'note', 'text', 'muted', 'accent', 'accentContrast', 'border', 'sel', 'mark']
const NOT_A_THEME = 'Ce fichier n’est pas un thème Ardoisix.'

// --- Colours ------------------------------------------------------------------------

function rgb(hex: string): number[] {
  return [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16) / 255)
}

function hslOf(hex: string): [number, number, number] {
  const [r = 0, g = 0, b = 0] = rgb(hex)
  const max = Math.max(r, g, b), min = Math.min(r, g, b), light = (max + min) / 2
  if (max === min) return [0, 0, light]
  const delta = max - min
  const saturation = delta / (1 - Math.abs(2 * light - 1))
  const hue = max === r ? ((g - b) / delta + 6) % 6 : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4
  return [hue * 60, saturation, light]
}

function hsl(hue: number, saturation: number, light: number): string {
  const chroma = (1 - Math.abs(2 * light - 1)) * saturation
  const x = chroma * (1 - Math.abs((hue / 60) % 2 - 1))
  const m = light - chroma / 2
  const [r, g, b] = hue < 60 ? [chroma, x, 0] : hue < 120 ? [x, chroma, 0] : hue < 180 ? [0, chroma, x]
    : hue < 240 ? [0, x, chroma] : hue < 300 ? [x, 0, chroma] : [chroma, 0, x]
  return '#' + [r, g, b].map(value => Math.round((value + m) * 255).toString(16).padStart(2, '0')).join('')
}

function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = rgb(hex).map(value => value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

const clean = (colour: unknown): string | null => typeof colour === 'string' && COLOUR.test(colour.toLowerCase()) ? colour.toLowerCase() : null

// --- Names --------------------------------------------------------------------------

/** Identifier of a custom theme, from its name: `custom-` and lowercase ASCII words. */
export function customId(name: unknown): string {
  const slug = String(name).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '')
  return `custom-${slug || 'theme'}`
}

const nameOf = (name: unknown): string => String(name ?? '').replace(/\p{Cc}/gu, '').trim().slice(0, MAX_NAME)

// --- Generation ---------------------------------------------------------------------

/**
 * A theme from a name, a base colour giving the hue of its grounds and an accent colour
 * (the base colour when absent), readable in both modes.
 */
export function generateTheme({name, base, accent = null, description = ''}: {name: unknown, base: unknown, accent?: unknown, description?: unknown}): GeneratedTheme {
  const from = clean(base) ?? '#36596f'
  const pick = clean(accent) ?? from
  const [hue, saturation] = hslOf(from)
  const tint = Math.min(saturation, 0.4)
  // Each ground has the relative luminance of the same ground of Ardoise, whatever the
  // hue: a yellow is no brighter than a blue.
  const shade = (part: number, target: number): string => {
    let low = 0, high = 1
    for (let step = 0; step < 24; step++) {
      const middle = (low + high) / 2
      if (luminance(hsl(hue, Math.min(1, tint * part), middle)) < target) low = middle
      else high = middle
    }
    return hsl(hue, Math.min(1, tint * part), (low + high) / 2)
  }
  const light: Grounds = {
    library: shade(0.6, 0.842), bg: shade(0.6, 0.754), surface: shade(0.5, 0.972), note: shade(0.5, 0.936),
    text: shade(0.5, 0.02), muted: shade(0.4, 0.12), border: shade(0.4, 0.431), sel: shade(1.4, 0.726),
  }
  const dark: Grounds = {
    library: shade(0.5, 0.0198), bg: shade(0.5, 0.0106), surface: shade(0.45, 0.0289), note: shade(0.45, 0.0173),
    text: shade(0.3, 0.86), muted: shade(0.3, 0.5), border: shade(0.4, 0.104), sel: shade(1.2, 0.0576),
  }
  for (const colours of [light, dark]) {
    const grounds = [colours.library, colours.bg, colours.surface, colours.note]
    colours.text = readable(colours.text, [...grounds, colours.sel], 7)
    colours.muted = readable(colours.muted, [...grounds, colours.sel], 4.5)
  }
  const tokens = accentTokens(pick, {light, dark})
  const order = (colours: Colours): Colours => Object.fromEntries(KEYS.map(key => [key, colours[key]])) as unknown as Colours
  return {
    id: customId(nameOf(name)), label: nameOf(name), description: String(description ?? '').slice(0, MAX_DESCRIPTION),
    light: order({...light, ...tokens.light}), dark: order({...dark, ...tokens.dark}), source: {base: from, accent: pick},
  }
}

// --- Checks -------------------------------------------------------------------------

const GROUNDS: Readonly<Partial<Record<keyof Colours, string>>> = {surface: 'les fenêtres', library: 'les panneaux', bg: 'le fond', note: 'la note'}

/** The contrasts a theme misses, in French; empty when it is as readable as the built-in themes. */
export function themeProblems(theme: Readonly<Record<Mode, Colours>>): string[] {
  const problems: string[] = []
  const ratio = (value: number): string => value.toFixed(1).replace('.', ',')
  for (const [mode, name] of [['light', 'Mode clair'], ['dark', 'Mode sombre']] as const) {
    const c = theme[mode]
    const check = (what: string, colour: string, ground: string, where: string, min: number): void => {
      const value = contrast(colour, ground)
      if (value < min) problems.push(`${name} : ${what} sur ${where} (${ratio(value)}:1 au lieu de ${min}:1)`)
    }
    for (const [ground, where] of Object.entries(GROUNDS)) {
      check('texte', c.text, c[ground as keyof Colours], where, 7)
      check('texte secondaire', c.muted, c[ground as keyof Colours], where, 4.5)
    }
    check('texte', c.text, c.sel, 'la sélection', 4.5)
    check('accent', c.accent, c.surface, 'les fenêtres', 4.5)
    check('accent', c.accent, c.library, 'les panneaux', 4.5)
    check('texte', c.accentContrast, c.accent, 'l’accent', 4.5)
  }
  return problems
}

// --- Files --------------------------------------------------------------------------

/** The theme file of a theme, built-in or custom; its identifier stays on the device. */
export function exportTheme(theme: Theme): string {
  const data: Record<string, unknown> = {format: THEME_FORMAT, version: THEME_VERSION, name: theme.label}
  if (theme.description) data.description = theme.description
  if (theme.source) Object.assign(data, theme.source)
  data.light = theme.light
  data.dark = theme.dark
  return JSON.stringify(data, null, 2) + '\n'
}

function palette(value: unknown, mode: Mode): {error?: string, colours?: Colours} {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {error: `Couleurs manquantes : ${mode}.`}
  const colours = {} as Colours
  for (const key of KEYS) {
    const colour = clean((value as Record<string, unknown>)[key])
    if (!colour) return {error: `Couleur invalide : ${mode}.${key}.`}
    colours[key] = colour
  }
  return {colours}
}

/** The theme of a theme file, or the reason it is refused. */
export function importTheme(text: unknown): {error: string} | {theme: Theme} {
  if (typeof text !== 'string' || text.length > MAX_FILE) return {error: 'Ce fichier est trop grand pour un thème.'}
  let data: Record<string, unknown> | null
  try { data = JSON.parse(text) } catch { return {error: NOT_A_THEME} }
  if (!data || typeof data !== 'object' || data.format !== THEME_FORMAT) return {error: NOT_A_THEME}
  if (data.version !== THEME_VERSION) return {error: 'Ce thème vient d’une version plus récente d’Ardoisix.'}
  const name = nameOf(data.name)
  if (!name) return {error: 'Le thème n’a pas de nom.'}
  const description = typeof data.description === 'string' ? data.description.trim().slice(0, MAX_DESCRIPTION) : ''
  let theme: Theme
  if (data.light !== undefined || data.dark !== undefined) {
    const light = palette(data.light, 'light'), dark = palette(data.dark, 'dark')
    if (light.error || dark.error) return {error: (light.error ?? dark.error)!}
    theme = {id: customId(name), label: name, description, light: light.colours!, dark: dark.colours!}
    const base = clean(data.base), accent = clean(data.accent)
    if (base && accent) theme.source = {base, accent}
  } else {
    if (data.base === undefined) return {error: 'Le thème ne donne ni couleur de base ni couleurs.'}
    for (const key of ['base', 'accent']) {
      if (data[key] !== undefined && !clean(data[key])) return {error: `Couleur invalide : ${key}.`}
    }
    theme = generateTheme({name, base: data.base, accent: data.accent, description})
  }
  const problems = themeProblems(theme)
  if (problems.length) return {error: `Ce thème serait peu lisible : ${problems.slice(0, 3).join(' ; ')}.`}
  return {theme}
}

/**
 * The custom themes with `theme` added, replacing the one of the same name; `null` when
 * there are already as many as allowed.
 */
export function withTheme(themes: readonly Theme[], theme: Theme): Theme[] | null {
  let added = theme
  if (THEMES.some(builtIn => builtIn.label.toLowerCase() === theme.label.toLowerCase())) {
    const label = `${theme.label} (personnel)`
    added = {...theme, label, id: customId(label)}
  }
  const index = themes.findIndex(item => item.id === added.id)
  if (index >= 0) return themes.map((item, position) => position === index ? added : item)
  if (themes.length >= MAX_CUSTOM_THEMES) return null
  return [...themes, added]
}

/** The theme shown for device settings: the chosen custom theme, else the built-in one. */
export function chosenTheme(device: ThemeDevice | null | undefined): Theme {
  const custom = device?.customStyle ? device.customThemes?.find?.(theme => theme.id === device.customStyle) : undefined
  return custom ?? themeById(device?.style)
}

/** `theme` with the accent colour chosen in the settings, as shown. */
export function withAccent(theme: Theme, accent: unknown): Theme {
  const colour = clean(accent)
  if (!colour) return theme
  const tokens = accentTokens(colour, theme)
  const result: Theme = {...theme, light: {...theme.light, ...tokens.light}, dark: {...theme.dark, ...tokens.dark}}
  if (theme.source) result.source = {...theme.source, accent: colour}
  return result
}
