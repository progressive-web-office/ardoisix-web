// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later

// The properties of the notes of a vault (WEB-019), for the shared panel « Toutes les
// propriétés » of hosts that hold the Markdown of their notes rather than an Ardoisix
// vault summary. It follows the vault summary of the desktop application (vault_summary.rs)
// on the front matter as the Ardoisix base engine reads it (ardoisix-bases, vault.rs): YAML
// that the engine refuses gives a note no properties, and a text in the form of a date is a
// date. The fixtures in vault-properties-fixtures.json, made with the desktop's Rust code,
// check both implementations.

/** A value of front matter. */
export type Value =
  | {type: 'null'}
  | {type: 'bool', value: boolean}
  | {type: 'number', value: number}
  | {type: 'string', value: string}
  | {type: 'date', value: string, timed: boolean}
  | {type: 'list', items: Value[]}
  | {type: 'object', entries: Map<string, Value>}

/** The type of a property, as the panel names it. */
export type Kind = 'text' | 'number' | 'checkbox' | 'date' | 'datetime' | 'list' | 'object'

export interface NoteProperties {path: string, properties: Map<string, Value>}
export interface PropertyCount {name: string, kind: Kind, count: number}
export interface PropertyValueCount {value: string, count: number, notes: string[]}

/** Most properties listed in a summary, as the Ardoisix vault summary keeps. */
export const MAX_SUMMARY_ITEMS = 10_000
/** Most distinct values listed for one property. */
export const MAX_PROPERTY_VALUES = 500
/** Most notes named for one value of a property. */
export const MAX_VALUE_NOTES = 100
/** Longest value text, in characters. */
export const MAX_VALUE_TEXT = 200
/** Largest note read for its properties, in bytes. */
const MAX_NOTE = 8 * 1024 * 1024
/** Deepest value kept; deeper ones are null. */
const MAX_DEPTH = 16

const NULL: Value = {type: 'null'}

/** Compare by Unicode code points, as Rust compares strings (not by UTF-16 units). */
function byCodePoint(a: string, b: string): number {
  const x = a[Symbol.iterator](), y = b[Symbol.iterator]()
  for (;;) {
    const p = x.next(), q = y.next()
    if (p.done || q.done) return p.done === q.done ? 0 : p.done ? -1 : 1
    const d = p.value.codePointAt(0)! - q.value.codePointAt(0)!
    if (d) return d
  }
}
/** The order of the Ardoisix hosts' note lists: NFC lower-case path, then the path itself. */
const byHostPath = (a: string, b: string): number => byCodePoint(a.normalize('NFC').toLowerCase(), b.normalize('NFC').toLowerCase()) || byCodePoint(a, b)
/** Most notes first, then by lower-case name, then as written. */
const ranked = <T,>(items: T[], count: (item: T) => number, name: (item: T) => string, limit: number): T[] =>
  items.sort((a, b) => count(b) - count(a) || byCodePoint(name(a).toLowerCase(), name(b).toLowerCase()) || byCodePoint(name(a), name(b))).slice(0, limit)

// --- YAML -----------------------------------------------------------------------------

/** Front matter that YAML refuses, or that this reader does not read. */
class Refused extends Error {}
const refuse = (why: string): never => { throw new Refused(why) }

/** A tagged YAML node, before the engine's reading of it. */
type Node =
  | {type: 'scalar', text: string, plain: boolean}
  | {type: 'sequence', items: Node[]}
  | {type: 'mapping', entries: [Node, Node][]}

interface Line {indent: number, text: string}

const INT = /^[-+]?[0-9]+$/
const RADIX = /^([-+]?)0([xob])([0-9a-fA-F]+)$/
const FLOAT = /^[-+]?(?:[0-9]+\.?[0-9]*|\.[0-9]+)(?:[eE][-+]?[0-9]+)?$/

