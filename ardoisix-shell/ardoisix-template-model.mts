// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// Inserting a template into the open note: its text goes at the caret, and its properties
// join those of the note without replacing any. Pure functions over Markdown text.

/** The YAML properties at the top of a Markdown text, and the text after them. */
export function splitFrontMatter(source: string): {yaml: string, body: string} {
  const text = String(source).replace(/\r\n?/g, '\n')
  const found = /^---\n([\s\S]*?\n)?---(?:\n|$)/.exec(text)
  if (!found) return {yaml: '', body: String(source)}
  return {yaml: found[1] ?? '', body: text.slice(found[0].length)}
}

interface Block { key: string, lines: string[] }

function blocks(yaml: string): Block[] {
  const found: Block[] = []
  for (const line of String(yaml).split('\n')) {
    const key = /^(?:"([^"]+)"|'([^']+)'|([^\s#"'][^:]*?))\s*:(?:\s|$)/.exec(line)
    const last = found.at(-1)
    if (key) found.push({key: key[1] ?? key[2] ?? key[3] ?? '', lines: [line]})
    else if (last && (/^\s/.test(line) || /^-/.test(line))) last.lines.push(line)
  }
  return found
}

/** Top-level keys of a YAML block, plain or quoted. */
export function propertyKeys(yaml: string): string[] {
  return blocks(yaml).map(block => block.key)
}

/**
 * What a template, its fields already filled, brings to a note whose properties are named
 * `present`: the text to insert, and the YAML of the properties the note does not have.
 * Keys compare without case.
 */
export function templateInsertion(filled: string, present: readonly string[] = []): {properties: string, body: string} {
  const {yaml, body} = splitFrontMatter(filled)
  const known = new Set(present.map(key => String(key).toLowerCase()))
  const properties = blocks(yaml).filter(block => !known.has(block.key.toLowerCase()))
    .map(block => block.lines.join('\n').replace(/\s+$/, '') + '\n').join('')
  return {properties, body: body.replace(/^\n+/, '')}
}
