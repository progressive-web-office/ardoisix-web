// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later

// Links typed in the properties of a note: `[[` opens suggestions among every note of
// the vault. Pure functions, tested in tests/unit/property-links-model.test.ts.
import {fold} from './ardoisix-fold.mjs'

const collator = new Intl.Collator(undefined, {numeric: true, sensitivity: 'base'})
const label = (path: string): string => String(path).replace(/\.md$/i, '')
const nameOf = (path: string): string => label(path).slice(label(path).lastIndexOf('/') + 1)

/** The `[[` left open before the caret and what follows it, or null. */
export function linkQuery(text: string, caret: number): {from: number, query: string} | null {
  const before = String(text).slice(0, caret)
  const from = before.lastIndexOf('[[')
  if (from < 0 || before.lastIndexOf(']]') > from) return null
  const query = before.slice(from + 2)
  return /[|\n\]]/.test(query) ? null : {from, query}
}

/**
 * Paths of the notes matching every word of `query`, ignoring case and accents: those
 * whose name starts with it, then those whose name holds the words, then the others.
 */
export function suggestLinks(paths: Iterable<string>, query: string, limit = 30): string[] {
  const folded = fold(query).trim()
  const words = folded.split(/\s+/).filter(Boolean)
  const scored: [number, string][] = []
  for (const path of paths) {
    const whole = fold(label(path))
    if (!words.every(word => whole.includes(word))) continue
    const name = fold(nameOf(path))
    const score = !words.length || name.startsWith(folded) ? 0 : words.every(word => name.includes(word)) ? 1 : 2
    scored.push([score, path])
  }
  scored.sort((a, b) => a[0] - b[0] || collator.compare(nameOf(a[1]), nameOf(b[1])) || collator.compare(a[1], b[1]))
  return scored.slice(0, limit).map(([, path]) => path)
}

/** The wikilink of a note: its name, or its path when another note has the same name. */
export function linkText(path: string, paths: readonly string[]): string {
  const markdown = /\.md$/i.test(path)
  const name = markdown ? nameOf(path) : String(path).split('/').pop() ?? ''
  const key = name.toLowerCase()
  const twins = paths.filter(other => (/\.md$/i.test(other) ? nameOf(other) : String(other).split('/').pop() ?? '').toLowerCase() === key)
  return `[[${twins.length > 1 ? (markdown ? label(path) : path) : name}]]`
}

/** Replace what was typed from `[[` to the caret (and closing brackets after it) with `link`. */
export function insertLink(text: string, from: number, caret: number, link: string): {text: string, caret: number} {
  let rest = String(text).slice(caret)
  rest = rest.replace(/^[^\]\n|]*\]\]/, '')
  return {text: String(text).slice(0, from) + link + rest, caret: from + link.length}
}

const decode = (text: string): string => { try { return decodeURIComponent(text) } catch { return text } }
const ENTITIES: Readonly<Record<string, string>> = {amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", apos: "'", nbsp: ' '}
const entities = (text: string): string => String(text).replace(/&(amp|lt|gt|quot|#39|apos|nbsp);/g, (_, name: string) => ENTITIES[name] ?? '')

/**
 * `[` typed over the text `selected`, between `before` and `after` in its line: the
 * selection is wrapped in brackets, and once wrapped twice (`[[selected]]`) becomes a link
 * to the note of that name, when a link can hold it. Null without a selection.
 */
export function bracketTyped(before: string, selected: string, after: string): {kind: 'link', name: string} | {kind: 'wrap'} | null {
  if (!selected) return null
  const name = selected.trim()
  if (before.endsWith('[') && after.startsWith(']') && name && !/[[\]|#\n]/.test(name)) return {kind: 'link', name}
  return {kind: 'wrap'}
}

/** The Markdown of a wikilink of the editor (`href` = `wiki:target`) showing `text`. */
export function wikiText(href: string, text: unknown): string {
  const embed = href.startsWith('wiki:!')
  const target = decode(href.slice(embed ? 6 : 5))
  const shown = String(text ?? '').trim()
  const plain = !shown || shown === target || shown === target.split('/').pop() || shown === target.replace(/\.md$/i, '')
  return `${embed ? '!' : ''}[[${target}${plain ? '' : `|${shown}`}]]`
}

/**
 * Links carried by a drop: links of the editor (HTML), wikilinks written in text, the
 * path of a note, or web addresses. `data` holds the `html`, `text` and `uris` dropped.
 */
export function droppedLinks({html = '', text = '', uris = ''}: {html?: string, text?: string, uris?: string} = {}, paths: readonly string[] = []): string[] {
  const links: string[] = []
  const add = (link: string | false | undefined): void => { if (link && !links.includes(link)) links.push(link) }
  for (const match of String(html).matchAll(/<a\b[^>]*\bhref="(wiki:[^"]*)"[^>]*>([\s\S]*?)<\/a>/gi)) {
    add(wikiText(entities(match[1]!), entities(match[2]!.replace(/<[^>]*>/g, ''))))
  }
  if (!links.length) for (const match of String(text).matchAll(/!?\[\[([^\]\n]+)\]\]/g)) add(`[[${match[1]!.trim()}]]`)
  if (!links.length) {
    const typed = String(text).trim().toLowerCase()
    const path = typed && paths.find(candidate => candidate.toLowerCase() === typed || candidate.toLowerCase() === `${typed}.md`)
    if (path) add(linkText(path, paths))
  }
  if (!links.length) for (const word of `${uris}\n${text}`.split(/\s+/)) if (/^https?:\/\/\S+$/i.test(word)) add(word)
  return links
}

const bare = (value: unknown): string => fold(String(value).replace(/^\[\[([^\]|]*)(\|[^\]]*)?\]\]$/, '$1').replace(/^#/, '')).trim()

/**
 * Values already given to a property (`{value, count}`, the most used first) holding what
 * is typed, ignoring case and accents, without the items already `present` (in a list, or
 * the value of a text, tags compared without their #) nor the value typed exactly.
 */
export function suggestValues<V extends {value: unknown, count?: number}>(values: readonly V[], typed: unknown, present: readonly unknown[] = [], limit = 50): V[] {
  const wanted = fold(typed).trim()
  const there = new Set(present.map(bare))
  return values.filter(item => {
    const text = fold(item.value)
    return !there.has(bare(item.value)) && text.includes(wanted) && !(wanted && text === wanted)
  }).slice(0, limit)
}
