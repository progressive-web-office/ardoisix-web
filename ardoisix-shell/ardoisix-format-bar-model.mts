// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * Tools of the format bar of the visual editor: the catalogue, the tools shown by
 * default, the list kept in the settings, and the name a wikilink gives a note.
 * Pure functions, tested in tests/unit/format-bar-model.test.ts.
 */

/**
 * `source` tells where a tool comes from: `pwo` tools are those of the editor of
 * Progressive Web Office, found by their label (`key` in its messages); `own` tools are
 * Ardoisix's. An optional `glyph` is what the formatting panel shows in place of the
 * editor's own symbol, when that symbol could be mistaken for a key of the keyboard.
 */
export interface FormatTool {
  readonly id: string
  readonly label: string
  readonly source: 'pwo' | 'own'
  readonly key?: string
  readonly text?: string
  readonly glyph?: string
  readonly late?: boolean
}

export const FORMAT_TOOLS: readonly FormatTool[] = Object.freeze([
  {id: 'undo', label: 'Annuler', source: 'pwo', key: 'common.undo'},
  {id: 'redo', label: 'Rétablir', source: 'pwo', key: 'common.redo'},
  {id: 'style', label: 'Style du paragraphe (titres, citation, code…)', source: 'pwo', key: 'style'},
  {id: 'bold', label: 'Gras', source: 'pwo', key: 'common.bold'},
  {id: 'italic', label: 'Italique', source: 'pwo', key: 'common.italic'},
  {id: 'underline', label: 'Souligné', source: 'pwo', key: 'common.underline'},
  {id: 'strike', label: 'Barré', source: 'pwo', key: 'common.strike'},
  {id: 'code', label: 'Code dans le texte', source: 'pwo', key: 'doc.inlineCode'},
  {id: 'clear', label: 'Effacer la mise en forme', source: 'pwo', key: 'fmt.clear', glyph: 'T\u0338'},
  {id: 'bullets', label: 'Liste à puces', source: 'pwo', key: 'common.bullets'},
  {id: 'numbering', label: 'Liste numérotée', source: 'pwo', key: 'common.numbering'},
  {id: 'wikilink', label: 'Lien vers une note [[ ]]', source: 'own', text: '[[ ]]'},
  {id: 'link', label: 'Lien web', source: 'pwo', key: 'doc.insertLink'},
  {id: 'table', label: 'Tableau', source: 'pwo', key: 'doc.insertTable'},
  {id: 'equation', label: 'Équation', source: 'own', text: '∑'},
  // `late`: added after lists of tools could be chosen, which did not offer it.
  {id: 'drawing', label: 'Croquis à main levée', source: 'own', text: '✎', late: true},
  {id: 'image', label: 'Insérer une image', source: 'pwo', key: 'common.insertImage', late: true},
  {id: 'diagram', label: 'Dessin ou schéma…', source: 'pwo', key: 'draw.insert', late: true},
  {id: 'rule', label: 'Ligne de séparation', source: 'pwo', key: 'doc.insertRule'},
  {id: 'find', label: 'Rechercher dans la note', source: 'pwo', key: 'find.title'},
])

/** Tools shown until the user chooses others: links first, the most used. */
export const DEFAULT_FORMAT_BAR: readonly string[] = Object.freeze(['wikilink', 'link', 'style', 'bold', 'italic', 'strike', 'code', 'bullets',
  'numbering', 'table', 'equation', 'drawing'])

const KNOWN = new Set(FORMAT_TOOLS.map(tool => tool.id))

/**
 * Where the format bar shows: `always` above the note (on a phone, just above the on-screen
 * keyboard while typing), `typing` only while the caret is in the note (on a phone, just
 * above the keyboard), `hidden` never.
 */
export type FormatBarMode = 'always' | 'typing' | 'hidden'
export const FORMAT_BAR_MODES: readonly FormatBarMode[] = Object.freeze(['always', 'typing', 'hidden'] as const)

/** The mode of the format bar saved as `saved`; the former yes and no carry over. */
export function formatBarMode(saved: unknown): FormatBarMode {
  if (saved === false) return 'hidden'
  return FORMAT_BAR_MODES.find(mode => mode === saved) ?? 'always'
}

