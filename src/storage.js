// SPDX-License-Identifier: AGPL-3.0-or-later
import {newVault, openVault, saveVault} from './kdbx.ts'
import {fold} from './fold.mjs'

const original = {id:'current', name:'Mon carnet', kind:'encrypted'}
const read = request => new Promise((resolve,reject) => {
  request.onsuccess = () => resolve(request.result)
  request.onerror = () => reject(request.error)
})

async function catalogue(store) {
  const [saved, legacy] = await Promise.all([read(store.get('catalogue')), read(store.getKey('current'))])
  return saved ?? (legacy ? [original] : [])
}

// Both backends expose the same note records in memory. Only the encrypted
// backend serialises a KDBX. Its on-disk fields also match the first web release.
function encryptedModel(db) {
  const group=db.getDefaultGroup()
  const records=group.entries.map(entry=>({
    noteId:entry.uuid.id, path:entry.fields.get('Title'), source:entry.fields.get('Notes') ?? '',
    revision:entry.fields.get('Revision')
  }))
  return {
    records,
    create(path) {
      const entry=db.createEntry(group)
      const revision=crypto.randomUUID()
      entry.fields.set('Title',path)
      entry.fields.set('Revision',revision)
      records.push({noteId:entry.uuid.id,path,source:'',revision})
      return entry.uuid.id
    },
    update(note,source,revision) {
      const entry=group.entries.find(e=>e.uuid.id===note.noteId)
      entry.fields.set('Notes',source)
      entry.fields.set('Revision',revision)
      entry.times.update()
      Object.assign(note,{source,revision})
    },
    async encode() {return {bytes:await saveVault(db)}}
  }
}

function clearModel(records) {
  return {
    records,
    create(path) {
      const noteId=crypto.randomUUID()
      records.push({noteId,path,source:'',revision:crypto.randomUUID()})
      return noteId
    },
    update(note,source,revision) { Object.assign(note,{source,revision}) },
    encode() {return {records}}
  }
}

export async function connect() {
  const request=indexedDB.open('ardoisix-web-v1',1)
  request.onupgradeneeded=()=>request.result.createObjectStore('notebook')
  const db=await read(request)
  db.onversionchange=()=>db.close()
  const store=()=>db.transaction('notebook').objectStore('notebook')

  // Creation commits the descriptor AND the initial sealed/clear record together.
  // Subsequent writes compare and replace one vault's generation in a transaction.
  function commit(id, expected, data, descriptor) {
    return new Promise((resolve,reject)=>{
      const tx=db.transaction('notebook','readwrite')
      const table=tx.objectStore('notebook')
      let wrote=false
      tx.oncomplete=()=>resolve(wrote)
      tx.onabort=()=>reject(new Error('Storage write failed'))
      async function apply() {
        if (descriptor) {
          const all=await catalogue(table)
          if (all.some(v=>v.name.toLocaleLowerCase()===descriptor.name.toLocaleLowerCase())) return
          table.put([...all,descriptor],'catalogue')
        }
        const current=await read(table.get(id))
        if (current?.generation!==expected) {
          if (descriptor) tx.abort()
          return
        }
        table.put({...data,generation:crypto.randomUUID()},id)
        wrote=true
      }
      apply().catch(()=>{try {tx.abort()} catch { /* transaction already aborted */ }})
    })
  }

  async function session(descriptor, password, create) {
    const {id,kind}=descriptor
    const encrypted=kind==='encrypted'
    async function decode(row) {
      if (!row) throw new Error('Vault missing')
      return encrypted ? encryptedModel(await openVault(row.bytes,password)) : clearModel(row.records)
    }
    let snapshot
    if (create) {
      snapshot=encrypted ? encryptedModel(await newVault(descriptor.name,password)) : clearModel([])
      if (!await commit(id,undefined,await snapshot.encode(),descriptor)) throw new Error('Name taken')
    } else snapshot=await decode(await read(store().get(id)))

    async function change(edit) {
      const base=await read(store().get(id))
      const working=await decode(base)
      const outcome=edit(working)
      if (!['created','saved'].includes(outcome.kind)) return outcome
      if (!await commit(id,base.generation,await working.encode())) return {kind:'conflict'}
      snapshot=working
      return outcome
    }
    return {
      descriptor,
      list:()=>snapshot.records.map(({noteId,path})=>({noteId,path})),
      search(query,draft) {
        const words=fold(query.trim()).split(/\s+/).filter(Boolean)
        if (!words.length) return this.list()
        return snapshot.records.filter(note=>{
          const text=fold(note.path+' '+(draft(note.noteId) ?? note.source))
          return words.every(w=>text.includes(w))
        }).map(({noteId,path})=>({noteId,path}))
      },
      read(noteId) {
        const note=snapshot.records.find(n=>n.noteId===noteId)
        return note ? {kind:'opened',...note} : {kind:'refused'}
      },
      create(title) {
        const name=title.trim().normalize('NFC')
        if (!name || name.length>200 || /[/\\\p{Cc}]/u.test(name) || /^\.{1,2}$/.test(name)) return {kind:'invalid'}
        const path=name+'.md'
        return change(model=>model.records.some(n=>n.path===path)
          ? {kind:'exists'} : {kind:'created',noteId:model.create(path),path})
      },
      write({noteId,baseRevision,source}) {
        return change(model=>{
          const note=model.records.find(n=>n.noteId===noteId)
          if (!note) return {kind:'refused'}
          if (note.revision!==baseRevision) return {kind:'conflict'}
          const revision=crypto.randomUUID()
          model.update(note,source,revision)
          return {kind:'saved',revision}
        })
      }
    }
  }
  return {
    listVaults:()=>catalogue(store()),
    async createVault(name,kind,password) {
      name=name.trim().normalize('NFC')
      if (!name || name.length>100 || /\p{Cc}/u.test(name) || !['encrypted','clear'].includes(kind)) throw new Error('Invalid vault')
      if (kind==='encrypted' && (!password || password.length<10)) throw new Error('Password required')
      const first=kind==='encrypted' && !(await catalogue(store())).length
      const id=first ? original.id : crypto.randomUUID()
      return session({id,name,kind},password,true)
    },
    async unlock(id,password) {
      const descriptor=(await catalogue(store())).find(item=>item.id===id)
      if (!descriptor) throw new Error('Vault missing')
      return session(descriptor,password,false)
    }
  }
}
