// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later

// Languages of the interface. Its text is written in French; a catalog gives the text
// of another language by the French text, exactly, with {0}, {1}… standing for values
// inserted into it. Text missing from a catalog stays in French.

export const LANGUAGES = Object.freeze([['fr', 'Français'], ['en', 'English']])

/** The language shown for a setting (`system`, `fr`, `en`) and the system's languages. */
export function chooseLanguage(setting, systemLanguages = []) {
  if (setting === 'fr' || setting === 'en') return setting
  for (const tag of systemLanguages) {
    const language = String(tag ?? '').toLowerCase().split(/[-_]/)[0]
    if (language === 'fr' || language === 'en') return language
  }
  return 'en'
}

const escape = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * A translator for `catalog`: text → its translation, or `undefined` when it has none.
 * A template (`Base créée : {0}`) is found as written, and also matches a text with its
 * values when it has at least `minFixed` letters of its own, so that a short template
 * (`{0} sur {1}`) does not match any French sentence.
 */
export function createTranslator(catalog = {}, {minFixed = 0} = {}) {
  const exact = new Map()
  const patterns = []
  for (const [french, other] of Object.entries(catalog)) {
    exact.set(french, other)
    if (!/\{\d+\}/.test(french)) continue
    const fixed = french.replace(/\{\d+\}|\s/g, '').length
    if (fixed < minFixed) continue
    const names = [...french.matchAll(/\{(\d+)\}/g)].map(match => match[1])
    const source = french.split(/\{\d+\}/).map(escape).join('(.+?)')
    patterns.push({regex: new RegExp(`^${source}$`, 's'), names, other, fixed})
  }
  // The most specific patterns (the most fixed text) are tried first.
  patterns.sort((a, b) => b.fixed - a.fixed)
  return text => {
    const value = String(text)
    const trimmed = value.trim()
    if (!trimmed) return undefined
    const lead = value.slice(0, value.indexOf(trimmed[0]))
    const tail = value.slice(lead.length + trimmed.length)
    const found = exact.get(trimmed)
    if (found !== undefined) return lead + found + tail
    for (const {regex, names, other} of patterns) {
      const match = regex.exec(trimmed)
      if (!match) continue
      const values = Object.fromEntries(names.map((name, index) => [name, match[index + 1]]))
      return lead + other.replace(/\{(\d+)\}/g, (_, name) => values[name] ?? '') + tail
    }
    return undefined
  }
}

/**
 * The names of a text of the interface in French and in English, the text first: it may
 * be either, as the page shows it in the language chosen.
 */
export function labelNames(catalog = {}) {
  const english = createTranslator(catalog, {minFixed: 8})
  const french = createTranslator(Object.fromEntries(Object.entries(catalog).map(([fr, en]) => [en, fr])), {minFixed: 8})
  return text => [...new Set([text, english(text), french(text)].filter(name => name !== undefined))]
}

/** Put `values` into a text holding {0}, {1}… or {name}. */
export function format(text, values = {}) {
  return String(text).replace(/\{(\w+)\}/g, (whole, name) => (name in values ? String(values[name]) : whole))
}

/** Placeholders of a text, sorted, to check that a translation keeps them. */
export const placeholders = text => [...String(text).matchAll(/\{(\d+)\}/g)].map(match => match[1]).sort()
