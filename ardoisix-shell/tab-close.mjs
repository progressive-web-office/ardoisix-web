// SPDX-FileCopyrightText: 2026 Progressive Web Office contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** A bulk close may acknowledge writes, but releases no draft until the whole batch is ready. */
export async function prepareTabClosure(entries,kind,id) {
  if (!['one','others','all'].includes(kind)) return {ok:false,id,kind:'invalid'}
  const target=entries.find(tab=>tab.id===id)
  if (!target || (kind==='one' && target.pinned)) return {ok:false,id,kind:'unavailable'}
  const batch=entries.filter(tab=>{
    if (tab.pinned) return false
    if (kind==='one') return tab.id===id
    if (kind==='others') return tab.id!==id
    return true
  })
  for (const tab of batch) {
    const outcome=await tab.session.save()
    if (!['clean','saved'].includes(outcome.kind)) return {ok:false,id:tab.id,kind:outcome.kind}
  }
  for (const tab of batch) {
    const state=tab.session.state()
    if (state.dirty || state.pending) return {ok:false,id:tab.id,kind:'changed'}
  }
  return {ok:true,ids:batch.map(tab=>tab.id)}
}
