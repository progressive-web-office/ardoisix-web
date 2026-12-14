// SPDX-FileCopyrightText: 2026 Progressive Web Office contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import modules from './modules.js'

// Only the parent may download. This channel carries no note IDs, text or queries.
function requestModel(signal, progress) {
  signal.throwIfAborted()
  if (parent === window) throw Error('Open the notebook through its launcher')
  return new Promise((resolve,reject) => {
    const {port1,port2} = new MessageChannel()
    function finish(callback, result) {
      signal.removeEventListener('abort',cancel)
      port1.close()
      callback(result)
    }
    function cancel() {
      port1.postMessage({type:'cancel'})
      finish(resolve,null)
    }
    port1.onmessage = ({data}) => {
      switch (data?.type) {
        case 'progress': progress({done:data.received,total:data.total}); break
        case 'cancelled': finish(resolve,null); break
        case 'ready': finish(resolve,data); break
        default: finish(reject,Error('Model unavailable'))
      }
    }
    port1.onmessageerror = () => finish(reject,Error('Invalid model response'))
    signal.addEventListener('abort',cancel,{once:true})
    parent.postMessage({type:'atlas-model-request'},new URL(import.meta.url).origin,[port2])
  })
}

export function createLiveAtlas() {
  const life = new AbortController()
  const {signal} = life
  const workers = new Map()
  let core, enabling, queue=Promise.resolve()

  function worker(source) {
    signal.throwIfAborted()
    const url = URL.createObjectURL(new Blob([source],{type:'text/javascript'}))
    try {
      const instance = new Worker(url)
      workers.set(instance,url)
      return instance
    } catch (error) { URL.revokeObjectURL(url); throw error }
  }
  function stop() {
    core?.dispose()
    core = undefined
    for (const [w,url] of workers) {
      // The SDK starts owning its worker only after the init handshake.
      // Settle its pending init if the user cancels during that handshake.
      w.dispatchEvent(new Event('error'))
      w.terminate()
      URL.revokeObjectURL(url)
    }
    workers.clear()
  }
  async function enable(progress) {
    const files = await requestModel(signal,progress)
    if (!files) return false
    signal.throwIfAborted()
    progress('Vérification et ouverture du modèle sur cet appareil…')
    const [{createSemanticAtlas,MODELS}, {default:MemoryIDB}, embed, analysis, wasm, kernel] = await Promise.all([
      import(modules.atlas), import('./vendor/fake-indexeddb/esm/FDBFactory.js'),
      import(modules.embedWorker), import(modules.analysisWorker), import(modules.embedWasm), import(modules.engineWasm),
    ])
    signal.throwIfAborted()
    const spec = MODELS['granite-r2-q8_0']
    const atlas = createSemanticAtlas({
      folderKey:'notebook',spec,indexedDB:new MemoryIDB(),
      embedWasm:wasm.default, engineWasm:kernel.default,
      workers:{embed:()=>worker(embed.default),analysis:()=>worker(analysis.default)},
    })
    core=atlas
    try {
      await atlas.installModel({type:'files',files:['weights','tokenizer','config'].map(key=>({
        name:spec.assets[key].name,bytes:new Uint8Array(files[key]),
      }))})
      signal.throwIfAborted()
      if (!await atlas.loadModel()) throw Error('Model unavailable')
      signal.throwIfAborted()
      return true
    } catch (error) {
      atlas.dispose()
      stop()
      throw error
    }
  }

  // Updates, queries and deletions must observe the same acknowledged notebook
  // revision. In particular a slower, older update cannot reinsert a revoked ID.
  function indexed(notes, operation) {
    const run = queue.then(async()=>{
      signal.throwIfAborted()
      const atlas = core
      if (!atlas?.indexReady) throw Error('Model unavailable')
      const ids = new Set(notes.map(note=>note.id))
      const gone = atlas.indexedIds().filter(id=>!ids.has(id))
      if (gone.length) await atlas.remove(gone)
      const [{readMarkdown},{documentText}] = await Promise.all([import(modules.reader),import(modules.search)])
      const input = notes.map(({id,path,source})=>({
        id,title:path.split('/').pop().replace(/\.(md|markdown)$/i,''),text:documentText(readMarkdown(source)),
        aliases:[],folder:path.split('/').slice(0,-1).join('/'),tags:[],dates:{},properties:{},sections:[],linkSpans:[],
      }))
      await atlas.update(input,{signal})
      signal.throwIfAborted()
      return operation(atlas,input)
    })
    queue = run.catch(()=>{})
    return run
  }
  return {
    enable(progress=()=>{}) {
      if (core?.indexReady) return Promise.resolve(true)
      enabling ??= enable(progress).finally(()=>{enabling=undefined})
      return enabling
    },
    rank(notes,selected) {
      return indexed(notes,atlas=>atlas.indexedIds().includes(selected) ? atlas.related(selected,8) : [])
    },
    search(notes,text) {
      return indexed(notes,async atlas=>text.trim() ? (await atlas.scoreText(text)).hits : [])
    },
    map(notes) {
      return indexed(notes,async(atlas,input)=>{
        const [{define},{NoteVault},{MemoryProvider}] = await Promise.all([modules.atlas,modules.vault,modules.fs].map(url=>import(url)))
        const store = new MemoryProvider('atlas','Carnet',Object.fromEntries(notes.map(n=>[n.path,n.source])),false)
        const paths = new Map(notes.map(n=>[n.path,n.id]))
        const links = (await new NoteVault(store).links()).filter(e=>paths.has(e.from)&&paths.has(e.to))
          .map(e=>({from:paths.get(e.from),to:paths.get(e.to),kind:'link',count:1}))
        const result = await atlas.analyze({notes:input,links})
        signal.throwIfAborted()
        define()
        const element = document.createElement('sa-map')
        element.labels = {table:'Notes',legend:'Groupes',canvas:'Carte des notes',unstable:'Groupe incertain',
          shown:(shown,total)=>shown+' notes sur '+total,selected:label=>'Note sélectionnée : '+label}
        element.data = {
          points:input.filter(n=>result.notes.has(n.id)).map(n=>{
            const p=result.notes.get(n.id)
            return {id:n.id,label:n.title,group:p.cluster,x:p.x,y:p.y,size:p.centrality}
          }),
          groups:result.clusters.map(({id,name,stability})=>({id,name,stability})),
        }
        return {element,mode:result.mode==='meaning'?'semantic':'links'}
      })
    },
    dispose() { life.abort(); stop() },
  }
}
