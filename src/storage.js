// SPDX-License-Identifier: AGPL-3.0-or-later
import {openVault,rootId,setNewRootId} from './kdbx.ts'
import {encryptedModel} from './kdbx-notes.js'
import {createPortableDatabase, openPortableDatabase, PORTABLE_LIMIT, PortableError} from './portable.js'
import {clearBackup,readClearBackup,vaultName} from './vault-backup.js'
import {fold} from './fold.mjs'

import {read,catalogue,openDatabase,legacyVaultId} from './vault-database.js'

function clearModel(records) {
  return {
    records,
    create(path,source='') {
      const noteId=crypto.randomUUID()
      records.push({noteId,path,source,revision:crypto.randomUUID()})
      return noteId
    },
    rename(note,path,revision) {Object.assign(note,{path,revision})},
    update(note,source,revision) { Object.assign(note,{source,revision}) },
    encode() {return {records}}
  }
}

export async function connect() {
  const db=await openDatabase()
  const store=()=>db.transaction('notebook').objectStore('notebook')

  // Creation commits the descriptor AND the initial sealed/clear record together.
  // Subsequent writes compare and replace one vault's generation in a transaction.
  function commit(id, expected, data, descriptor, generation=crypto.randomUUID()) {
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
        if ((!descriptor && !current) || current?.generation!==expected) {
          if (descriptor) tx.abort()
          return
        }
        table.put({...data,generation},id)
        wrote=true
      }
      apply().catch(()=>{try {tx.abort()} catch { /* transaction already aborted */ }})
    })
  }

  // Older catalogues only know the storage key. Learn the root UUID after
  // a successful unlock without rewriting the encrypted file.
  async function rememberRoot(descriptor, uuid) {
    const tx=db.transaction('notebook','readwrite')
    const table=tx.objectStore('notebook')
    const done=new Promise((resolve,reject)=>{
      tx.oncomplete=resolve
      tx.onabort=()=>reject(tx.error)
    })
    const all=await catalogue(table)
    table.put(all.map(v=>v.id===descriptor.id ? {...v,credentialId:uuid} : v),'catalogue')
    await done
  }

  // Pin the identity and generation that the user is about to confirm. A save
  // from another tab invalidates the prompt, including for a still-locked KDBX.
  async function prepareVaultRemoval(id) {
    const table=store()
    const [all,row]=await Promise.all([catalogue(table),read(table.get(id))])
    const selected=all.find(vault=>vault.id===id)
    if (!selected || !row) return null
    const generation=row.generation
    return {
      name:selected.name,
      async rename(value) {
        const name=vaultName(value)
        const tx=db.transaction('notebook','readwrite')
        const table=tx.objectStore('notebook')
        const complete=new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error)})
        const [all,current]=await Promise.all([catalogue(table),read(table.get(id))])
        const matches=current?.generation===generation && all.some(v=>v.id===id && v.name===selected.name)
        const available=!all.some(v=>v.id!==id && v.name.toLocaleLowerCase()===name.toLocaleLowerCase())
        if (matches && available) {
          table.put(all.map(v=>v.id===id ? {...v,name} : v),'catalogue')
          table.put({...current,generation:crypto.randomUUID()},id)
        }
        await complete
        return matches && available
      },
      async confirm(name) {
        if (typeof name!=='string' || name.normalize('NFC')!==selected.name) return false
        const tx=db.transaction('notebook','readwrite')
        const records=tx.objectStore('notebook')
        const complete=new Promise((resolve,reject)=>{
          tx.oncomplete=resolve
          tx.onabort=()=>reject(tx.error ?? new Error('Vault removal aborted'))
        })
        async function remove() {
          const [current,record]=await Promise.all([catalogue(records),read(records.get(id))])
          if (!record || record.generation!==generation ||
              !current.some(vault=>vault.id===id && vault.name===selected.name)) return false
          records.delete(id)
          records.delete('sync:'+id)
          records.put(current.filter(vault=>vault.id!==id),'catalogue')
          return true
        }
        const [removed]=await Promise.all([remove(),complete])
        return removed
      }
    }
  }

  async function session(descriptor, password, create, imported) {
    const {id,kind}=descriptor
    const encrypted=kind==='encrypted'
    async function decode(row) {
      if (!row) throw new Error('Vault missing')
      if (!encrypted) return clearModel(row.records)
      const db=await openVault(row.bytes,password)
      if (!descriptor.credentialId) {
        const uuid=rootId(db)
        await rememberRoot(descriptor,uuid)
        descriptor={...descriptor,credentialId:uuid}
      }
      return encryptedModel(db)
    }
    let snapshot
    if (create) {
      if (encrypted) {
        const db=imported?.db ?? await createPortableDatabase(descriptor.name,password)
        if (!imported) setNewRootId(db,descriptor.credentialId)
        descriptor={...descriptor,credentialId:rootId(db)}
        snapshot=encryptedModel(db)
      } else snapshot=clearModel([])
      const data=imported ? {bytes:imported.bytes} : await snapshot.encode()
      if (!await commit(id,undefined,data,descriptor)) throw new PortableError('name-taken')
    } else snapshot=await decode(await read(store().get(id)))

    async function change(edit) {
      const base=await read(store().get(id))
      const working=await decode(base)
      const outcome=edit(working)
      if (outcome.kind==='exists') snapshot=working
      if (!['created','saved','renamed'].includes(outcome.kind)) return outcome
      const data=await working.encode()
      if (encrypted && data.bytes.length>PORTABLE_LIMIT) throw new PortableError('file-too-large')
      if (!await commit(id,base.generation,data)) return {kind:'conflict'}
      snapshot=working
      return outcome
    }
    function createDocument(path,source,origin) {
      if (typeof path!=='string' || path.length>1024 || path!==path.normalize('NFC') ||
          path.split('/').some(part=>!part.trim() || part==='.' || part==='..' || /[\\\p{Cc}]/u.test(part)) ||
          !(encrypted ? /\.md$/ : /\.(md|base|canvas|svg|inkml)$/).test(path) || typeof source!=='string' || source.length>PORTABLE_LIMIT)
        return {kind:'invalid'}
      return change(model=>{
        if (origin && !model.records.some(note=>note.noteId===origin.noteId && note.revision===origin.baseRevision)) return {kind:'conflict'}
        const target=path.toLowerCase()
        for (const note of model.records) {
          const other=note.path.toLowerCase()
          if (other===target) return {kind:'exists'}
          if (other.startsWith(target+'/') || target.startsWith(other+'/')) return {kind:'invalid'}
        }
        const noteId=model.create(path,source)
        return {kind:'created',noteId,path,revision:model.records.at(-1).revision}
      })
    }
    return {
      descriptor,
      async exportEncrypted() {
        if (!encrypted) throw new PortableError('unsupported-profile')
        const row=await read(store().get(id))
        await openPortableDatabase(row.bytes,password)
        return row.bytes
      },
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
        return createDocument(name+'.md','')
      },
      renameNote({noteId,baseRevision,name}) {
        if (typeof name !== 'string' || !name.trim()) return {kind:'invalid'}
        return change(model=>{
          const note=model.records.find(record=>record.noteId===noteId)
          if (!note || !/\.md$/i.test(note.path)) return {kind:'refused'}
          if (note.revision!==baseRevision) return {kind:'conflict'}
          const base=name.includes('/') ? name.replace(/^\//,'') : note.path.slice(0,note.path.lastIndexOf('/')+1)+name
          const parts=base.normalize('NFC').split('/')
          if (parts.some(part=>!part.trim() || part!==part.trim() || part==='.' || part==='..' || /[\\\p{Cc}]/u.test(part))) return {kind:'invalid'}
          const path=parts.join('/')+note.path.slice(-3)
          if (path.length>1024) return {kind:'invalid'}
          const target=path.toLowerCase()
          for (const other of model.records) {
            if (other.noteId===noteId) continue
            const key=other.path.normalize('NFC').toLowerCase()
            if (key===target) return {kind:'exists'}
            if (key.startsWith(target+'/') || target.startsWith(key+'/')) return {kind:'invalid'}
          }
          const revision=crypto.randomUUID()
          model.rename(note,path,revision)
          return {kind:'renamed',noteId,path,revision}
        })
      },
      createDocument,
      ...(!encrypted && {createDrawingFile(path,source,origin) {
        if (!origin?.noteId || !origin.baseRevision || !/\.(svg|inkml)$/.test(path) ||
            typeof source !== 'string' || new Blob([source]).size > 2*1024*1024) return {kind:'invalid'}
        return createDocument(path,source,origin)
      }}),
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
    close:()=>db.close(),
    listVaults:()=>catalogue(store()),
    async backupVault(id) {
      const table=store()
      const [all,row]=await Promise.all([catalogue(table),read(table.get(id))])
      const descriptor=all.find(v=>v.id===id)
      if (!descriptor || !row) throw new Error('Vault missing')
      const sealed=descriptor.kind==='encrypted'
      if (sealed && (!(row.bytes instanceof Uint8Array || row.bytes instanceof ArrayBuffer) || !row.bytes.byteLength || Object.keys(row).some(k=>k!=='bytes' && k!=='generation'))) throw new Error('Unsupported encrypted record')
      if (!sealed && (!Array.isArray(row.records) || Object.keys(row).some(k=>k!=='records' && k!=='generation')))
        throw new Error('Unsupported vault contents')
      const filename=descriptor.name.replace(/[\\/:*?"<>|]/g,'_')+(sealed?'.kdbx':'.ardoisix.json')
      const blob=sealed ? new Blob([row.bytes],{type:'application/octet-stream'}) : clearBackup(descriptor.name,row.records)
      return {filename,blob,generation:row.generation}
    },
    async replaceFromBackup(id,expected,blob,password) {
      const table=store()
      const [all,current]=await Promise.all([catalogue(table),read(table.get(id))])
      const descriptor=all.find(v=>v.id===id)
      if (!descriptor || !current || current.generation!==expected) return null
      let data
      if (descriptor.kind==='encrypted') {
        if (blob.size>PORTABLE_LIMIT) throw new PortableError('file-too-large')
        const bytes=new Uint8Array(await blob.arrayBuffer())
        const incoming=await openPortableDatabase(bytes,password)
        const existing=await openPortableDatabase(current.bytes,password)
        if (rootId(existing)!==rootId(incoming)) throw new PortableError('unsupported-profile')
        data={bytes}
      } else {
        if (!Array.isArray(current.records) || Object.keys(current).some(k=>k!=='records' && k!=='generation'))
          throw new Error('Unsupported vault contents')
        const {records}=await readClearBackup(blob)
        const previous=new Map(current.records.map(note=>[note.path,note]))
        for(const note of records) {
          const prior=previous.get(note.path)
          if (prior) {
            note.noteId=prior.noteId
            if (prior.source===note.source) note.revision=prior.revision
          }
        }
        data={records}
      }
      const generation=crypto.randomUUID()
      return await commit(id,expected,data,undefined,generation) ? generation : null
    },
    async syncBase(id,target) {
      const state=await read(store().get('sync:'+id))
      return state?.find(item=>item.target===target)
    },
    async recordSync(id,target,generation,digest,handle) {
      const tx=db.transaction('notebook','readwrite')
      const table=tx.objectStore('notebook')
      const done=new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error)})
      const [row,state]=await Promise.all([read(table.get(id)),read(table.get('sync:'+id))])
      // A newer local edit still descends from the acknowledged generation.
      if(row) table.put([...(state??[]).filter(item=>item.target!==target),{target,generation,digest,handle}],'sync:'+id)
      await done
    },
    async restoreClear(file,alias) {
      const backup=await readClearBackup(file)
      const descriptor={id:crypto.randomUUID(),name:vaultName(alias?.trim() || backup.name),kind:'clear'}
      if (!await commit(descriptor.id,undefined,{records:backup.records},descriptor)) throw new PortableError('name-taken')
      return session(descriptor,'',false)
    },
    prepareVaultRemoval,
    async createVault(name,kind,password,credentialId=crypto.randomUUID()) {
      name=name.trim().normalize('NFC')
      if (!name || name.length>100 || /\p{Cc}/u.test(name) || !['encrypted','clear'].includes(kind)) throw new Error('Invalid vault')
      if (kind==='encrypted' && (!password || password.length<10)) throw new Error('Password required')
      // Reserve the legacy key only for a pristine store. Never recycle it
      // after deletion: an older tab may still hold that vault's session.
      const first=kind==='encrypted' && !(await read(store().count()))
      const id=first ? legacyVaultId : crypto.randomUUID()
      return session(kind==='encrypted' ? {id,name,kind,credentialId} : {id,name,kind},password,true)
    },
    async importEncrypted(file,password,alias) {
      if (!file || file.size>PORTABLE_LIMIT) throw new PortableError('invalid-file')
      const bytes=new Uint8Array(await file.arrayBuffer())
      const db=await openPortableDatabase(bytes,password)
      const name=(alias?.trim() || db.meta.name).normalize('NFC')
      if (!name || name.length>100 || /\p{Cc}/u.test(name)) throw new PortableError('invalid-input')
      return session({id:crypto.randomUUID(),name,kind:'encrypted'},password,true,{db,bytes})
    },
    async unlock(id,password) {
      const descriptor=(await catalogue(store())).find(item=>item.id===id)
      if (!descriptor) throw new Error('Vault missing')
      return session(descriptor,password,false)
    }
  }
}
