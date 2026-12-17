// SPDX-License-Identifier: AGPL-3.0-or-later
import {createSourceTree} from './source-tree/source-tree.mjs'
import wasmUrl from './source-tree/ardoisix_source_tree.wasm?url'

const sizeLimit=16*1024*1024
const treeLimit=32*1024*1024
const editable=/\.(md|base|canvas|svg|inkml)$/i
const rasterTypes={png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',gif:'image/gif',webp:'image/webp'}
let runtime
export async function sourceTree() {
  runtime ??= fetch(wasmUrl).then(async response=>{
    if (!response.ok) throw Error('Source-tree unavailable')
    return createSourceTree(await response.arrayBuffer())
  }).catch(error=>{runtime=undefined;throw error})
  return runtime
}
export function entriesOf(records,assets) {
  return [...records,...assets].map(({path})=>({kind:'file',path}))
}
export function imageType(path) {
  const extension=path.split('.').at(-1).toLowerCase()
  return Object.hasOwn(rasterTypes,extension) ? rasterTypes[extension] : undefined
}
export function fitsFolder(records,assets) {
  let total=0
  if (records.length+assets.length>10000) return false
  for (const file of [...records,...assets]) {
    const size=file.bytes?.length ?? new Blob([file.source]).size
    if (size>sizeLimit || (total+=size)>treeLimit) return false
  }
  // The exact JSON string cost matters for text with many control characters.
  // Reserve room for the format, the largest permitted vault name and commas.
  let encoded=2048
  for (const {path,source} of records) encoded+=new Blob([JSON.stringify({path,source})]).size+1
  for (const {path,bytes} of assets) encoded+=new Blob([JSON.stringify({path,base64:''})]).size+4*Math.ceil(bytes.length/3)+1
  if (encoded>64*1024*1024) return false
  return true
}
export async function prepareFolder(files) {
  if (!Array.isArray(files) || !files.length || files.length>10000) throw Error('Nombre de fichiers non pris en charge.')
  const tree=await sourceTree()
  const check=tree.validate(files.map(({path})=>({path,kind:'file'})))
  if (!check.ok) throw Error('Chemin ambigu ou non pris en charge.')
  let total=0
  for(const {file} of files) {
    if (!file || !Number.isSafeInteger(file.size) || file.size<0 || file.size>sizeLimit || (total+=file.size)>treeLimit)
      throw Error('Limite de 16 Mio par fichier ou de 32 Mio par coffre dépassée.')
  }
  const records=[],assets=[]
  for(const {path,file} of files) {
    const bytes=new Uint8Array(await file.arrayBuffer())
    if (bytes.length!==file.size) throw Error('Fichier modifié pendant la lecture.')
    if (editable.test(path)) {
      const source=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes)
      records.push({noteId:crypto.randomUUID(),path,source,revision:crypto.randomUUID()})
    } else assets.push({path,bytes})
  }
  return {records,assets}
}
export const folderFormat='ardoisix/source-folder/1'
export function folderBackup(name,records,assets) {
  const files=[...records.map(({path,source})=>({path,source})),...assets.map(({path,bytes})=>{
    let binary=''
    for(let i=0;i<bytes.length;i+=16384) binary+=String.fromCharCode(...bytes.subarray(i,i+16384))
    return {path,base64:btoa(binary)}
  })]
  const blob=new Blob([JSON.stringify({name,format:folderFormat,files})],{type:'application/json'})
  if (blob.size>64*1024*1024) throw Error('Sauvegarde supérieure à 64 Mio.')
  return blob
}
export async function decodeFolderBackup(files) {
  if (!Array.isArray(files) || files.length>10000) throw Error('Invalid folder archive')
  return prepareFolder(files.map(entry=>{
    if (!entry || typeof entry.path!=='string' || Object.keys(entry).length!==2) throw Error('Invalid file')
    const {path,source,base64}=entry
    if (editable.test(path) && typeof source==='string') return {path,file:new Blob([source])}
    if (!editable.test(path) && typeof base64==='string') {
      const binary=atob(base64)
      if (btoa(binary)!==base64) throw Error('Invalid file encoding')
      return {path,file:new Blob([Uint8Array.from(binary,ch=>ch.charCodeAt(0))])}
    }
    throw Error('Invalid file contents')
  }))
}
