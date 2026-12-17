// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later

// A read-only staging boundary. It neither creates a vault nor contacts a server:
// the caller supplies the authorized repository transport and explicit limits.
export class RepositorySnapshotError extends Error {
  constructor(code, path) {super(code);this.code=code;if(path)this.path=path}
}
const fail=(code,path)=>{throw new RepositorySnapshotError(code,path)}
const sha1=/^[0-9a-f]{40}$/
const stopped=signal=>{if(signal?.aborted)fail('cancelled')}
const validPath=path=>typeof path==='string' && path.length>0 && path.length<=4096 && !path.startsWith('/') &&
  path.split('/').every(part=>part.length>0 && part!=='.' && part!=='..' && part.length<=255 && !/[\\\u0000-\u001f\u007f]/.test(part))
const positive=value=>Number.isSafeInteger(value) && value>0

async function gitBlobSha(bytes) {
  const head=new TextEncoder().encode(`blob ${bytes.byteLength}\0`), input=new Uint8Array(head.length+bytes.byteLength)
  input.set(head);input.set(bytes,head.length)
  const hash=await globalThis.crypto.subtle.digest('SHA-1',input)
  return [...new Uint8Array(hash)].map(byte=>byte.toString(16).padStart(2,'0')).join('')
}

/**
 * Stage every ordinary file below a repository directory from one immutable commit.
 * `transport` supplies resolveCommit(repo,branch,{signal}), tree(repo,commit,{signal})
 * -> {entries:[{path,type,mode,sha,size}],truncated}, and
 * blob(repo,commit,path,{expectedSha,expectedSize,signal})
 * -> Uint8Array. All bytes are verified against Git blob IDs. No destination is
 * touched; unsupported types, collisions, partial trees and limits reject the
 * entire snapshot. The caller must separately create and commit a local copy.
 */
export async function prepareRepositorySnapshot({transport,repository,branch,subdirectory='',limits,signal,onProgress=()=>{}}) {
  if (!transport || ['resolveCommit','tree','blob'].some(key=>typeof transport[key]!=='function') ||
      typeof repository!=='string' || !/^[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)+$/.test(repository) || repository.split('/').some(part=>part==='.' || part==='..') ||
      typeof branch!=='string' || !branch.trim() || branch.length>255 || /[\u0000-\u001f\u007f]/.test(branch) ||
      (subdirectory!=='' && !validPath(subdirectory)) || !limits || !positive(limits.files) ||
      !positive(limits.fileBytes) || !positive(limits.totalBytes) || typeof onProgress!=='function' || limits.files>100000 ||
      limits.fileBytes>512*1024*1024 || limits.totalBytes>512*1024*1024) fail('invalid_request')
  stopped(signal)
  const commit=await transport.resolveCommit(repository,branch,{signal});stopped(signal)
  if(typeof commit!=='string' || !sha1.test(commit))fail('invalid_commit')
  const tree=await transport.tree(repository,commit,{signal});stopped(signal)
  if(!tree || !Array.isArray(tree.entries) || tree.truncated!==false)fail('incomplete_tree')
  const prefix=subdirectory ? `${subdirectory}/` : ''
  const selected=[], seen=new Set()
  let total=0
  for(const entry of tree.entries) {
    if(!entry || typeof entry.path!=='string')fail('invalid_tree')
    if(prefix && !entry.path.startsWith(prefix))continue
    const name=prefix ? entry.path.slice(prefix.length) : entry.path
    if(!name)continue
    if(!validPath(name))fail('invalid_path',name)
    if(entry.type==='tree' && entry.mode==='040000')continue
    if(entry.type!=='blob' || !['100644','100755'].includes(entry.mode))fail('unsupported_entry',name)
    if(!sha1.test(entry.sha) || !Number.isSafeInteger(entry.size) || entry.size<0)fail('invalid_tree',name)
    if(entry.size>limits.fileBytes)fail('file_limit',name)
    const key=name.normalize('NFC').toLowerCase()
    if(seen.has(key))fail('path_collision',name)
    seen.add(key);total+=entry.size
    if(selected.length>=limits.files || total>limits.totalBytes)fail('snapshot_limit')
    selected.push({path:name,sourcePath:entry.path,sha:entry.sha,size:entry.size,mode:entry.mode})
  }
  if(prefix && !selected.length && !tree.entries.some(entry=>entry.path===subdirectory && entry.type==='tree'))fail('missing_directory',subdirectory)
  selected.sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0)
  const files=[]
  for(const entry of selected) {
    stopped(signal)
    const data=await transport.blob(repository,commit,entry.sourcePath,{expectedSha:entry.sha,expectedSize:entry.size,signal});stopped(signal)
    if(!(data instanceof Uint8Array) || data.byteLength!==entry.size)fail('invalid_blob',entry.path)
    if(await gitBlobSha(data)!==entry.sha)fail('invalid_blob',entry.path)
    if(data.length < 1024 && /^version https:\/\/git-lfs\.github\.com\/spec\/v1\r?\n/.test(new TextDecoder().decode(data)))fail('unsupported_lfs',entry.path)
    stopped(signal)
    files.push({path:entry.path,bytes:data.slice(),executable:entry.mode==='100755'})
    try {onProgress({completed:files.length,total:selected.length})} catch { /* a display cannot veto validation */ }
  }
  return {source:{repository,branch,commit,subdirectory},files,totalBytes:total}
}
