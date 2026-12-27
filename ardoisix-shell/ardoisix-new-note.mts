// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// Template of new notes: a note of the vault, chosen in the settings, whose text starts
// every note created from the interface. A wrapper over the notebook host; the filling of
// the template's fields is given to it.

/** What the wrapper uses of a notebook host; anything else passes through unchanged. */
export interface NewNoteHost {
  list(): Promise<ReadonlyArray<{noteId: string, path: string}>> | ReadonlyArray<{noteId: string, path: string}>
  read(noteId: string): Promise<unknown> | unknown
  write(update: {noteId: string, baseRevision: unknown, source: string}): Promise<unknown> | unknown
  create?(title: string): Promise<unknown> | unknown
  createAt?(path: string): Promise<unknown> | unknown
}

export interface NewNoteOptions {
  /** The path of the template note, or '' for none. */
  template(): string
  /** The folder of the notes of the new note button, '' for the root. */
  folder?(): string
  /** The template `source` with its fields filled for a note named `title`. */
  fill(source: string, title: string): string
}

interface Opened { kind: 'opened', path?: string, source: string, revision: unknown }
interface Created { kind: 'created', noteId: string, path?: string, revision?: unknown }

const nameOf = (path: string): string => path.split('/').at(-1)?.replace(/\.(md|markdown)$/i, '') ?? ''
const isOpened = (value: unknown): value is Opened =>
  (value as Opened | null)?.kind === 'opened' && typeof (value as Opened).source === 'string'
const isCreated = (value: unknown): value is Created =>
  (value as Created | null)?.kind === 'created' && typeof (value as Created).noteId === 'string'

/**
 * A host whose created notes start with the template named by `template()`. A failure
 * keeps the new note empty: creating never fails because of its template.
 */
export function withNewNoteTemplate<Host extends NewNoteHost>(host: Host, {template, folder = () => '', fill}: NewNoteOptions): Host {
  async function filled(result: unknown): Promise<unknown> {
    const path = template()
    if (!isCreated(result) || !path) return result
    if (result.path?.toLowerCase() === path.toLowerCase()) return result
    try {
      const source = (await host.list()).find(note => note.path.toLowerCase() === path.toLowerCase())
      const model = source && await host.read(source.noteId)
      const created = await host.read(result.noteId)
      if (!isOpened(model) || !isOpened(created) || created.source !== '') return result
      const saved = await host.write({noteId: result.noteId, baseRevision: created.revision,
        source: fill(model.source, nameOf(result.path ?? created.path ?? ''))}) as {kind?: string, revision?: unknown} | null
      return saved?.kind === 'saved' ? {...result, revision: saved.revision} : result
    } catch {
      return result
    }
  }
  const create = host.create, createAt = host.createAt
  return {
    ...host,
    ...(create ? {create: async (title: string) => {
      // The new note button goes to the folder chosen for new notes, if any.
      const into = String(folder() ?? '').split('/').map(part => part.trim()).filter(Boolean).join('/')
      return filled(await (into && createAt ? createAt.call(host, `${into}/${String(title).trim()}.md`) : create.call(host, title)))
    }} : {}),
    ...(createAt ? {createAt: async (path: string) => filled(await createAt.call(host, path))} : {}),
  } as Host
}
