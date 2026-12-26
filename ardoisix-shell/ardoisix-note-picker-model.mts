// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later

/** Choosing a note among many: matching and ordering, without building any view. */

import {fold} from './ardoisix-fold.mjs'

// A folder named for templates, maybe after an emoji or other signs (`⛩️ templates/`).
const TEMPLATES = /(^|\/)[^\p{L}\p{N}\/]*(templates?|mod[eèé]les?)\//iu
const collator = new Intl.Collator(undefined, {numeric: true, sensitivity: 'base'})

/** Label of a note: its path without `.md`. */
export const noteLabel = (path: string): string => String(path).replace(/\.md$/i, '')

/**
 * Whether `path` is a template: under `folder` when one is chosen (whatever its case),
 * otherwise under a folder named for templates.
 */
function templateTest(folder: unknown): (path: string) => boolean {
  const chosen = typeof folder === 'string' ? folder.trim().replace(/^\/+|\/+$/g, '') : ''
  if (!chosen) return (path: string) => TEMPLATES.test(path)
  const prefix = `${chosen.toLocaleLowerCase()}/`
  return (path: string) => String(path).toLocaleLowerCase().startsWith(prefix)
}

/**
 * The paths matching every word of `query` (ignoring case and accents): templates first
 * when `templatesFirst` (true, or the templates folder chosen, those of a folder named for
 * templates when it is empty), then those whose name matches, then the others, each in
 * natural order.
 */
export function matchNotes(paths: Iterable<string>, query: string, {templatesFirst = false}: {templatesFirst?: boolean | string} = {}): string[] {
  const words = fold(query).split(/\s+/).filter(Boolean)
  const template = templatesFirst === false ? () => false : templateTest(templatesFirst)
  const scored: [number, string][] = []
  for (const path of paths) {
    const label = fold(noteLabel(path))
    if (!words.every(word => label.includes(word))) continue
    const name = label.slice(label.lastIndexOf('/') + 1)
    const inName = words.length > 0 && words.every(word => name.includes(word))
    scored.push([(template(path) ? 0 : 2) + (inName || !words.length ? 0 : 1), path])
  }
  scored.sort((a, b) => a[0] - b[0] || collator.compare(a[1], b[1]))
  return scored.map(([, path]) => path)
}
