// SPDX-License-Identifier: AGPL-3.0-or-later
/** The iframe cannot fetch. Query the public Rust engine in the owning window's worker. */
export function queryStoredBase(vault,definition,{view,path}={},signal) {
  const invalid = {kind:'invalid',message:'Définition ou taille de coffre non prise en charge.'}
  if (signal.aborted || typeof definition!=='string' || definition.length>65536) return invalid
  const files=vault.list().filter(file=>file.path.endsWith('.md'))
  if (files.length>256) return invalid
  let size=0
  const notes=[]
  for (const file of files) {
    const saved=vault.read(file.noteId)
    if (saved.kind!=='opened' || (size+=file.path.length+saved.source.length)>1024*1024) return invalid
    notes.push({path:file.path,source:saved.source})
  }
  return new Promise(resolve=>{
    const worker=new Worker(new URL('./base-worker.js',import.meta.url),{type:'module'})
    const stop=()=>finish(invalid)
    const timer=setTimeout(stop,15000)
    function finish(answer) {
      clearTimeout(timer);signal.removeEventListener('abort',stop);worker.terminate();resolve(answer)
    }
    signal.addEventListener('abort',stop,{once:true})
    worker.onerror=stop
    worker.onmessage=({data})=>finish(data.view ? {...data.view,kind:'view',skipped:0} : invalid)
    const now=new Date()
    worker.postMessage({definition,notes,view,path,now:now.getTime()-now.getTimezoneOffset()*60000,full:true})
  })
}
