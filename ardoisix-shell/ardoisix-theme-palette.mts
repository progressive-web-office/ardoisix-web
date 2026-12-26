// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later

// Interface themes. Each theme gives the semantic colours of the PWO workspace for the
// light and the dark appearance; the system, light or dark choice stays independent.
// Tests check WCAG contrast for every pair that carries text.
//
// Not an entry of its own: ardoisix-themes.mts gives it to the JavaScript modules, and the
// TypeScript modules import it directly, each carrying its own copy. It stays pure, and
// themes are compared by their id, never as objects.

/** The appearances of a theme. */
export type Mode = 'light' | 'dark'
/** The semantic colours of one appearance, as `#rrggbb`. */
export interface Colours {library: string, bg: string, surface: string, text: string, muted: string, accent: string, accentContrast: string, border: string, sel: string, note: string, mark: string}
/** A theme: built-in, or made by the user (then with the colours it was made from). */
export interface Theme {id: string, label: string, description: string, light: Colours, dark: Colours, source?: {base: string, accent: string}}
/** The accent colours of one appearance. */
export interface AccentColours {accent: string, accentContrast: string, mark: string}

const theme = (id: string, label: string, description: string, light: Colours, dark: Colours): Theme => ({id, label, description, light, dark})
const colours = (library: string, bg: string, surface: string, text: string, muted: string, accent: string, accentContrast: string, border: string, sel: string, note: string, mark: string): Colours =>
  ({library, bg, surface, text, muted, accent, accentContrast, border, sel, note, mark})

export const THEMES: readonly Theme[] = [
  theme('slate', 'Ardoise', 'Gris bleuté, la couleur d’Ardoisix.',
    colours('#e9edf1', '#dce2e7', '#fbfcfd', '#202c36', '#495a67', '#36596f', '#ffffff', '#a6b1ba', '#d4dfe8', '#f6f8f9', '#92a8b9'),
    colours('#22272d', '#171b1f', '#2b3036', '#edf1f4', '#b8c5cf', '#b3ccdf', '#17232b', '#525c65', '#364651', '#202429', '#92a8b9')),
  theme('coast', 'Littoral', 'Vert d’eau et sarcelle.',
    colours('#edf2f1', '#e2e8e7', '#ffffff', '#1e2c2d', '#4e6060', '#155d55', '#ffffff', '#a6b5b3', '#d5eae5', '#f5f8f7', '#155d55'),
    colours('#172223', '#101719', '#202c2e', '#eff4f3', '#b5c5c4', '#8ee3cf', '#0d2823', '#566a69', '#304945', '#1b2628', '#8ee3cf')),
  theme('paper', 'Papier', 'Crème et sépia, pour lire longtemps.',
    colours('#f1ebdf', '#e8e0d0', '#fbf8f1', '#2b2620', '#5e5446', '#8a4b1c', '#ffffff', '#bfb29c', '#ecdfc6', '#faf8f4', '#c08a52'),
    colours('#24201b', '#1b1814', '#2d2822', '#f0e8da', '#c8bba6', '#e3b37f', '#2a1a0b', '#5a5044', '#43382b', '#28231e', '#c08a52')),
  theme('forest', 'Forêt', 'Verts de sous-bois.',
    colours('#e6eee6', '#d9e4da', '#fafcf9', '#1d2b20', '#4a5d4d', '#2f6b3a', '#ffffff', '#a3b5a5', '#d3e6d4', '#f6f9f6', '#6f9a73'),
    colours('#1a231c', '#121a14', '#233026', '#e8f1e9', '#b3c6b5', '#9fd6a7', '#10261a', '#4d5f50', '#2f4633', '#1b261e', '#6f9a73')),
  theme('heather', 'Bruyère', 'Mauves et lilas.',
    colours('#eeeaf2', '#e3dde9', '#fcfbfd', '#2a2333', '#5a4f66', '#6b3f8c', '#ffffff', '#b5aac0', '#e5dbef', '#f8f7fa', '#a98bc4'),
    colours('#241f2a', '#1a161f', '#2e2835', '#f1ecf5', '#c6bad1', '#d2b3ec', '#24142f', '#5a5065', '#42384c', '#27222d', '#a98bc4')),
  theme('midnight', 'Minuit', 'Bleu nuit, pensé d’abord pour le mode sombre.',
    colours('#e8ecf5', '#dbe1ee', '#fafbfe', '#1b2238', '#4a5470', '#2f4ea8', '#ffffff', '#a5aec6', '#d6def3', '#f7f8fc', '#7d93d6'),
    colours('#121829', '#0b1020', '#1a2236', '#e7ecf8', '#aab5d1', '#9db4ff', '#0d1530', '#3d4a6b', '#26345a', '#192135', '#7d93d6')),
  theme('ink', 'Encre', 'Contraste élevé : noir et blanc, bordures marquées.',
    colours('#ffffff', '#ffffff', '#ffffff', '#000000', '#2b2b2b', '#0040c1', '#ffffff', '#595959', '#cfe0ff', '#ffffff', '#000000'),
    colours('#000000', '#000000', '#0a0a0a', '#ffffff', '#e0e0e0', '#8fb7ff', '#000000', '#a6a6a6', '#1f3566', '#000000', '#ffffff')),
]

