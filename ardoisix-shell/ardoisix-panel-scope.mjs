// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later

// A read-only, revocable boundary for the right panel. The caller still owns the
// vault and must enforce its generation at the storage boundary for every write.
const kinds = new Set(['note','file','missing','attachment'])
const pathOk = path => typeof path === 'string' && path.length > 0 && path.length <= 4096 && !/[\u0000-\u001f]/.test(path)
const activeSafely = active => {try {return active() === true} catch {return false}}

function graphCopy(graph) {
  if (!graph || !Array.isArray(graph.nodes) || graph.nodes.length > 50000 || !Array.isArray(graph.edges) || graph.edges.length > 500000 || !Number.isSafeInteger(graph.skipped) || graph.skipped < 0) return null
  const nodes=[]
  for (const node of graph.nodes) {
    if (!node || !pathOk(node.path) || !kinds.has(node.kind) || (node.tags !== undefined && (!Array.isArray(node.tags) || node.tags.length > 1024 || node.tags.some(tag=>typeof tag !== 'string' || tag.length > 4096)))) return null
    nodes.push({path:node.path,kind:node.kind,...(node.tags ? {tags:[...node.tags]} : {})})
  }
  const edges=[]
  for (const edge of graph.edges) {
    if (!Array.isArray(edge) || edge.length !== 2 || edge.some(index=>!Number.isSafeInteger(index) || index < 0 || index >= nodes.length)) return null
    edges.push([...edge])
  }
  return {nodes,edges,skipped:graph.skipped}
}
function contextsCopy(value) {
  if (!Array.isArray(value) || value.length > 50000) return null
  const result=[]
  for (const item of value) {
    if (!pathOk(item?.path) || !Array.isArray(item.contexts) || item.contexts.length > 10000 || item.contexts.some(text=>typeof text !== 'string' || text.length > 16384)) return null
    result.push({path:item.path,contexts:[...item.contexts]})
  }
  return result
}

/** Each instance binds to one vault generation; never reuse it after revoke(). */
export function createPanelScope({graph,backlinks,current,open,clear=()=>{},isCurrent=()=>true}) {
  if (typeof current !== 'function' || typeof open !== 'function' || typeof clear !== 'function' || typeof isCurrent !== 'function') throw new TypeError('Invalid panel capabilities')
  let alive=true, revision=0
  const pending=new Set()
  const valid=()=>alive && activeSafely(isCurrent)
  const cancel=()=>{revision++;for(const request of pending)request.abort();pending.clear()}
  async function read(provider, args, copy, checkFocus) {
    if (!valid() || typeof provider !== 'function') return null
    let focused
    try { focused=current() } catch { return null }
    const generation=revision, request=new AbortController()
    pending.add(request)
    try {
      const answer=await provider(...args,{signal:request.signal})
      if (!valid() || request.signal.aborted || revision!==generation || (checkFocus && current()!==focused)) return null
      return copy(answer)
    } catch {return null} finally {pending.delete(request)}
  }
  return {
    graph:()=>read(graph,[{attachments:true}],graphCopy,true),
    backlinks:path=>pathOk(path) && valid() && current()===path ? read(backlinks,[path],contextsCopy,true) : Promise.resolve(null),
    open:path=>valid() && pathOk(path) ? open(path) : false,
    invalidate(){if(!alive)return;cancel();clear()},
    revoke(){if(!alive)return;alive=false;cancel();clear()},
  }
}
