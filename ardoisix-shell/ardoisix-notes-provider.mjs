// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later

// A file storage over the notebook host, for the views of Progressive Web Office that
// read and write notes by path (the calendar of events). Only Markdown notes, bases and canvases exist:
// other files are refused. Every write goes through the host, which checks revisions;
// `changed` tells the notes interface to read its catalogue again.

const notFound = path => Object.assign(new Error(`NotFound: ${path}`), {name: 'FsError', code: 'NotFound', path})
const refused = (path, kind = 'failed') => Object.assign(new Error(`${kind}: ${path}`), {name: 'FsError', code: 'Permission', path})
const clean = path => String(path ?? '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '')
const isNote = path => /\.(md|markdown|base|canvas)$/i.test(path)

export function createNotesProvider({host, changed = async () => {}, label = 'Carnet'}) {
  const notes = async () => new Map((await host.list()).map(({path, noteId}) => [path, noteId]))
  const folders = async () => Array.from(await host.listFolders?.() ?? [])
  const opened = async (path, catalogue) => {
    const noteId = (catalogue ?? await notes()).get(path)
    if (!noteId) throw notFound(path)
    const note = await host.read(noteId)
    if (note?.kind !== 'opened' || typeof note.source !== 'string') throw notFound(path)
    return note
  }

  return {
    id: 'ardoisix:notebook',
    label,
    capabilities: {write: true, remove: typeof host.deleteNote === 'function', persistentAccess: true},

    /** Entries of a folder, folders first then by name. */
    async list(path) {
      const dir = clean(path)
      const prefix = dir ? `${dir}/` : ''
      const [paths, dirs] = await Promise.all([notes(), folders()])
      const children = new Map()
      const add = (full, kind) => {
        if (!full.startsWith(prefix)) return
        const rest = full.slice(prefix.length)
        if (!rest) return
        const slash = rest.indexOf('/')
        const name = slash < 0 ? rest : rest.slice(0, slash)
        const entryKind = slash < 0 ? kind : 'directory'
        if (!children.has(name) || entryKind === 'directory') children.set(name, {name, path: prefix + name, kind: entryKind})
      }
      for (const full of paths.keys()) add(full, 'file')
      for (const full of dirs) add(clean(full), 'directory')
      if (dir && !children.size && !dirs.some(d => clean(d) === dir)) throw notFound(dir)
      return [...children.values()].sort((a, b) =>
        a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === 'directory' ? -1 : 1)
    },

    async read(path) {
      const note = await opened(clean(path))
      return new Blob([note.source], {type: 'text/markdown'})
    },

    /** Write a note, created first (with its folders) when there is none. */
    async write(path, data) {
      const target = clean(path)
      if (!isNote(target)) throw refused(target, 'not-a-note')
      const source = await data.text()
      const catalogue = await notes()
      let note
      if (catalogue.has(target)) {
        note = await opened(target, catalogue)
      } else {
        if (typeof host.createDocument==='function') {
          const result=await host.createDocument(target,source)
          if (result?.kind!=='created') throw refused(target,result?.kind)
          await changed()
          return
        }
        const created = await host.createAt(target)
        if (created?.kind !== 'created' || typeof created.noteId !== 'string') throw refused(target, created?.kind)
        note = await host.read(created.noteId)
        if (note?.kind !== 'opened') throw refused(target)
      }
      const saved = await host.write({noteId: note.noteId, baseRevision: note.revision, source})
      await changed()
      if (saved?.kind !== 'saved') throw refused(target, saved?.kind)
    },

    async mkdir(path) {
      const target = clean(path)
      if (!target || (await folders()).some(d => clean(d) === target)) return
      if (typeof host.createFolder !== 'function') throw refused(target)
      const result = await host.createFolder(target)
      if (!['created', 'exists'].includes(result?.kind)) throw refused(target, result?.kind)
      await changed()
    },

    async move(from, to) {
      if (!this.capabilities.remove) throw refused(clean(from))
      const source = await this.read(from)
      if ((await notes()).has(clean(to))) throw refused(clean(to), 'exists')
      await this.write(to, source)
      await this.remove(from)
    },

    async remove(path) {
      const note = await opened(clean(path))
      if (typeof host.deleteNote !== 'function') throw refused(clean(path))
      const result = await host.deleteNote({noteId: note.noteId, baseRevision: note.revision})
      await changed()
      if (result?.kind !== 'deleted') throw refused(clean(path), result?.kind)
    },
  }
}