/** Tools to show from the saved list (`null` for the default ones): known, once each. */
export function formatBarItems(saved: unknown): string[] {
  if (!Array.isArray(saved)) return [...DEFAULT_FORMAT_BAR]
  return [...new Set(saved.filter((id): id is string => KNOWN.has(id)))]
}

/**
 * The saved list (`null` for the default tools) with the default tools this device never
 * offered added beside their neighbour in the default list, and the tools now offered.
 * `seen` is the tools offered when the list was last shown; `null` for a device that kept
 * none, which knew every tool but the late ones.
 */
export function withNewTools(saved: unknown, seen: Iterable<string> | null | undefined): {items: string[] | null, seen: string[]} {
  const all = FORMAT_TOOLS.map(tool => tool.id)
  // Not a list: given back as saved, for formatBarItems to read.
  if (!Array.isArray(saved)) return {items: (saved ?? null) as string[] | null, seen: all}
  const offered = new Set(seen ?? FORMAT_TOOLS.filter(tool => !tool.late).map(tool => tool.id))
  const items = [...saved]
  DEFAULT_FORMAT_BAR.forEach((id, at) => {
    if (offered.has(id) || items.includes(id)) return
    const before = DEFAULT_FORMAT_BAR.slice(0, at).reverse().find(other => items.includes(other))
    items.splice(before ? items.indexOf(before) + 1 : items.length, 0, id)
  })
  return {items, seen: all}
}

/** The list with `id` shown (added at the end) or hidden. */
export function toggleTool(items: readonly string[], id: string, shown: boolean): string[] {
  const rest = items.filter(item => item !== id)
  return shown && KNOWN.has(id) ? [...rest, id] : rest
}

/** The list with `id` moved by `delta` places, within its ends. */
export function moveTool(items: readonly string[], id: string, delta: number): string[] {
  const from = items.indexOf(id)
  if (from < 0) return [...items]
  const to = Math.max(0, Math.min(items.length - 1, from + delta))
  const next = items.filter(item => item !== id)
  next.splice(to, 0, id)
  return next
}

/**
 * The name a wikilink gives the note at `path`: its name without `.md` when no other
 * note of the vault has it, otherwise its path without `.md`.
 */
export function wikiName(path: unknown, paths: Iterable<unknown>): string {
  const bare = String(path).replace(/\.md$/i, '')
  const name = bare.split('/').at(-1) ?? ''
  const same = [...paths].filter(other => (String(other).replace(/\.md$/i, '').split('/').at(-1) ?? '').toLowerCase() === name.toLowerCase())
  return same.length > 1 ? bare : name
}

/**
 * The bar above the on-screen keyboard of a phone, in its order: each entry a target of
 * its own, named for screen readers; `glyph` is what it shows.
 */
export const KEYBOARD_BAR: readonly {readonly id: string, readonly label: string, readonly glyph: string}[] = Object.freeze([
  {id: 'insert', label: 'Insérer', glyph: '＋'},
  {id: 'commands', label: 'Commandes', glyph: '⌘'},
  {id: 'wikilink', label: 'Lien vers une note', glyph: '[[ ]]'},
  {id: 'undo', label: 'Annuler', glyph: '↶'},
  {id: 'redo', label: 'Rétablir', glyph: '↷'},
  {id: 'format', label: 'Mise en forme', glyph: 'Aa'},
  {id: 'close', label: 'Fermer le clavier', glyph: '⌄'},
])

/** Tools of the format bar listed by Insérer, in this order, those the host offers. */
export const INSERT_TOOLS: readonly string[] = Object.freeze(['image', 'drawing', 'table', 'equation', 'diagram', 'rule'])

/** Tools of the formatting panel shown in place of the keyboard, after the paragraph styles. */
export const PANEL_TOOLS: readonly string[] = Object.freeze(['bold', 'italic', 'underline', 'strike', 'code', 'clear', 'bullets', 'numbering',
  'outdent', 'indent'])

/** Paragraph styles of the panel, of those the editor offers (`values` of its list): body and headings 1 to 5. */
export function panelStyles(values: readonly string[]): string[] {
  return ['normal', 'h1', 'h2', 'h3', 'h4', 'h5'].filter(value => values.includes(value))
}
