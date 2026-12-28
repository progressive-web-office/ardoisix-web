// SPDX-License-Identifier: AGPL-3.0-or-later
import {attachmentMediaType} from '../ardoisix-shell/ardoisix-attachment-media.mjs'
import {openVault,rootId,setNewRootId} from './kdbx.ts'
import {encryptedModel} from './kdbx-notes.js'
import {createPortableDatabase, openPortableDatabase, PORTABLE_LIMIT, PortableError} from './portable.js'
import {clearBackup,readClearBackup,vaultName} from './vault-backup.js'
import {fold} from './fold.mjs'
import {afterChange,mergeSettings,readSettings,storedSettings} from './vault-settings.ts'

import {read,catalogue,openDatabase,legacyVaultId} from './vault-database.js'

// The keys of a clear vault record; `settings` holds its vault settings (WEB-020).
const CLEAR_KEYS=['records','assets','generation','sourceState','settings']

function clearModel(records,assets,sourceState,settings=readSettings(undefined)) {
  const model={
    records,assets,settings,
    create(path,source='') {
      const noteId=crypto.randomUUID()
      records.push({noteId,path,source,revision:crypto.randomUUID()})
      return noteId
    },
    rename(note,path,revision) {Object.assign(note,{path,revision})},
    update(note,source,revision) { Object.assign(note,{source,revision}) },
    encode() {
      const kept=storedSettings(model.settings)
      return {...(assets ? {records,assets,...(sourceState && {sourceState})} : {records}),...(kept && {settings:kept})}
    }
  }
  return model
}

// The notes edited last follow every edit, in the same write as the edit (WEB-020).
function remember(model,change) {model.settings=afterChange(model.settings,change)}

