// SPDX-License-Identifier: AGPL-3.0-or-later
const notesOnly='ardoisix/clear-backup/1'
const withDrawings='ardoisix/clear-backup/2'
export const backupLimit=64*1024*1024

export function vaultName(value) {
  const name=typeof value==='string' ? value.trim().normalize('NFC') : ''
  if (!name || name.length>100 || /\p{Cc}/u.test(name)) throw new Error('Invalid vault name')
  return name
}
export function clearBackup(name,records) {
  const files=records.map(({path,source})=>({path,source}))
  const format=files.some(file=>/\.(svg|inkml)$/.test(file.path)) ? withDrawings : notesOnly
  validateFiles(files,format)
  const blob=new Blob([JSON.stringify({format,name,files})],{type:'application/json'})
  if (blob.size>backupLimit) throw new Error('Backup too large')
  return blob
}

export async function readClearBackup(file) {
  if (!file || file.size>backupLimit) throw new Error('Backup too large')
  const data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer()))
  if (data?.format==='ardoisix/source-folder/1') {
    if (Object.keys(data).some(key=>!['format','name','files'].includes(key))) throw Error('Unsupported backup')
    const {decodeFolderBackup}=await import('./source-folder.js')
    return {name:vaultName(data.name),...await decodeFolderBackup(data.files)}
  }
  if (![notesOnly,withDrawings].includes(data?.format) || !Array.isArray(data.files) || data.files.length>10000 ||
      Object.keys(data).some(key=>!['format','name','files'].includes(key))) throw new Error('Unsupported backup')
  validateFiles(data.files,data.format)
  return {name:vaultName(data.name),records:data.files.map(({path,source})=>({path,source,noteId:crypto.randomUUID(),revision:crypto.randomUUID()}))}
}

function validateFiles(files,format) {
  const allowed=format===notesOnly ? /\.(md|base|canvas)$/ : /\.(md|base|canvas|svg|inkml)$/
  if(files.length>10000) throw new Error('Too many files')
  const used=new Set(), folders=new Set()
  for (const entry of files) {
    if (!entry || Object.keys(entry).some(k=>k!=='path' && k!=='source')) throw new Error('Unsupported file')
    const {path,source}=entry
    if (typeof path!=='string' || path.length>1024 || path!==path.normalize('NFC') ||
        !allowed.test(path) || typeof source!=='string') throw new Error('Invalid document')
    const parts=path.toLowerCase().split('/')
    if (parts.some(s=>!s.trim() || s==='.' || s==='..' || /[\\\p{Cc}]/u.test(s))) throw new Error('Invalid path')
    const key=parts.join('/')
    if (used.has(key)||folders.has(key)) throw new Error('Duplicate path')
    for(let i=1;i<parts.length;i++){
      const folder=parts.slice(0,i).join('/')
      if(used.has(folder)) throw new Error('Conflicting path')
      folders.add(folder)
    }
    used.add(key)
  }
}
