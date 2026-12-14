// SPDX-License-Identifier: AGPL-3.0-or-later
import {newVault,openVault,saveVault,hasPortableHeader,WrongKeyError} from './kdbx.ts'
import {encryptedModel,entrySource} from './kdbx-notes.js'

export const PORTABLE_LIMIT = 16 * 1024 * 1024
const marker = 'Ardoisix.Profile'
export class PortableError extends Error {
  constructor(code) { super(code); this.name='PortableError'; this.code=code }
}
function requireValue(test,code) { if (!test) throw new PortableError(code) }
function checkAbort(signal) { requireValue(!signal?.aborted,'cancelled') }
const validName = name => typeof name==='string' && name.trim()===name && name.length>0 && name.length<=100 && !/\p{Cc}/u.test(name)
const validPath = path => typeof path==='string' && path.length<=1024 && path.endsWith('.md') &&
  path.split('/').every(part=>part.length && part!=='.' && part!=='..' && !/[\\\p{Cc}]/u.test(part))
const validSource = source => typeof source==='string' && source.length <= PORTABLE_LIMIT && !/[\uD800-\uDFFF]/u.test(source)

export async function createPortableDatabase(name,password) {
  requireValue(validName(name) && typeof password==='string' && password.length>=10,'invalid-input')
  const db=await newVault(name,password)
  db.header.compression=0
  db.meta.customData.set(marker,{value:'notes/1'})
  return db
}

export async function openPortableDatabase(bytes,password,{signal}={}) {
  checkAbort(signal)
  requireValue(bytes instanceof Uint8Array && bytes.length && bytes.length<=PORTABLE_LIMIT,'invalid-file')
  requireValue(typeof password==='string','invalid-input')
  const stable=bytes.slice()
  requireValue(hasPortableHeader(stable),'unsupported-profile')
  let db
  try { db=await openVault(stable,password) }
  catch (error) {
    checkAbort(signal)
    throw new PortableError(error instanceof WrongKeyError?'wrong-password':'invalid-file')
  }
  checkAbort(signal)
  const supported=test=>requireValue(test,'unsupported-profile')
  supported(db.meta.customData.get(marker)?.value==='notes/1' && validName(db.meta.name))
  supported(db.groups.length===1 && !db.binaries.getAll().length)
  const root=db.getDefaultGroup()
  supported(root.groups.every(g=>g.uuid.equals(db.meta.recycleBinUuid) && !g.groups.length && !g.entries.length))
  const paths=new Set(), ids=new Set()
  const standard=new Set(['Title','Notes','Revision','UserName','Password','URL'])
  for (const e of root.entries) {
    const path=e.fields.get('Title'), source=entrySource(e), revision=e.fields.get('Revision')
    supported(!e.uuid.empty && !ids.has(e.uuid.id) && validPath(path) && !paths.has(path))
    supported(validSource(source) && typeof revision==='string' && revision.length>0 && revision.length<=200)
    supported(!e.binaries.size && !e.history.length && !e.tags.length && !e.customData?.size &&
      [...e.fields.keys()].every(k=>standard.has(k)))
    for (const key of ['UserName','URL','Password']) {
      const field=e.fields.get(key)
      supported(field===undefined || field==='' || (typeof field==='object' && field?.getText?.()===''))
    }
    paths.add(path); ids.add(e.uuid.id)
  }
  return db
}

function documentSession(initialDb,originalBytes) {
  let db=initialDb, model=encryptedModel(db), busy=false
  initialDb=null
  const name=db.meta.name
  function ready() { requireValue(db!==null,'locked'); requireValue(!busy,'busy') }
  return {
    name,
    list() { ready(); return model.records.map(({noteId,path,revision})=>({noteId,path,revision})) },
    read(noteId) {
      ready()
      const note=model.records.find(e=>e.noteId===noteId)
      return note?{kind:'opened',...note}:{kind:'refused'}
    },
    create(path,source='') {
      ready()
      if (!validPath(path) || !validSource(source)) return {kind:'invalid'}
      if (model.records.some(n=>n.path===path)) return {kind:'exists'}
      const noteId=model.create(path,source)
      originalBytes=null
      return {kind:'created',noteId,path,revision:model.records.at(-1).revision}
    },
    write({noteId,baseRevision,source}) {
      ready()
      const record=model.records.find(n=>n.noteId===noteId)
      if (!record || !validSource(source)) return {kind:'refused'}
      if (record.revision!==baseRevision) return {kind:'conflict'}
      const revision=crypto.randomUUID()
      model.update(record,source,revision)
      originalBytes=null
      return {kind:'saved',revision}
    },
    async exportBytes({signal}={}) {
      ready(); checkAbort(signal); busy=true
      try {
        const bytes=originalBytes ?? await saveVault(db)
        checkAbort(signal); requireValue(db!==null,'locked')
        requireValue(bytes.length<=PORTABLE_LIMIT,'file-too-large')
        originalBytes=bytes
        return bytes.slice()
      } finally {busy=false}
    },
    lock() { db=null; model=null; originalBytes=null }
  }
}

export async function createPortableVault(name,password,{signal}={}) {
  checkAbort(signal)
  const db=await createPortableDatabase(name,password)
  checkAbort(signal)
  return documentSession(db)
}

export async function openPortableVault(bytes,password,options) {
  checkAbort(options?.signal)
  requireValue(bytes instanceof Uint8Array && bytes.length && bytes.length<=PORTABLE_LIMIT,'invalid-file')
  const original=bytes.slice()
  return documentSession(await openPortableDatabase(original,password,options),original)
}