export async function connect() {
  const db=await openDatabase()
  const store=()=>db.transaction('notebook').objectStore('notebook')

  // Creation commits the descriptor AND the initial sealed/clear record together.
  // Subsequent writes compare and replace one vault's generation in a transaction.
  function commit(id, expected, data, descriptor, generation=crypto.randomUUID(), valid=()=>true) {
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
        if (!valid()) return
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
    let sourceTools, treeApi, imageIndex, imageFiles
    function releaseImages() {
      imageIndex?.dispose()
      imageIndex=imageFiles=undefined
    }
    function resolveAsset(note,reference,allowWindows) {
      if (!treeApi || !snapshot.assets) return undefined
      if (!imageIndex) {
        const prepared=treeApi.prepare(sourceTools.entriesOf(snapshot.records,snapshot.assets))
        if (!prepared.ok) return undefined
        imageIndex=prepared.index
        imageFiles=new Map(snapshot.assets.map(asset=>[asset.path,asset]))
      }
      const result=allowWindows && reference.includes('\\') ? imageIndex.resolveWindowsImage(note,reference) : imageIndex.resolve(note,reference)
      if (!result.ok) return undefined
      return imageFiles.get(result.value.path)
    }
    function image(note,reference) {
      const asset=resolveAsset(note,reference,true)
      if (!asset) return undefined
      const mediaType=sourceTools.imageType(asset.path)
      return mediaType ? {name:asset.path.split('/').pop(),mediaType,data:asset.bytes} : undefined
    }
    async function readAttachment(note,reference) {
      if (typeof reference!=='string' || typeof note!=='string' || !/\.(?:md|markdown)$/i.test(note) ||
          note.split('/').some(part=>part.startsWith('.')) || /%2f|%5c/i.test(reference.split(/[?#]/,1)[0])) return
      const asset=resolveAsset(note,reference,false)
      const mediaType=asset && attachmentMediaType(asset.path)
      if (!mediaType || asset.path.split('/').some(part=>part.startsWith('.')) ||
          asset.bytes.byteLength>16*1024*1024) return
      const generation=snapshotGeneration
      const row=await read(store().get(id))
      if (!generation || row?.generation!==generation || generation!==snapshotGeneration) return
      return {path:asset.path,mediaType,bytes:asset.bytes.slice()}
    }
    async function decode(row) {
      if (!row) throw new Error('Vault missing')
      if (!encrypted) {
        if (row.assets && !treeApi) {
          sourceTools=await import('./source-folder.js')
          treeApi=await sourceTools.sourceTree()
        }
        return clearModel(row.records,row.assets,row.sourceState,readSettings(row.settings))
      }
      const db=await openVault(row.bytes,password)
      if (!descriptor.credentialId) {
        const uuid=rootId(db)
        await rememberRoot(descriptor,uuid)
        descriptor={...descriptor,credentialId:uuid}
      }
      return encryptedModel(db)
    }
    let snapshot, snapshotGeneration
    if (create) {
      if (encrypted) {
        const db=imported?.db ?? await createPortableDatabase(descriptor.name,password)
        if (!imported) setNewRootId(db,descriptor.credentialId)
        descriptor={...descriptor,credentialId:rootId(db)}
        snapshot=encryptedModel(db)
      } else snapshot=clearModel([])
      const data=imported ? {bytes:imported.bytes} : await snapshot.encode()
      if (!await commit(id,undefined,data,descriptor)) throw new PortableError('name-taken')
    } else {
      const row=await read(store().get(id))
      snapshot=await decode(row)
      snapshotGeneration=row.generation
    }

    async function change(edit,valid=()=>true) {
      const base=await read(store().get(id))
      const working=await decode(base)
      if (!valid()) return {kind:'refused'}
      const outcome=edit(working)
      if (outcome.kind==='exists') {releaseImages();snapshot=working;snapshotGeneration=base.generation}
      if (!['created','saved','renamed','deleted'].includes(outcome.kind)) return outcome
      if (working.assets) {
        const valid=treeApi.validate(sourceTools.entriesOf(working.records,working.assets))
        if (!valid.ok) return {kind:'invalid'}
        if (!sourceTools.fitsFolder(working.records,working.assets)) return {kind:'invalid'}
      }
      const data=await working.encode()
      if (encrypted && data.bytes.length>PORTABLE_LIMIT) throw new PortableError('file-too-large')
      const generation=crypto.randomUUID()
      if (!await commit(id,base.generation,data,undefined,generation,valid)) return {kind:'conflict'}
      releaseImages()
      snapshot=working
      snapshotGeneration=generation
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
        remember(model,{kind:'created',path})
        return {kind:'created',noteId,path,revision:model.records.at(-1).revision}
      })
    }
    return {
      descriptor,
      ...(treeApi && {image,releaseImages,readAttachment}),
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
          const from=note.path
          model.rename(note,path,revision)
          remember(model,{kind:'renamed',from,to:path})
          return {kind:'renamed',noteId,path,revision}
        })
      },
      createDocument,
      ...(!encrypted && {deleteDrawingFile({noteId,baseRevision},valid) {
        return change(model=>{
          const index=model.records.findIndex(note=>note.noteId===noteId)
          const drawing=model.records[index]
          if (!drawing || !/\.(svg|inkml)$/i.test(drawing.path)) return {kind:'refused'}
          if (drawing.revision!==baseRevision) return {kind:'conflict'}
          model.records.splice(index,1)
          remember(model,{kind:'deleted',path:drawing.path})
          return {kind:'deleted'}
        },valid)
      },createDrawingFile(path,source,origin) {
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
          remember(model,{kind:'saved',path:note.path})
          return {kind:'saved',revision}
        })
      },
      // The vault settings (WEB-020), kept with the notes: encrypted with an encrypted vault.
      settings:()=>({...snapshot.settings,recentNotes:[...snapshot.settings.recentNotes]}),
      saveSettings(patch) {
        return change(model=>{
          const next=mergeSettings(model.settings,patch)
          if (!next) return {kind:'invalid'}
          model.settings=next
          return {kind:'saved'}
        })
      }
    }
  }
  return {
    close:()=>db.close(),
    listVaults:()=>catalogue(store()),
    async transferInventory(id) {
      return (await import('./vault-transfer.js')).transferInventory(db,id)
    },
    async prepareTransfer(selection) {
      return (await import('./vault-transfer.js')).prepareTransfer(db,selection)
    },
    async backupVault(id) {
      const table=store()
      const [all,row]=await Promise.all([catalogue(table),read(table.get(id))])
      const descriptor=all.find(v=>v.id===id)
      if (!descriptor || !row) throw new Error('Vault missing')
      const sealed=descriptor.kind==='encrypted'
      if (sealed && (!(row.bytes instanceof Uint8Array || row.bytes instanceof ArrayBuffer) || !row.bytes.byteLength || Object.keys(row).some(k=>k!=='bytes' && k!=='generation'))) throw new Error('Unsupported encrypted record')
      if (!sealed && (!Array.isArray(row.records) || Object.keys(row).some(k=>!CLEAR_KEYS.includes(k))))
        throw new Error('Unsupported vault contents')
      const filename=descriptor.name.replace(/[\\/:*?"<>|]/g,'_')+(sealed?'.kdbx':'.ardoisix.json')
      const blob=sealed ? new Blob([row.bytes],{type:'application/octet-stream'}) : row.assets ? (await import('./source-folder.js')).folderBackup(descriptor.name,row.records,row.assets) : clearBackup(descriptor.name,row.records)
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
        if (!Array.isArray(current.records) || Object.keys(current).some(k=>!CLEAR_KEYS.includes(k)))
          throw new Error('Unsupported vault contents')
        const {records,assets}=await readClearBackup(blob)
        const previous=new Map(current.records.map(note=>[note.path,note]))
        for(const note of records) {
          const prior=previous.get(note.path)
          if (prior) {
            note.noteId=prior.noteId
            if (prior.source===note.source) note.revision=prior.revision
          }
        }
        // The vault settings stay: notes no longer in the vault are no longer offered.
        data={...(assets ? {records,assets} : {records}),...(current.settings && {settings:current.settings})}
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
    async importFolder(name,files,origin={type:'folder',name}) {
      const tools=await import('./source-folder.js')
      const data=await tools.prepareFolder(files)
      const descriptor={id:crypto.randomUUID(),kind:'clear',name:vaultName(name)}
      // An imported tree must also be exportable in full.
      tools.folderBackup(descriptor.name,data.records,data.assets)
      const generation=crypto.randomUUID()
      data.sourceState={origin,generation}
      if (!await commit(descriptor.id,undefined,data,descriptor,generation)) throw new PortableError('name-taken')
      return session(descriptor,'',false)
    },
    async prepareFolderRefresh(id,files,origin) {
      const current=await read(store().get(id))
      const {sameOrigin,compareTrees}=await import('./source-sync.js')
      if (!current?.assets || !sameOrigin(origin,current.sourceState?.origin)) throw Error('La source ne correspond pas à ce coffre.')
      if (current.generation!==current.sourceState.generation) throw Error('La copie locale a changé. Importez la source sous un autre nom pour conserver les deux versions.')
      const tools=await import('./source-folder.js')
      const data=await tools.prepareFolder(files)
      tools.folderBackup('Copie',data.records,data.assets)
      const changes=compareTrees(current,data)
      return {changes,async apply() {
        const generation=crypto.randomUUID()
        data.sourceState={origin,generation}
        if (current.settings) data.settings=current.settings
        return commit(id,current.generation,data,undefined,generation)
      }}
    },
    async restoreClear(file,alias) {
      const backup=await readClearBackup(file)
      const descriptor={id:crypto.randomUUID(),name:vaultName(alias?.trim() || backup.name),kind:'clear'}
      if (!await commit(descriptor.id,undefined,{records:backup.records,...(backup.assets && {assets:backup.assets})},descriptor)) throw new PortableError('name-taken')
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
