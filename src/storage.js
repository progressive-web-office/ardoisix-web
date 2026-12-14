// SPDX-License-Identifier: AGPL-3.0-or-later
import {newVault, openVault, saveVault} from './kdbx.ts'

// The single record contains a KDBX file and an opaque generation. The generation
// comparison and replacement happen in the same IndexedDB write transaction.
export async function connect() {
  const db = await new Promise((resolve, reject) => {
    const req = indexedDB.open('ardoisix-web-v1', 1)
    req.onupgradeneeded = () => req.result.createObjectStore('notebook')
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  db.onversionchange = () => db.close()
  function record() {
    return new Promise((resolve, reject) => {
      const req = db.transaction('notebook').objectStore('notebook').get('current')
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
  }
  function replace(expected, bytes) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction('notebook', 'readwrite')
      const store = tx.objectStore('notebook')
      const req = store.get('current')
      let wrote = false
      req.onsuccess = () => {
        if (req.result?.generation !== expected) return
        try {
          store.put({generation: crypto.randomUUID(), bytes}, 'current')
          wrote = true
        } catch { tx.abort() }
      }
      tx.oncomplete = () => resolve(wrote)
      tx.onabort = () => reject(new Error('Storage write failed'))
    })
  }
  return {
    exists: async () => Boolean(await record()),
    async unlock(password, create) {
      const current = await record()
      if (create === Boolean(current)) throw new Error('Notebook state changed')
      let snapshot = create ? await newVault('Ardoisix', password) : await openVault(current.bytes, password)
      if (create && !await replace(undefined, await saveVault(snapshot))) throw new Error('Notebook already exists')
      function list() {
        return snapshot.getDefaultGroup().entries.map(e => ({noteId:e.uuid.id, path:e.fields.get('Title')}))
      }
      async function change(edit) {
        const base = await record()
        if (!base) return {kind:'refused'}
        const working = await openVault(base.bytes, password)
        const result = edit(working)
        if (!['created','saved'].includes(result.kind)) return result
        const bytes = await saveVault(working)
        if (!await replace(base.generation, bytes)) return {kind:'conflict'}
        snapshot = working
        return result
      }
      return {
        list,
        read(noteId) {
          const entry = snapshot.getDefaultGroup().entries.find(e => e.uuid.id === noteId)
          if (!entry) return {kind:'refused'}
          return {kind:'opened', noteId, source:entry.fields.get('Notes') ?? '', revision:entry.fields.get('Revision')}
        },
        create(title) {
          const name = title.trim().normalize('NFC')
          if (!name || name.length > 200 || /[/\\\p{Cc}]/u.test(name) || /^\.{1,2}$/.test(name)) return {kind:'invalid'}
          const path = name + '.md'
          return change(db => {
            const group = db.getDefaultGroup()
            if (group.entries.some(e => e.fields.get('Title') === path)) return {kind:'exists'}
            const entry = db.createEntry(group)
            entry.fields.set('Title', path)
            entry.fields.set('Revision', crypto.randomUUID())
            return {kind:'created', noteId:entry.uuid.id, path}
          })
        },
        write({noteId,baseRevision,source}) {
          return change(db => {
            const entry = db.getDefaultGroup().entries.find(e => e.uuid.id === noteId)
            if (!entry) return {kind:'refused'}
            if (entry.fields.get('Revision') !== baseRevision) return {kind:'conflict'}
            const revision = crypto.randomUUID()
            entry.fields.set('Notes',source)
            entry.fields.set('Revision',revision)
            entry.times.update()
            return {kind:'saved',revision}
          })
        }
      }
    }
  }
}
