// SPDX-FileCopyrightText: 2026 Progressive Web Office contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import modules from './modules.js'
import {unlinkedContexts} from './browser-mentions.mjs'

// The tree is metadata only. An explicit host grant allows these commands to
// read acknowledged source. Each operation gets a new in-memory snapshot.
export async function notebookSnapshot(host, catalog, {signal} = {}) {
  const [{MemoryProvider}, {NoteVault}, {FolderIndex}] = await Promise.all(
    [modules.fs, modules.vault, modules.search].map(url => import(url)))
  const allowed = new Set(await host.listIndexable())
  const files = []
  for (const [path, id] of catalog) {
    signal?.throwIfAborted()
    if (!allowed.has(id)) continue
    const note = await host.read(id)
    signal?.throwIfAborted()
    if (note?.kind === 'opened' && note.noteId === id && typeof note.source === 'string') {
      files.push([path, note.source])
    }
  }
  const store = new MemoryProvider('lookup', 'Carnet', Object.fromEntries(files), false)
  const paths = files.map(([path]) => path)
  const vault = new NoteVault(store)
  return {
    async graph() {
      // The portable vault contains notes only. Report incomplete reads as unavailable.
      if (files.length !== allowed.size) return null
      // Each note with its tags, from the PWO note index (WEB-014).
      const tagsOf = await vault.tagsByNote()
      const nodes = paths.map(path => ({path,kind:'note',tags:tagsOf(path)}))
      const indices = new Map(paths.map((path,i) => [path,i]))
      const edges = []
      for (const {from,to} of await vault.links()) {
        if (indices.has(from) && indices.has(to)) edges.push([indices.get(from),indices.get(to)])
      }
      for (const [path,refs] of await vault.unresolved()) {
        const to = nodes.length
        nodes.push({path,kind:'missing'})
        for (const {from} of refs) if (indices.has(from)) edges.push([indices.get(from),to])
      }
      return {nodes,edges,skipped:0}
    },
    // The saved Markdown of every note, for the properties panel (WEB-019); null when some
    // could not be read.
    notes: () => files.length === allowed.size ? files.map(([path, source]) => ({path, source})) : null,
    resolve: (name, from) => vault.resolve(name, from),
    backlinks: path => vault.backlinks(path),
    async mentions(path) {
      if (files.length !== allowed.size || !paths.includes(path)) return null
      const title=path.split('/').pop().replace(/\.md$/i,'')
      const names=[title,...await vault.aliasesOf(path)]
      const found=[]
      for (const [from,text] of files) {
        signal?.throwIfAborted()
        if (from===path) continue
        const contexts=unlinkedContexts(text,names)
        if (contexts.length) found.push({path:from,contexts})
        if (found.length===500) break
      }
      return found
    },
    search: term => new FolderIndex(store, async () => undefined).search(term, paths),
  }
}

function resultButton(path, excerpt, open) {
  const button = document.createElement('button')
  button.type = 'button'
  const title = document.createElement('strong'), context = document.createElement('span')
  title.textContent = path.replace(/\.md$/i, '')
  context.textContent = excerpt
  button.append(title, context)
  button.onclick = open
  return button
}

export function mountDiscovery({host, catalog, openNote}) {
  const byId = id => document.getElementById(id)
  const snapshot = () => notebookSnapshot(host, catalog)
  const incoming = byId('backlinks')
  const dialog = byId('body-search'), query = byId('body-query'), results = byId('body-results')
  const enabled = typeof host.listIndexable === 'function'
  byId('incoming').hidden = byId('body-find').hidden = !enabled
  let backlinksRequest = 0, searchRequest = 0
  function clearSearch() {
    searchRequest++
    results.replaceChildren()
  }
  byId('body-find').onclick = () => {
    query.value = ''
    clearSearch()
    dialog.showModal()
    query.focus()
  }
  let cachedSnapshot = null, typing = 0
  query.oninput = globalThis.ardoisixVault ? () => {
    clearTimeout(typing)
    if (!query.value.trim()) return clearSearch()
    typing = setTimeout(() => byId('body-submit').click(), 150)
  } : clearSearch
  dialog.onclose = () => { clearSearch(); query.value = ''; if (globalThis.ardoisixVault) cachedSnapshot = null }
  byId('body-close').onclick = () => dialog.close()
  query.onkeydown = event => {
    if (event.key === 'Enter' && !event.isComposing) {
      event.preventDefault()
      byId('body-submit').click()
    }
  }
  byId('body-submit').onclick = async () => {
    const term = query.value.trim()
    if (globalThis.ardoisixVault && term) searchRequest++
    else clearSearch()
    if (!term) return
    const request = searchRequest
    if (!(globalThis.ardoisixVault && results.childElementCount)) results.textContent = 'Recherche en cours…'
    try {
      const hits = await (await (globalThis.ardoisixVault ? (cachedSnapshot ??= snapshot()) : snapshot())).search(term)
      if (request !== searchRequest || !dialog.open) return
      results.replaceChildren(...hits.map(hit => resultButton(hit.path, hit.snippets[0], () => {
        dialog.close()
        void openNote(hit.path)
      })))
      if (!hits.length) results.textContent = 'Aucun résultat.'
    } catch {
      if (globalThis.ardoisixVault) cachedSnapshot = null
      if (request === searchRequest) results.textContent = 'Recherche indisponible.'
    }
  }
  return {
    destroy() {backlinksRequest++;clearSearch()},
    linkSnapshot:globalThis.ardoisixVault?.resolveWiki ? async () => ({resolve: async (name, from) => globalThis.ardoisixVault.resolveWiki(name, from)})
      : enabled ? snapshot : null,
    resolve: async (target, from) => globalThis.ardoisixVault?.resolveWiki ? globalThis.ardoisixVault.resolveWiki(target, from)
      : enabled ? (await snapshot()).resolve(target, from) : undefined,
    async showBacklinks(path) {
      if (!enabled || !incoming.isConnected) return
      const request = ++backlinksRequest
      incoming.replaceChildren()
      try {
        const indexed = globalThis.ardoisixVault?.backlinks ? await globalThis.ardoisixVault.backlinks(path) : undefined
        if (indexed === null) throw new Error('unavailable')
        const links = indexed ? indexed.map(link => ({from: link.path, context: link.contexts.join(' … ')}))
          : await (await snapshot()).backlinks(path)
        if (request !== backlinksRequest) return
        incoming.replaceChildren(...links.map(link =>
          resultButton(link.from, link.context, () => void openNote(link.from))))
        if (!links.length) incoming.textContent = 'Aucun lien entrant.'
      } catch {
        if (request === backlinksRequest) incoming.textContent = 'Liens entrants indisponibles.'
      }
    },
  }
}