/** What a plain scalar is, by YAML's core schema as serde_yaml reads it. */
function resolvePlain(text: string): Value {
  if (['', '~', 'null', 'Null', 'NULL'].includes(text)) return NULL
  if (['true', 'True', 'TRUE'].includes(text)) return {type: 'bool', value: true}
  if (['false', 'False', 'FALSE'].includes(text)) return {type: 'bool', value: false}
  const unsigned = text.replace(/^[-+]/, '')
  // Leading zeros followed by digits are a text (YAML 1.2), as a postal code.
  if (unsigned.length > 1 && unsigned.startsWith('0') && /^[0-9]+$/.test(unsigned)) return {type: 'string', value: text}
  const radix = RADIX.exec(text)
  if (radix) {
    const digits = radix[3]!, base = {x: 16, o: 8, b: 2}[radix[2] as 'x' | 'o' | 'b']
    if ([...digits].every(digit => parseInt(digit, base) < base)) {
      const value = Number.parseInt(digits, base)
      return {type: 'number', value: radix[1] === '-' ? -value : value}
    }
  }
  if (INT.test(text)) return {type: 'number', value: Number(text)}
  const infinity = /^([-+]?)\.(?:inf|Inf|INF)$/.exec(text)
  if (infinity) return {type: 'number', value: infinity[1] === '-' ? -Infinity : Infinity}
  if (['.nan', '.NaN', '.NAN'].includes(text)) return {type: 'number', value: NaN}
  if (FLOAT.test(text) && Number.isFinite(Number(text))) return {type: 'number', value: Number(text)}
  return {type: 'string', value: text}
}

const DATE = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?(Z|[+-]\d{2}:\d{2})?)?$/
const daysIn = (year: number, month: number): number => month === 2 ? (year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28) : [4, 6, 9, 11].includes(month) ? 30 : 31

/** A text in the form of a date, as the engine's `Date::parse` reads it, or null. */
function dateOf(text: string): Value | null {
  if (text.length < 10 || text[4] !== '-') return null
  const found = DATE.exec(text.trim())
  if (!found) return null
  const [, year, month, day, hour, minute, second] = found.map(part => part === undefined ? undefined : Number(part))
  if (month! < 1 || month! > 12 || day! < 1 || day! > daysIn(year!, month!) || (hour ?? 0) > 23 || (minute ?? 0) > 59 || (second ?? 0) > 59) return null
  const two = (n: number | undefined): string => String(n ?? 0).padStart(2, '0')
  const date = `${found[1]}-${found[2]}-${found[3]}`
  return hour === undefined ? {type: 'date', value: date, timed: false}
    : {type: 'date', value: `${date}T${two(hour)}:${two(minute)}:${two(second)}`, timed: true}
}

/** A value of front matter from its node, as the engine's `from_yaml` gives it. */
function fromNode(node: Node, depth: number): Value {
  if (depth > MAX_DEPTH) return NULL
  if (node.type === 'scalar') {
    const value = node.plain ? resolvePlain(node.text) : {type: 'string', value: node.text} as Value
    return value.type === 'string' ? dateOf(value.value) ?? value : value
  }
  if (node.type === 'sequence') {
    // `key: [[Note]]` without quotes is a list holding a list of one text: the link written.
    const inner = node.items.length === 1 && node.items[0]!.type === 'sequence' ? node.items[0]!.items : null
    const target = inner?.length === 1 && inner[0]!.type === 'scalar' ? inner[0]! : null
    if (target?.type === 'scalar') {
      const text = fromScalarText(target)
      if (text) return {type: 'string', value: `[[${text}]]`}
    }
    return {type: 'list', items: node.items.map(item => fromNode(item, depth + 1))}
  }
  const entries = new Map<string, Value>()
  for (const [key, value] of node.entries) {
    const name = keyName(key)
    if (name !== null) entries.set(name, fromNode(value, depth + 1))
  }
  return {type: 'object', entries}
}
/** The text of a scalar that YAML reads as a text, or null. */
function fromScalarText(node: Node & {type: 'scalar'}): string | null {
  const value = node.plain ? resolvePlain(node.text) : null
  return value === null ? node.text : value.type === 'string' ? value.value : null
}
/** The name of a key that YAML reads as a text, or null for other keys. */
const keyName = (key: Node): string | null => key.type === 'scalar' ? fromScalarText(key) : null

/** A mapping whose keys are distinct, as serde_yaml requires. */
function mapping(entries: [Node, Node][]): Node {
  const seen = new Set<string>()
  for (const [key] of entries) {
    const id = JSON.stringify(key.type === 'scalar' ? [key.plain ? resolvePlain(key.text) : {type: 'string', value: key.text}] : key)
    if (seen.has(id)) refuse('duplicate key')
    seen.add(id)
  }
  return {type: 'mapping', entries}
}

