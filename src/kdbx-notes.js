// SPDX-License-Identifier: AGPL-3.0-or-later
import {saveVault,protectedText} from './kdbx.ts'
import {kdbxSettings,storeKdbxSettings} from './vault-settings.ts'

// Edit entries on the loaded KDBX document so unrelated metadata stays with it.
export function entrySource(entry) {
  const value=entry.fields.get('Notes')
  return typeof value==='string' ? value : value?.getText()
}

export function encryptedModel(db) {
  const group=db.getDefaultGroup()
  const records=group.entries.map(entry=>({
    noteId:entry.uuid.id, path:entry.fields.get('Title'), source:entrySource(entry) ?? '',
    revision:entry.fields.get('Revision')
  }))
  // The vault settings (WEB-020) stay in the encrypted custom data of the file.
  const model={
    records,
    settings:kdbxSettings(db.meta.customData),
    create(path,source='') {
      const entry=db.createEntry(group)
      const revision=crypto.randomUUID()
      entry.fields.set('Title',path)
      entry.fields.set('Notes',protectedText(source))
      entry.fields.set('Revision',revision)
      records.push({noteId:entry.uuid.id,path,source,revision})
      return entry.uuid.id
    },
    rename(note,path,revision) {
      const entry=group.entries.find(e=>e.uuid.id===note.noteId)
      entry.fields.set('Title',path)
      entry.fields.set('Revision',revision)
      entry.times.update()
      Object.assign(note,{path,revision})
    },
    update(note,source,revision) {
      const entry=group.entries.find(e=>e.uuid.id===note.noteId)
      entry.fields.set('Notes',protectedText(source))
      entry.fields.set('Revision',revision)
      entry.times.update()
      Object.assign(note,{source,revision})
    },
    async encode() {
      storeKdbxSettings(db.meta.customData,model.settings)
      return {bytes:await saveVault(db)}
    }
  }
  return model
}
