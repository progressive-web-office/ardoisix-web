// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later

// The parts of a line citing a note, the links to that note marked, or for a line naming
// it without a link, its name marked. Pure functions, tested with node --test.

const nameOf = path => path.split('/').pop().replace(/\.md$/i, '')
const fold = text => text.normalize('NFC').toLowerCase()
const escape = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Whether `target`, as written in a link, names the note at `path`. */
function names(target, path) {
  let written = target.trim()
  try { written = decodeURIComponent(written) } catch { /* Kept as written. */ }
  written = fold(written.replace(/^\.?\//, '').replace(/\.md$/i, ''))
  const full = fold(path.replace(/\.md$/i, ''))
  return written === full || written === fold(nameOf(path)) || full.endsWith(`/${written}`)
}

/** Split `line` into `[{text, mark}]` at the spans `found` ([[start, end]]) gives. */
function split(line, spans) {
  const parts = []
  let at = 0
  for (const [start, end] of spans) {
    if (start > at) parts.push({text: line.slice(at, start), mark: false})
    parts.push({text: line.slice(start, end), mark: true})
    at = end
  }
  if (at < line.length) parts.push({text: line.slice(at), mark: false})
  return parts
}

/**
 * `line` in parts, the wikilinks (`[[Note]]`, `[[dossier/Note#Titre|texte]]`, embeds)
 * and Markdown links (`[texte](dossier/Note.md)`) to the note at `path` marked.
 */
export function linkParts(line, path) {
  const spans = []
  for (const found of line.matchAll(/!?\[\[([^\]|#^]*)(?:[#^][^\]|]*)?(?:\|[^\]]*)?\]\]/g)) {
    if (names(found[1], path)) spans.push([found.index, found.index + found[0].length])
  }
  for (const found of line.matchAll(/!?\[[^\]]*\]\(<?([^)>\s]+)>?(?:\s+"[^"]*")?\)/g)) {
    const target = found[1].replace(/#.*$/, '')
    if (target && !/^[a-z][a-z0-9+.-]*:/i.test(target) && names(target, path)) {
      spans.push([found.index, found.index + found[0].length])
    }
  }
  spans.sort((a, b) => a[0] - b[0])
  return split(line, spans.filter((span, index) => index === 0 || span[0] >= spans[index - 1][1]))
}

/** `line` in parts, each whole-word occurrence of the name of the note at `path` marked. */
export function mentionParts(line, path) {
  const name = nameOf(path)
  if (!name) return [{text: line, mark: false}]
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}])${escape(name)}(?![\\p{L}\\p{N}])`, 'giu')
  return split(line, [...line.matchAll(pattern)].map(found => [found.index, found.index + found[0].length]))
}
