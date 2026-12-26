// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later

// Languages of the interface. Its text is written in French; a catalog gives the text
// of another language by the French text, exactly, with {0}, {1}… standing for values
// inserted into it. Text missing from a catalog stays in French.

/** A language of the interface, by its code. */
export type Language = 'fr' | 'en'
/** A catalog: the French text of the interface, then its text in another language. */
export type Catalog = Readonly<Record<string, string>>

export const LANGUAGES: ReadonlyArray<readonly [Language, string]> = Object.freeze([['fr', 'Français'], ['en', 'English']] as const)

/** The language shown for a setting (`system`, `fr`, `en`) and the system's languages. */
export function chooseLanguage(setting: unknown, systemLanguages: readonly unknown[] = []): Language {
  if (setting === 'fr' || setting === 'en') return setting
  for (const tag of systemLanguages) {
    const language = String(tag ?? '').toLowerCase().split(/[-_]/)[0] ?? ''
    if (language === 'fr' || language === 'en') return language
  }
  return 'en'
}

const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * A translator for `catalog`: text → its translation, or `undefined` when it has none.
 * A template (`Base créée : {0}`) is found as written, and also matches a text with its
 * values when it has at least `minFixed` letters of its own, so that a short template
 * (`{0} sur {1}`) does not match any French sentence.
 */
export function createTranslator(catalog: Catalog = {}, {minFixed = 0}: {minFixed?: number} = {}): (text: unknown) => string | undefined {
  const exact = new Map<string, string>()
  const patterns: {regex: RegExp, names: string[], other: string, fixed: number}[] = []
  for (const [french, other] of Object.entries(catalog)) {
    exact.set(french, other)
    if (!/\{\d+\}/.test(french)) continue
    const fixed = french.replace(/\{\d+\}|\s/g, '').length
    if (fixed < minFixed) continue
    const names = [...french.matchAll(/\{(\d+)\}/g)].map(match => match[1] ?? '')
    const source = french.split(/\{\d+\}/).map(escape).join('(.+?)')
    patterns.push({regex: new RegExp(`^${source}$`, 's'), names, other, fixed})
  }
  // The most specific patterns (the most fixed text) are tried first.
  patterns.sort((a, b) => b.fixed - a.fixed)
  return text => {
    const value = String(text)
    const trimmed = value.trim()
    if (!trimmed) return undefined
    const lead = value.slice(0, value.indexOf(trimmed[0] ?? ''))
    const tail = value.slice(lead.length + trimmed.length)
    const found = exact.get(trimmed)
    if (found !== undefined) return lead + found + tail
    for (const {regex, names, other} of patterns) {
      const match = regex.exec(trimmed)
      if (!match) continue
      const values: Record<string, string | undefined> = Object.fromEntries(names.map((name, index) => [name, match[index + 1]]))
      return lead + other.replace(/\{(\d+)\}/g, (_, name: string) => values[name] ?? '') + tail
    }
    return undefined
  }
}

/**
 * The names of a text of the interface in French and in English, the text first: it may
 * be either, as the page shows it in the language chosen.
 */
export function labelNames(catalog: Catalog = {}): (text: string) => string[] {
  const english = createTranslator(catalog, {minFixed: 8})
  const french = createTranslator(Object.fromEntries(Object.entries(catalog).map(([fr, en]) => [en, fr])), {minFixed: 8})
  return text => [...new Set([text, english(text), french(text)].filter((name): name is string => name !== undefined))]
}

/** Put `values` (by name, or by position in a list) into a text holding {0}, {1}… or {name}. */
export function format(text: unknown, values: Readonly<Record<string, unknown>> | readonly unknown[] = {}): string {
  return String(text).replace(/\{(\w+)\}/g, (whole, name: string) => (name in values ? String((values as Readonly<Record<string, unknown>>)[name]) : whole))
}

/** Placeholders of a text, sorted, to check that a translation keeps them. */
export const placeholders = (text: unknown): string[] => [...String(text).matchAll(/\{(\d+)\}/g)].map(match => match[1] ?? '').sort()
