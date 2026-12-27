// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// Insert a template into the open note: a note of the vault chosen by the user, its text
// at the caret, parsed as Markdown by the editor, its properties joining those of the note
// without replacing any. The host gives the editor, the notes, the reading, the choice and
// the filling of the template's fields.
import {propertyKeys, templateInsertion} from './ardoisix-template-model.mjs'

/** What insertion uses of the visual editor of a note. */
export interface TemplateEditor {
  doc?: {meta?: Record<string, unknown> | null, extras?: Record<string, unknown> | null} | null
  readOnly?: boolean
  view?: {
    state: {selection: {from: number}, doc: {textBetween(from: number, to: number): string}, tr: {delete(from: number, to: number): unknown}}
    dispatch(transaction: unknown): void
  }
  insertSnippetBody(markdown: string): unknown
  renderFurniture?(): void
  changed?(): void
  focus?(): void
}

export interface TemplateHost {
  /** The visual editor of the open note, or null. */
  editor(): TemplateEditor | null
  /** The path of the open note. */
  current(): string | null | undefined
  /** The paths of the notes of the vault. */
  notes(): readonly string[]
  /** The Markdown of the note at `path`, or null when it cannot be read. */
  read(path: string): Promise<string | null>
  /** Let the user choose one of `notes`; null when cancelled. */
  choose(notes: readonly string[]): Promise<string | null>
  /** The template `source` with its fields filled for the note named `title`. */
  fill(source: string, title: string): string
  translate(text: string): string
  say(text: string): void
}

export type TemplateOutcome = 'inserted' | 'cancelled' | 'refused'

// Text joining the paragraph of the caret in place of the first block of a template.
const JOINER = '\u2060'
const BLOCK_START = /^(#{1,6}\s|[-*+]\s|\d+[.)]\s|>|```|~~~|\||\$\$)/
const MARKDOWN = /\.(md|markdown)$/i
const nameOf = (path: string): string => path.split('/').at(-1)?.replace(MARKDOWN, '') ?? ''

/** Apply a template, its fields filled, to `editor`. */
export async function applyTemplate(editor: TemplateEditor, filled: string): Promise<void> {
  const doc = editor.doc ?? (editor.doc = {})
  const extra = typeof doc.extras?.['frontMatter'] === 'string' ? doc.extras['frontMatter'] as string : ''
  const present = [...Object.keys(doc.meta ?? {}), ...propertyKeys(extra)]
  const {properties, body} = templateInsertion(filled, present)
  if (properties) {
    doc.extras = {...doc.extras, frontMatter: (extra && !extra.endsWith('\n') ? `${extra}\n` : extra) + properties}
    editor.renderFurniture?.()
    editor.changed?.()
  }
  if (body.trim()) {
    // The editor merges the first block inserted into the paragraph of the caret, which
    // would turn a heading or a list item of the template into plain text: a joiner takes
    // that place, then goes.
    const view = editor.view
    const from = view?.state.selection.from ?? 0
    const joined = !!view && BLOCK_START.test(body)
    await editor.insertSnippetBody(joined ? `${JOINER}\n\n${body}` : body)
    if (view && joined && view.state.doc.textBetween(from, from + 1) === JOINER) view.dispatch(view.state.tr.delete(from, from + 1))
  }
  editor.focus?.()
}

/** Let the user choose a template and insert it into the note being edited. */
export async function insertTemplate(host: TemplateHost): Promise<TemplateOutcome> {
  const refuse = (text: string): TemplateOutcome => { host.say(host.translate(text)); return 'refused' }
  const editor = host.editor()
  if (!editor) return refuse('Ouvrez une note pour y insérer un modèle.')
  if (editor.readOnly) return refuse('Cette note est en lecture seule.')
  const current = host.current() ?? ''
  const path = await host.choose(host.notes().filter(note => note !== current && MARKDOWN.test(note)))
  if (!path) return 'cancelled'
  try {
    const source = await host.read(path)
    if (source === null) return refuse('Lecture du modèle impossible.')
    // The user may have gone to another note while choosing.
    if (host.editor() !== editor || (host.current() ?? '') !== current) return refuse('La note ouverte a changé.')
    await applyTemplate(editor, host.fill(source, nameOf(current)))
    return 'inserted'
  } catch {
    return refuse('Insertion du modèle impossible.')
  }
}