export function themeById(id: unknown): Theme {
  return THEMES.find(item => item.id === id) ?? THEMES[0]!
}

// --- Colour arithmetic (sRGB, WCAG 2 relative luminance) ------------------------------

const VALID = /^#[0-9a-f]{6}$/

function rgb(hex: string): number[] {
  return [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16))
}

function hex(channels: readonly number[]): string {
  return '#' + channels.map(value => Math.round(Math.min(255, Math.max(0, value))).toString(16).padStart(2, '0')).join('')
}

function luminance(colour: string): number {
  const [r = 0, g = 0, b = 0] = rgb(colour).map(value => {
    const channel = value / 255
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** WCAG contrast ratio between two `#rrggbb` colours, from 1 to 21. */
export function contrast(a: string, b: string): number {
  const [light = 0, dark = 0] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (light + 0.05) / (dark + 0.05)
}

/** Mix `colour` towards black or white until it reaches `min` contrast on every ground. */
export function readable(colour: string, grounds: readonly string[], min: number): string {
  const darken = grounds.every(ground => luminance(ground) > 0.4)
  const target = darken ? [0, 0, 0] : [255, 255, 255]
  const start = rgb(colour)
  for (let step = 0; step <= 40; step++) {
    const mixed = hex(start.map((value, index) => value + (target[index]! - value) * step / 40))
    if (grounds.every(ground => contrast(mixed, ground) >= min)) return mixed
  }
  return darken ? '#000000' : '#ffffff'
}

/** Accent colours derived from a chosen colour for both appearances of a theme. */
export function accentTokens(colour: string, base: Readonly<Record<Mode, Pick<Colours, 'surface' | 'library'>>>): Record<Mode, AccentColours> {
  const tokens = {} as Record<Mode, AccentColours>
  for (const mode of ['light', 'dark'] as const) {
    const grounds = [base[mode].surface, base[mode].library]
    const accent = readable(colour, grounds, 4.5)
    const accentContrast = contrast('#ffffff', accent) >= contrast('#000000', accent) ? '#ffffff' : '#000000'
    tokens[mode] = {accent, accentContrast, mark: accent}
  }
  return tokens
}

/**
 * Paper colour of the page of the visual editor whose dark rendering, through the
 * `invert(1) hue-rotate(180deg)` filter of the page, is `ground`: that filter is its own
 * inverse, up to rounding.
 */
export function paperFor(ground: string): string {
  const [r = 0, g = 0, b = 0] = rgb(ground)
  return hex([255 - (-0.574 * r + 1.43 * g + 0.144 * b), 255 - (0.426 * r + 0.43 * g + 0.144 * b), 255 - (0.426 * r + 1.43 * g - 0.856 * b)])
}

// --- Style sheet ---------------------------------------------------------------------

const VARIABLES: Readonly<Partial<Record<keyof Colours, string>>> = {
  library: '--library', bg: '--bg', surface: '--surface', text: '--text', muted: '--muted', accent: '--accent',
  accentContrast: '--accent-contrast', border: '--border', sel: '--sel', mark: '--slate-mark',
}

/**
 * CSS for a theme, scoped to `body[data-ardoisix-theme]` so that it overrides the PWO
 * palettes; `accent` (a validated `#rrggbb`) replaces the theme accent.
 */
export function themeCss(base: Theme, accent?: unknown): string {
  const light: Colours = {...base.light}, dark: Colours = {...base.dark}
  if (typeof accent === 'string' && VALID.test(accent)) {
    const tokens = accentTokens(accent, base)
    Object.assign(light, tokens.light)
    Object.assign(dark, tokens.dark)
  }
  const scope = `html body[data-ardoisix-theme="${base.id}"]`
  const lines = Object.entries(VARIABLES).map(([key, name]) => `  ${name}: light-dark(${light[key as keyof Colours]}, ${dark[key as keyof Colours]});`)
  // The page of the visual editor is paper, inverted by a filter in the dark mode.
  lines.push(`  --paper-white: light-dark(${light.note}, ${paperFor(dark.note)});`)
  return `${scope} {\n${lines.join('\n')}\n}\n` +
    `${scope} .note-pane, ${scope} .ardoisix-settings { --note-ground: light-dark(${light.note}, ${dark.note}); }\n` +
    `${scope} .note-tab-group:has([aria-selected=true]) { box-shadow: inset 0 3px var(--slate-mark); }\n`
}
