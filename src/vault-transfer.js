// SPDX-License-Identifier: AGPL-3.0-or-later
import {catalogue,read} from './vault-database.js'
import {entriesOf,fitsFolder,sourceTree} from './source-folder.js'

async function readClearVaults(table,ids) {
  const available=await catalogue(table)
  if (!ids.every(id=>available.some(vault=>vault.id===id && vault.kind==='clear'))) return []
  const rows=await Promise.all(ids.map(id=>read(table.get(id))))
  return rows.every(row=>row && typeof row.generation==='string' && Array.isArray(row.records)) ? rows : []
}

export async function transferInventory(database,id) {
  const table=database.transaction('notebook').objectStore('notebook')
  const [row]=await readClearVaults(table,[id])
  if (!row) return {kind:'unsupported'}
  return {kind:'inventory',generation:row.generation,paths:entriesOf(row.records,row.assets ?? []).map(file=>file.path)}
}

export async function prepareTransfer(database,{from,to,sourceGeneration,paths,mode}) {
  if (from===to || !['copy','move'].includes(mode) || !Array.isArray(paths) || !paths.length || paths.length>10000)
    return {kind:'refused'}
  const selected=new Set(paths)
  if (selected.size!==paths.length) return {kind:'refused'}
  const table=database.transaction('notebook').objectStore('notebook')
  const [source,target]=await readClearVaults(table,[from,to])
  if (!target) return {kind:'unsupported'}
  if (source.generation!==sourceGeneration) return {kind:'conflict'}
  const notes=source.records.filter(file=>selected.has(file.path))
  const files=(source.assets ?? []).filter(file=>selected.has(file.path))
  if (notes.length+files.length!==selected.size) return {kind:'refused'}
  const records=[...target.records,...notes.map(({path,source})=>({path,source,noteId:crypto.randomUUID(),revision:crypto.randomUUID()}))]
  const assets=[...(target.assets ?? []),...files]
  const tree=await sourceTree()
  const check=tree.validate(entriesOf(records,assets))
  if (!check.ok) return {kind:check.error==='too_large'?'too-large':'collision'}
  if (!fitsFolder(records,assets)) return {kind:'too-large'}
  const destinationGeneration=target.generation
  let used=false
  return {kind:'prepared',count:selected.size,async apply() {
    if (used) return {kind:'refused'}
    used=true
    const tx=database.transaction('notebook','readwrite')
    const table=tx.objectStore('notebook')
    const done=new Promise((resolve,reject)=>{
      tx.oncomplete=resolve
      tx.onabort=()=>reject(tx.error ?? Error('Copie interrompue.'))
    })
    async function save() {
      const [current,destination]=await readClearVaults(table,[from,to])
      if (current?.generation!==sourceGeneration || destination?.generation!==destinationGeneration) return {kind:'conflict'}
      const generation=crypto.randomUUID()
      table.put({...destination,records,assets,generation},to)
      return {kind:mode==='move'?'copied-source-retained':'copied',generation}
    }
    const [receipt]=await Promise.all([save(),done])
    return receipt
  }}
}
