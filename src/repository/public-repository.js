// SPDX-License-Identifier: AGPL-3.0-or-later
import {bounded,createGitHubSnapshotTransport} from './ardoisix-github-snapshot.mjs'
import {prepareRepositorySnapshot} from './ardoisix-repository-snapshot.mjs'

const fileLimit=16*1024*1024
const treeLimit=32*1024*1024
const q=encodeURIComponent
const gitId=/^[a-f0-9]{40}$/
function gitLabTransport(fetchFn) {
  async function get(url,signal) {
    const response=await fetchFn(url,{credentials:'omit',cache:'no-store',redirect:'error',signal})
    if (!response.ok) throw Error('Lecture GitLab refusée ('+response.status+').')
    return response
  }
  async function json(url,signal) {
    return JSON.parse(new TextDecoder().decode(await bounded(await get(url,signal),2*1024*1024)))
  }
  const api=repo=>'https://gitlab.com/api/v4/projects/'+q(repo)+'/repository/'
  return {
    async resolveCommit(repo,branch,{signal}) {
      return (await json(api(repo)+'commits/'+q(branch),signal)).id
    },
    async tree(repo,commit,{signal}) {
      const entries=[]
      for(let page=1;page<=101;page++) {
        const batch=await json(api(repo)+'tree?recursive=true&per_page=100&page='+page+'&ref='+commit,signal)
        if (!Array.isArray(batch) || batch.length>100) throw Error('Arbre GitLab incomplet.')
        for(const row of batch) {
          if (entries.length>=10000 || !gitId.test(row.id)) throw Error('Arbre GitLab non pris en charge.')
          let size=0
          if (row.type==='blob' && row.mode==='100644') {
            const response=await fetchFn(api(repo)+'files/'+q(row.path)+'?ref='+commit,
              {method:'HEAD',credentials:'omit',cache:'no-store',redirect:'error',signal})
            const length=response.headers.get('x-gitlab-size')
            if (!response.ok || !/^\d+$/.test(length ?? '') || response.headers.get('x-gitlab-blob-id')!==row.id)
              throw Error('Impossible de vérifier le fichier GitLab.')
            size=Number(length)
          } else if (row.type!=='tree' || row.mode!=='040000') throw Error('Type de fichier Git non pris en charge.')
          entries.push({path:row.path,type:row.type,mode:row.mode,sha:row.id,size})
        }
        if (batch.length<100) return {entries,truncated:false}
      }
      throw Error('Arbre GitLab trop grand.')
    },
    async blob(repo,_commit,_path,{expectedSha,expectedSize,signal}) {
      return bounded(await get(api(repo)+'blobs/'+expectedSha+'/raw',signal),expectedSize)
    }
  }
}
export async function readPublicRepository(raw,branch,{fetchFn=fetch,signal}={}) {
  const url=new URL(raw)
  if (url.protocol!=='https:' || !['github.com','gitlab.com'].includes(url.host) ||
      url.username || url.password || url.search || url.hash) throw Error('Choisissez un dépôt HTTPS public GitHub ou GitLab.')
  const repository=url.pathname.replace(/^\//,'').replace(/\/$/,'').replace(/\.git$/,'')
  if (url.host==='github.com' && repository.split('/').length!==2) throw Error('Adresse du dépôt GitHub invalide.')
  const transport=url.host==='github.com' ? createGitHubSnapshotTransport({fetchFn}) : gitLabTransport(fetchFn)
  const snapshot=await prepareRepositorySnapshot({transport,repository,branch,signal,limits:{files:10000,fileBytes:fileLimit,totalBytes:treeLimit}})
  if (snapshot.files.some(f=>f.executable)) throw Error('Le dépôt contient des fichiers exécutables dont le mode ne peut pas être conservé.')
  return {origin:{url:url.origin+'/'+repository,branch,commit:snapshot.source.commit},
    files:snapshot.files.map(f=>({path:f.path,file:new Blob([f.bytes])}))}
}
