// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later

import {RepositorySnapshotError} from './ardoisix-repository-snapshot.mjs'

const API='https://api.github.com'
const RAW='https://raw.githubusercontent.com'
const part=value=>encodeURIComponent(value)
const repoPath=repo=>repo.split('/').map(part).join('/')
const fail=code=>{throw new RepositorySnapshotError(code)}

// Read through a hard byte limit even when the response has no Content-Length.
export async function bounded(response, limit) {
  // The CORS response can expose the compressed Content-Length while hiding
  // Content-Encoding. The decoded stream is the quantity we limit and hash.
  if(!response.body)fail('invalid_response')
  const reader=response.body.getReader(), chunks=[]
  let length=0
  try {
    while(true) {
      const {done,value}=await reader.read();if(done)break
      length+=value.byteLength
      if(length>limit){await reader.cancel();fail('response_limit')}
      chunks.push(value)
    }
  } finally {reader.releaseLock()}
  const bytes=new Uint8Array(length);let offset=0
  for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength}
  return bytes
}

/** GitHub transport for explicit user-initiated read-only snapshots. */
export function createGitHubSnapshotTransport({fetchFn=globalThis.fetch,token=''}={}) {
  if(typeof fetchFn!=='function' || typeof token!=='string' || /[\r\n]/.test(token))fail('invalid_transport')
  const apiHeaders={accept:'application/vnd.github+json','x-github-api-version':'2022-11-28',...(token ? {authorization:`Bearer ${token}`} : {})}
  async function get(url, headers, signal, limit) {
    let response
    try {response=await fetchFn(url,{method:'GET',headers,signal,redirect:'error',credentials:'omit',cache:'no-store'})}
    catch {if(signal?.aborted)fail('cancelled');fail('network')}
    if(!response.ok)fail(response.status===401 || response.status===403 ? 'access_denied' : response.status===404 ? 'not_found' : 'network')
    try {return await bounded(response,limit)}
    catch(error) {if(error instanceof RepositorySnapshotError)throw error;if(signal?.aborted)fail('cancelled');fail('network')}
  }
  async function json(url, signal, limit=20*1024*1024) {
    try {return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await get(url,apiHeaders,signal,limit)))}
    catch(error) {if(error instanceof RepositorySnapshotError)throw error;fail('invalid_response')}
  }
  return {
    async resolveCommit(repo,branch,{signal}) {
      const data=await json(`${API}/repos/${repoPath(repo)}/commits/${part(branch)}`,signal,1024*1024)
      return data?.sha
    },
    async tree(repo,commit,{signal}) {
      const data=await json(`${API}/repos/${repoPath(repo)}/git/trees/${part(commit)}?recursive=1`,signal)
      return {entries:data?.tree,truncated:data?.truncated}
    },
    async blob(repo,commit,path,{expectedSha,expectedSize,signal}) {
      if(!token) return get(`${RAW}/${repoPath(repo)}/${part(commit)}/${path.split('/').map(part).join('/')}`,{},signal,expectedSize)
      const data=await json(`${API}/repos/${repoPath(repo)}/git/blobs/${part(expectedSha)}`,signal,Math.ceil(expectedSize*1.5)+16384)
      if(data?.encoding!=='base64' || typeof data.content!=='string' || data.sha!==expectedSha)fail('invalid_response')
      try {
        const binary=atob(data.content.replace(/\s/g,'')), bytes=new Uint8Array(binary.length)
        for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i)
        return bytes
      } catch {fail('invalid_response')}
    },
  }
}
