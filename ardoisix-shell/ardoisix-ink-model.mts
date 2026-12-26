// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later

// Sketches kept in a note: a code block of the language `inkml` holds the strokes of a
// drawing in the InkML standard (W3C), shown as the drawing. Pure functions, tested in
// tests/unit/ink-model.test.ts.

/** The language of the code blocks holding a sketch. */
export const INK_LANGUAGE = 'inkml'

/** A sketch with no stroke yet, in which the editor of drawings starts a new one. */
export const EMPTY_INK = '<ink xmlns="http://www.w3.org/2003/InkML"/>'

/** Local InkML destination of a link, without its fragment or query. */
export function inkFileTarget(href: unknown): string | null {
  const raw = String(href ?? '').trim().replace(/^<|>$/g, '')
  if (!raw || /^([a-z][a-z0-9+.-]*:|\/\/|#)/i.test(raw)) return null
  const path = raw.split(/[?#]/)[0] ?? ''
  try {
    return /\.inkml$/i.test(decodeURIComponent(path)) ? path : null
  } catch { return null }
}

/**
 * Bytes a sketch may take in a note: beyond, it is offered to move into a file, so that the
 * note stays light to read, search and synchronise.
 */
export const INK_BLOCK_LIMIT = 64 * 1024

/** Whether the info string of a code block names a sketch. */
export function isInkInfo(info: unknown): boolean {
  return (String(info ?? '').trim().split(/\s+/)[0] ?? '').toLowerCase() === INK_LANGUAGE
}

/** The InkML of a sketch as the note keeps it: no XML declaration, no blank lines around. */
export function inkText(text: unknown): string {
  return String(text ?? '').replace(/^\s*<\?xml[^>]*\?>/, '').trim()
}

/** The Markdown of a sketch: a code block whose fence its text cannot close. */
export function inkFence(text: unknown): string {
  const longest = Math.max(0, ...[...String(text).matchAll(/`+/g)].map(match => match[0].length))
  const fence = '`'.repeat(Math.max(3, longest + 1))
  return `${fence}${INK_LANGUAGE}\n${text}\n${fence}`
}

/**
 * Where a sketch edited as `format` (`inkml` or `svg`, as the editor gives it back) goes:
 * `note` while it holds only strokes and stays small, `large` when it grew beyond the limit,
 * `shapes` when it holds what only an SVG file keeps (shapes, text, symbols); null for
 * what is not a drawing.
 */
/** Where an edited sketch goes, see inkPlace. */
export type InkPlace = 'note' | 'large' | 'shapes'

export function inkPlace(format: unknown, text: unknown): InkPlace | null {
  if (format === 'svg') return 'shapes'
  if (format !== 'inkml') return null
  return new TextEncoder().encode(String(text)).length > INK_BLOCK_LIMIT ? 'large' : 'note'
}