const ESCAPES: Record<string, string> = {'0': '\0', a: '\x07', b: '\b', t: '\t', '\t': '\t', n: '\n', v: '\v', f: '\f', r: '\r', e: '\x1b',
  ' ': ' ', '"': '"', '/': '/', '\\': '\\', N: '\x85', _: '\xa0', L: '\u2028', P: '\u2029'}

/** The anchors of one front matter, by name, for its aliases. */
type Anchors = Map<string, Node>

/** A node under a tag: the core scalar tags choose how the text reads; other tags are ignored. */
function tagged(tag: string | null, node: Node): Node {
  if (!tag || node.type !== 'scalar') return node
  if (tag === '!!str') return {...node, plain: false}
  if (['!!int', '!!float', '!!bool', '!!null'].includes(tag)) return {...node, plain: true}
  return node
}

const ANCHOR = /^&([^\s,[\]{}]+)[ \t]*/
const TAG = /^(![^\s,[\]{}]*)[ \t]*/

/** The anchor and tag before a node, in either order, and the text after them. */
function nodeProperties(text: string): {anchor: string | null, tag: string | null, rest: string} {
  let anchor: string | null = null, tag: string | null = null, rest = text
  for (;;) {
    const a: RegExpExecArray | null = anchor === null ? ANCHOR.exec(rest) : null
    if (a) { anchor = a[1]!; rest = rest.slice(a[0].length); continue }
    const t: RegExpExecArray | null = tag === null ? TAG.exec(rest) : null
    if (t) { tag = t[1]!; rest = rest.slice(t[0].length); continue }
    return {anchor, tag, rest}
  }
}

/** Flow nodes and scalars of one text, which may span lines. */
class Flow {
  at = 0
  constructor(readonly text: string, readonly anchors: Anchors = new Map()) {}

  get rest(): string { return this.text.slice(this.at) }
  /** Skip spaces, line breaks and comments. */
  space(): void {
    for (;;) {
      const found = /^[ \t\n]*/.exec(this.rest)![0]
      this.at += found.length
      if (this.text[this.at] === '#' && (this.at === 0 || /[ \t\n]/.test(this.text[this.at - 1]!))) {
        const end = this.text.indexOf('\n', this.at)
        this.at = end < 0 ? this.text.length : end
      } else return
    }
  }

