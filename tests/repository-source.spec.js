import {test,expect} from '@playwright/test'
for(const service of ['github.com','gitlab.com']) test('immutable source and conflict-safe refresh on '+service,async ({page})=>{
  await page.goto('./')
  const result=await page.evaluate(async service=>{
    const {readPublicRepository}=await import('/src/repository/public-repository.js')
    const {connect}=await import('/src/storage.js')
    const db=await connect()
    const commit='a'.repeat(40)
    const bytes=new TextEncoder().encode('abc')
    const sha='f2ba8f84ab5c1bce84a7b441cb1959cfc7093b7f'
    const path='Cours.md'
    const fetchFn=async(input,init)=>{
      const url=new URL(input)
      if (init.credentials!=='omit' || init.redirect!=='error') throw Error('unexpected request')
      const json=data=>new Response(JSON.stringify(data))
      if (url.pathname.includes('/commits/')) return json({id:commit,sha:commit})
      if (service==='github.com' && url.pathname.includes('/trees/'+commit)) return json({tree:[{type:'blob',mode:'100644',sha,path,size:bytes.length}],truncated:false})
      if (service==='gitlab.com' && url.pathname.endsWith('/tree') && url.searchParams.get('ref')===commit) return json([{type:'blob',mode:'100644',id:sha,path}])
      if (init.method==='HEAD' && url.searchParams.get('ref')===commit) return new Response(null,{headers:{'x-gitlab-blob-id':sha,'x-gitlab-size':'3'}})
      if (url.pathname.endsWith('/'+sha+'/raw') || url.pathname.endsWith('/'+commit+'/'+path)) return new Response(bytes,{headers:{'Content-Length':'23'}})
      throw Error('unpinned request')
    }
    const input=await readPublicRepository('https://'+service+'/group/project','main',{fetchFn})
    const origin={type:'git',...input.origin}
    const vault=await db.importFolder('Projet',input.files,origin)
    const id=vault.descriptor.id
    const next=[{path,file:new Blob(['Next'])}]
    const first=await db.prepareFolderRefresh(id,next,origin)
    const second=await db.prepareFolderRefresh(id,next,origin)
    const one=await first.apply(),two=await second.apply()
    const current=await db.unlock(id,'')
    const note=current.read(current.list()[0].noteId)
    await current.write({noteId:note.noteId,baseRevision:note.revision,source:'Local'})
    let refused=false
    try {await db.prepareFolderRefresh(id,next,origin)} catch {refused=true}
    db.close()
    return [first.changes,one,two,refused,note.source]
  },service)
  expect(result).toEqual([{added:0,modified:1,removed:0},true,false,true,'Next'])
})
