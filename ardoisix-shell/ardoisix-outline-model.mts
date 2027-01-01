// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// The outline of a note (WEB-022): the headings of its Markdown source, their indent and the
// empty state of the panel. Pure: the panel (`ardoisix-outline.mts`) reads the note shown.

/** A heading of the Markdown source: its level (1 to 6), its text as written and the offset of its line. */
export interface SourceHeading {
  level: number
  text: string
  offset: number
}

// Front matter at the very start of the note, as the note pane reads it.
const FRONT_MATTER = /^\uFEFF?---[ \t]*\r?\n[\s\S]*?\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/
const FENCE = /^ {0,3}(`{3,}|~{3,})(.*)$/
const ATX = /^ {0,3}(#{1,6})(?:[ \t]+(.*))?$/

/**
 * The ATX headings of a Markdown source (`#` to `######` followed by a space or a tab, at
 * most three spaces before), outside front matter and fenced code blocks, in order. A
 * fence closes on a line of its own character, at least as long; an unclosed fence runs to
 * the end. The closing `#` sequence is left out; a heading without text is not listed.
 */
export function markdownHeadings(source: string): SourceHeading[] {
  const headings: SourceHeading[] = []
  const front = FRONT_MATTER.exec(source)
  let offset = front ? front[0].length : 0
  let fence: string | null = null
  for (const raw of source.slice(offset).split('\n')) {
    const line = raw.endsWith('\r') ? raw.slice(0, -1) : raw
    if (fence) {
      if (new RegExp(`^ {0,3}${fence[0] === '`' ? '`' : '~'}{${fence.length},}[ \\t]*$`).test(line)) fence = null
    } else {
      const opening = FENCE.exec(line)
      // The info string of a backtick fence holds no backtick.
      if (opening && !(opening[1]![0] === '`' && opening[2]!.includes('`'))) fence = opening[1]!
      else {
        const match = ATX.exec(line)
        const text = match && (match[2] ?? '').trim().replace(/(^|[ \t]+)#+$/, '').trim()
        if (match && text) headings.push({level: match[1]!.length, text, offset})
      }
    }
    offset += raw.length + 1
  }
  return headings
}

/** How many steps each heading is indented: its level less the highest level of the note. */
export function headingIndents(headings: readonly {level: number}[]): number[] {
  const top = Math.min(...headings.map(heading => heading.level))
  return headings.map(heading => heading.level - top)
}

/** Whether two outlines show the same headings: the same levels and texts, in order. */
export function sameHeadings(a: readonly {level: number, text: string}[], b: readonly {level: number, text: string}[]): boolean {
  return a.length === b.length && a.every((heading, i) => heading.level === b[i]!.level && heading.text === b[i]!.text)
}

/** The message of the panel: no note shown, a note without headings, or none. */
export function outlineMessage(shown: boolean, count: number): string {
  if (!shown) return 'Aucune note ouverte.'
  return count ? '' : 'Aucun titre dans cette note.'
}

/** The line of `offset` in `source`, from zero. */
export function lineOf(source: string, offset: number): number {
  return source.slice(0, offset).split('\n').length - 1
}