  node(inFlow: boolean): Node {
    this.space()
    const {anchor, tag, rest} = nodeProperties(this.rest)
    this.at = this.text.length - rest.length
    if (anchor !== null || tag !== null) this.space()
    const first = this.text[this.at]
    if (first === '*') {
      if (anchor !== null || tag !== null) refuse('an alias with an anchor or a tag')
      const name = /^\*([^\s,[\]{}]+)/.exec(this.rest) ?? refuse('invalid alias')
      this.at += name[0].length
      return this.anchors.get(name[1]!) ?? refuse('unknown alias')
    }
    const node = first === undefined || /[,\]}]/.test(first) ? {type: 'scalar', text: '', plain: true} as Node
      : first === '[' ? this.sequence() : first === '{' ? this.mapping()
      : first === '"' ? this.doubleQuoted() : first === "'" ? this.singleQuoted() : this.plain(inFlow)
    const result = tagged(tag, node)
    if (anchor !== null) this.anchors.set(anchor, result)
    return result
  }

  sequence(): Node {
    this.at++
    const items: Node[] = []
    for (;;) {
      this.space()
      if (this.text[this.at] === ']') { this.at++; return {type: 'sequence', items} }
      if (this.at >= this.text.length) refuse('unclosed sequence')
      const item = this.node(true)
      this.space()
      if (this.text[this.at] === ':') {
        // A pair inside a flow sequence is a mapping of one entry.
        this.at++
        this.space()
        const value: Node = /[,\]]/.test(this.text[this.at] ?? '') ? {type: 'scalar', text: '', plain: true} : this.node(true)
        items.push(mapping([[item, value]]))
        this.space()
      } else items.push(item)
      if (this.text[this.at] === ',') this.at++
      else if (this.text[this.at] !== ']') refuse('invalid flow sequence')
    }
  }

  mapping(): Node {
    this.at++
    const entries: [Node, Node][] = []
    for (;;) {
      this.space()
      if (this.text[this.at] === '}') { this.at++; return mapping(entries) }
      if (this.at >= this.text.length) refuse('unclosed mapping')
      const key = this.node(true)
      this.space()
      let value: Node = {type: 'scalar', text: '', plain: true}
      if (this.text[this.at] === ':') {
        this.at++
        this.space()
        if (!/[,}]/.test(this.text[this.at] ?? '')) value = this.node(true)
        this.space()
      }
      entries.push([key, value])
      if (this.text[this.at] === ',') this.at++
      else if (this.text[this.at] !== '}') refuse('invalid flow mapping')
    }
  }

  /** Line breaks of a quoted or plain scalar: one gives a space, each further one a line break. */
  static fold(text: string): string {
    return text.replace(/[ \t]*\n[ \t\n]*/g, gap => {
      const breaks = gap.split('\n').length - 1
      return breaks === 1 ? ' ' : '\n'.repeat(breaks - 1)
    })
  }

  doubleQuoted(): Node {
    let out = ''
    let chunk = ''
    for (this.at++; ; this.at++) {
      const char = this.text[this.at]
      if (char === undefined) refuse('unclosed quoted text')
      if (char === '"') { this.at++; return {type: 'scalar', text: out + Flow.fold(chunk), plain: false} }
      if (char !== '\\') { chunk += char; continue }
      out += Flow.fold(chunk)
      chunk = ''
      const code = this.text[++this.at]
      if (code === '\n') { this.at += /^[ \t]*/.exec(this.text.slice(this.at + 1))![0].length; continue }
      const size = code === 'x' ? 2 : code === 'u' ? 4 : code === 'U' ? 8 : 0
      if (size) {
        const hex = this.text.slice(this.at + 1, this.at + 1 + size)
        if (!new RegExp(`^[0-9a-fA-F]{${size}}$`).test(hex)) refuse('invalid escape')
        out += String.fromCodePoint(Number.parseInt(hex, 16))
        this.at += size
      } else if (code !== undefined && code in ESCAPES) out += ESCAPES[code]
      else refuse('invalid escape')
    }
  }

  singleQuoted(): Node {
    let chunk = ''
    for (this.at++; ; this.at++) {
      const char = this.text[this.at]
      if (char === undefined) refuse('unclosed quoted text')
      if (char === "'") {
        if (this.text[this.at + 1] === "'") { chunk += "'"; this.at++; continue }
        this.at++
        return {type: 'scalar', text: Flow.fold(chunk), plain: false}
      }
      chunk += char
    }
  }

  plain(inFlow: boolean): Node {
    const start = this.at
    if (/^[-?:][ \t\n]/.test(this.rest) || /^[@`%|>]/.test(this.rest)) refuse('indicator at the start of a plain scalar')
    let end = this.at
    for (; this.at < this.text.length; this.at++) {
      const char = this.text[this.at]!, next = this.text[this.at + 1]
      if (char === '#' && /[ \t\n]/.test(this.text[this.at - 1] ?? '')) break
      if (char === ':' && (next === undefined || /[ \t\n]/.test(next) || (inFlow && /[,[\]{}]/.test(next)))) {
        if (inFlow) break
        refuse('a mapping value in a plain scalar')
      }
      if (inFlow && /[,[\]{}]/.test(char)) break
      if (!/[ \t\n]/.test(char)) end = this.at + 1
    }
    this.at = end
    return {type: 'scalar', text: Flow.fold(this.text.slice(start, end)), plain: true}
  }
}

/** A key and the text after its `:`, or null when the line holds no key. */
function splitKey(text: string): {key: Node, rest: string} | null {
  if (text.startsWith('? ') || text === '?') refuse('complex keys are not read')
  if (text.startsWith('"') || text.startsWith("'")) {
    const flow = new Flow(text)
    const key = text.startsWith('"') ? flow.doubleQuoted() : flow.singleQuoted()
    const after = flow.rest.replace(/^[ \t]*/, '')
    return after === ':' || /^:[ \t]/.test(after) ? {key, rest: after.slice(1)} : null
  }
  if (/^[[{&*!|>%@`#]/.test(text)) return null
  const colon = /:(?:[ \t]|$)/.exec(text)
  if (!colon) return null
  const before = text.slice(0, colon.index)
  if (/[ \t]#/.test(before)) return null
  const key = before.replace(/[ \t]+$/, '')
  return {key: {type: 'scalar', text: key, plain: true}, rest: text.slice(colon.index + 1)}
}

const isItem = (text: string): boolean => text === '-' || /^-[ \t]/.test(text)
const isBlank = (text: string): boolean => /^[ \t]*(?:#.*)?$/.test(text)

/** The block structure of front matter, line by line. */
class Block {
  at = 0
  readonly anchors: Anchors = new Map()
  constructor(readonly lines: Line[], readonly raw: string[]) {}

  /** The next line holding something, skipping blank and comment lines. */
  peek(): Line | null {
    while (this.at < this.lines.length && isBlank(this.lines[this.at]!.text)) this.at++
    return this.lines[this.at] ?? null
  }

  node(line: Line, parent: number): Node {
    if (isItem(line.text)) return this.sequence(line.indent)
    if (splitKey(line.text)) return this.mapping(line.indent)
    this.at++
    return this.value(line.text, parent, false)
  }

  mapping(indent: number): Node {
    const entries: [Node, Node][] = []
    for (let line = this.peek(); line && line.indent === indent && !isItem(line.text); line = this.peek()) {
      const split = splitKey(line.text) ?? refuse('expected a key')
      this.at++
      entries.push([split.key, this.value(split.rest, indent, true)])
    }
    const next = this.peek()
    if (next && next.indent > indent) refuse('bad indentation')
    return mapping(entries)
  }

  sequence(indent: number): Node {
    const items: Node[] = []
    for (let line = this.peek(); line && line.indent === indent && isItem(line.text); line = this.peek()) {
      const rest = line.text.slice(1).replace(/^[ \t]+/, '')
      if (isBlank(rest)) {
        this.at++
        const next = this.peek()
        items.push(next && next.indent > indent ? this.node(next, indent) : {type: 'scalar', text: '', plain: true})
      } else {
        // The content of the item stands as a line of its own, at its column.
        this.lines[this.at] = {indent: indent + line.text.length - rest.length, text: rest}
        items.push(this.node(this.lines[this.at]!, indent))
      }
    }
    const next = this.peek()
    if (next && next.indent > indent) refuse('bad indentation')
    return {type: 'sequence', items}
  }

  /**
   * A value written after the `:` of a key, or after the `-` of an item, at `indent`; the
   * items of a sequence may stand at the indentation of a key, not of an item.
   */
  value(rest: string, indent: number, key: boolean): Node {
    const text = rest.replace(/^[ \t]+/, '')
    const {anchor, tag, rest: after} = nodeProperties(text)
    let node: Node
    if (isBlank(after)) {
      const next = this.peek()
      node = next && (next.indent > indent || (key && next.indent === indent && isItem(next.text))) ? this.node(next, indent)
        : {type: 'scalar', text: '', plain: true}
    } else if (/^[|>]/.test(after)) node = this.blockScalar(after, indent)
    // A flow node or scalar reads its anchor and tag itself.
    else return this.inline(text, indent)
    const result = tagged(tag, node)
    if (anchor !== null) this.anchors.set(anchor, result)
    return result
  }

  /** A flow node or scalar, continued by the lines indented more than `parent`. */
  inline(text: string, parent: number): Node {
    const parts = [text]
    while (this.at < this.lines.length) {
      const line = this.lines[this.at]!
      if (line.text.trim() !== '' && line.indent <= parent) break
      parts.push(line.text)
      this.at++
    }
    const flow = new Flow(parts.join('\n').replace(/\n+$/, ''), this.anchors)
    const node = flow.node(false)
    flow.space()
    if (flow.at < flow.text.length) refuse('text after a value')
    return node
  }

  /** A literal `|` or folded `>` scalar, with its chomping and indentation indicators. */
  blockScalar(header: string, parent: number): Node {
    const found = /^([|>])([-+]?)([1-9]?)([-+]?)[ \t]*(?:#.*)?$/.exec(header) ?? refuse('invalid block scalar header')
    const folded = found[1] === '>', chomp = found[2] || found[4], explicit = Number(found[3] || 0)
    const body: string[] = []
    let indent = explicit ? parent + explicit : 0
    while (this.at < this.raw.length) {
      const raw = this.raw[this.at]!
      const lead = /^ */.exec(raw)![0].length
      if (raw.trim() === '') { body.push(raw); this.at++; continue }
      if (!indent) indent = lead
      if (lead < indent || lead <= parent) break
      body.push(raw)
      this.at++
    }
    // Trailing blank lines after the scalar belong to the block only for chomping.
    const lines = body.map(raw => raw.slice(Math.min(indent, /^ */.exec(raw)![0].length)))
    let end = lines.length
    while (end > 0 && lines[end - 1]!.trim() === '') end--
    const content = lines.slice(0, end), trailing = lines.length - end
    let text = content.join('\n')
    if (folded) {
      // Between two lines, one break gives a space and each empty line a break, except
      // around more indented lines, whose breaks are kept.
      text = ''
      let empty = 0, previous: string | null = null
      for (const line of content) {
        if (line === '') { empty++; continue }
        const kept = previous !== null && (/^[ \t]/.test(line) || /^[ \t]/.test(previous))
        text += previous === null ? '\n'.repeat(empty) + line : (kept ? '\n'.repeat(empty + 1) : empty ? '\n'.repeat(empty) : ' ') + line
        previous = line
        empty = 0
      }
    }
    if (content.length && chomp !== '-') text += '\n'
    if (chomp === '+') text += '\n'.repeat(trailing)
    return {type: 'scalar', text, plain: false}
  }
}

/** The front matter of a source, between its `---` lines, as the engine splits it, or null. */
function frontMatter(source: string): string | null {
  const text = source.startsWith('\uFEFF') ? source.slice(1) : source
  const rest = text.startsWith('---\n') ? text.slice(4) : text.startsWith('---\r\n') ? text.slice(5) : null
  if (rest === null) return null
  let at = 0
  for (const line of rest.split(/(?<=\n)/)) {
    if (line.trimEnd() === '---') return rest.slice(0, at)
    at += line.length
  }
  return null
}

/** The properties of the front matter of a Markdown source; none when YAML refuses it. */
export function frontMatterProperties(source: string): Map<string, Value> {
  const yaml = frontMatter(source)
  const properties = new Map<string, Value>()
  if (yaml === null) return properties
  try {
    const raw = yaml.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n')
    if (raw.some(line => /^ *\t/.test(line) && !isBlank(line))) refuse('tabs in indentation')
    const block = new Block(raw.map(line => ({indent: /^ */.exec(line)![0].length, text: line.replace(/^ +/, '')})), raw)
    const first = block.peek()
    if (!first) return properties
    const root = block.node(first, -1)
    if (block.peek()) refuse('text after the front matter')
    if (root.type !== 'mapping') return properties
    for (const [key, value] of root.entries) {
      const name = keyName(key)
      if (name !== null) properties.set(name, fromNode(value, 0))
    }
    return properties
  } catch (error) {
    if (error instanceof Refused) return new Map()
    throw error
  }
}

// --- Summary --------------------------------------------------------------------------

/** The type of a value, or null for none. */
export function propertyKind(value: Value): Kind | null {
  switch (value.type) {
    case 'null': return null
    case 'bool': return 'checkbox'
    case 'number': return 'number'
    case 'date': return value.timed ? 'datetime' : 'date'
    case 'list': return 'list'
    case 'object': return 'object'
    default: return 'text'
  }
}

/** A number written without exponent, as Rust writes a float. */
function decimal(n: number): string {
  const text = String(Math.abs(n))
  const found = /^(\d+)(?:\.(\d+))?e([-+]\d+)$/.exec(text)
  if (!found) return String(n)
  const digits = found[1]! + (found[2] ?? ''), point = found[1]!.length + Number(found[3])
  const plain = point <= 0 ? `0.${'0'.repeat(-point)}${digits}` : point >= digits.length ? digits + '0'.repeat(point - digits.length) : `${digits.slice(0, point)}.${digits.slice(point)}`
  return (n < 0 ? '-' : '') + plain
}
/** Text of a number as the engine writes it. */
function numberText(n: number): string {
  if (Number.isNaN(n)) return 'NaN'
  if (!Number.isFinite(n)) return n > 0 ? 'Infinity' : '-Infinity'
  if (Number.isInteger(n) && Math.abs(n) < 1e21) return BigInt(n).toString()
  return decimal(n)
}
/** A number in JSON as serde_json writes a float: shortest digits, `.0` when whole, an exponent out of 1e-5 to 1e16. */
function jsonNumber(n: number): string {
  if (!Number.isFinite(n)) return 'null'
  if (n === 0) return Object.is(n, -0) ? '-0.0' : '0.0'
  const [mantissa, exponent] = Math.abs(n).toExponential().split('e') as [string, string]
  const digits = mantissa.replace('.', ''), point = Number(exponent) + 1
  const text = digits.length <= point && point <= 16 ? `${digits}${'0'.repeat(point - digits.length)}.0`
    : point > 0 && point <= 16 ? `${digits.slice(0, point)}.${digits.slice(point)}`
    : point > -5 && point <= 0 ? `0.${'0'.repeat(-point)}${digits}`
    : `${digits.length === 1 ? digits : `${digits[0]}.${digits.slice(1)}`}e${point > 0 ? '+' : ''}${point - 1}`
  return (n < 0 ? '-' : '') + text
}
/** A value as the engine's `plain` gives it, in JSON. */
function json(value: Value): string {
  switch (value.type) {
    case 'null': return 'null'
    case 'bool': return String(value.value)
    case 'number': return jsonNumber(value.value)
    case 'list': return `[${value.items.map(json).join(',')}]`
    case 'object': return `{${[...value.entries].sort(([a], [b]) => byCodePoint(a, b)).map(([key, item]) => `${JSON.stringify(key)}:${json(item)}`).join(',')}}`
    default: return JSON.stringify(valueText(value))
  }
}

/** Text of a value, as the engine's `text` gives it. */
export function valueText(value: Value): string {
  switch (value.type) {
    case 'null': return ''
    case 'bool': return String(value.value)
    case 'number': return numberText(value.value)
    case 'list': return value.items.map(valueText).join(',')
    case 'object': return json(value)
    default: return value.value
  }
}

const utf8Length = (text: string): number => text.length * 3 <= MAX_NOTE ? text.length : new TextEncoder().encode(text).length

/** The Markdown notes with their properties, in the order of the Ardoisix hosts. */
export function notesProperties(notes: Iterable<{path: string, source: string}>): NoteProperties[] {
  return [...notes]
    .filter(note => /\.md$/i.test(note.path))
    .sort((a, b) => byHostPath(a.path, b.path))
    .map(note => ({path: note.path, properties: utf8Length(note.source) > MAX_NOTE ? new Map() : frontMatterProperties(note.source)}))
}

/**
 * The properties of the notes with the number of notes having each, typed as most of
 * their notes give them (on a tie, the first type in alphabetical order; text when none
 * gives a value), most notes first, then by lower-case name, then as written.
 */
export function propertySummary(notes: readonly NoteProperties[]): PropertyCount[] {
  const found = new Map<string, {count: number, kinds: Map<Kind, number>}>()
  for (const note of notes) {
    for (const [name, value] of note.properties) {
      const entry = found.get(name) ?? {count: 0, kinds: new Map()}
      entry.count++
      const kind = propertyKind(value)
      if (kind) entry.kinds.set(kind, (entry.kinds.get(kind) ?? 0) + 1)
      found.set(name, entry)
    }
  }
  const items = [...found].map(([name, {count, kinds}]) => {
    const [kind] = [...kinds].sort(([a, x], [b, y]) => y - x || byCodePoint(a, b))[0] ?? ['text']
    return {name, kind, count}
  })
  return ranked(items, item => item.count, item => item.name, MAX_SUMMARY_ITEMS)
}

/**
 * The values the property `name` takes in the notes, each item of a list on its own, with
 * the first notes giving each by path; the most frequent values first.
 */
export function propertyValues(notes: readonly NoteProperties[] | null | undefined, name: string): PropertyValueCount[] {
  const values = new Map<string, PropertyValueCount>()
  for (const note of notes ?? []) {
    const value = note.properties.get(name)
    if (!value) continue
    const seen = new Set<string>()
    for (const item of value.type === 'list' ? value.items : [value]) {
      const shown = [...valueText(item)].slice(0, MAX_VALUE_TEXT).join('')
      if (!shown || seen.has(shown)) continue
      seen.add(shown)
      const entry = values.get(shown) ?? {value: shown, count: 0, notes: []}
      entry.count++
      if (entry.notes.length < MAX_VALUE_NOTES) entry.notes.push(note.path)
      values.set(shown, entry)
    }
  }
  for (const value of values.values()) value.notes.sort(byCodePoint)
  return ranked([...values.values()], value => value.count, value => value.value, MAX_PROPERTY_VALUES)
}
