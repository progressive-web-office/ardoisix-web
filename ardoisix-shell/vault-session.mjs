// SPDX-FileCopyrightText: 2026 Progressive Web Office contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import {THEMES} from './ardoisix-themes.mjs'
const createDemoNotebook = () => { throw new Error('No demo notebook') }

const defaults=()=>({sort:'asc',autoReveal:true})
const nameKey=name=>name.normalize('NFC').toLowerCase()
function vault(id,name,host) {
  return {id,name,host,settings:defaults(),bookmarks:new Set(),pending:new Map()}
}

// The catalog supplies display paths. Verify read access again before disclosing a
// bookmark; hosts with statNote need not load the note body to answer this query.
async function confirmedPath(host,{noteId,path}) {
  const stat=host.statNote ? await host.statNote(noteId) : await host.read(noteId)
  if (stat?.noteId===noteId && ['stat','opened'].includes(stat.kind)) return stat.path ?? path
}

export function createVaultSession(initialHost=createDemoNotebook()) {
  let sequence=1, epoch=0, theme='system', style='slate', showWikiBrackets=false
  let active=vault('vault-1',globalThis.ardoisixVault?.name ?? 'Carnet de terrain',initialHost)
  const vaults=new Map([[active.id,active]])
  return {
    listVaults() {return [...vaults.values()].map(({id,name})=>({id,name}))},
    currentVault() {return active.id},
    host() {return active.host},
    createVault(name) {
      if (globalThis.ardoisixVault) return {ok:false}
      if (typeof name!=='string' || /[\u0000-\u001f]/.test(name)) return {ok:false}
      const title=name.trim().normalize('NFC')
      if (!title || title.length>120 || [...vaults.values()].some(v=>nameKey(v.name)===nameKey(title))) return {ok:false}
      const id='vault-'+ ++sequence
      vaults.set(id,vault(id,title,createDemoNotebook({}, {empty:true,idPrefix:id+'-note-'})))
      return {ok:true,id}
    },
    selectVault(id) {
      const next=vaults.get(id)
      if (!next) return {ok:false}
      if (next!==active) {active=next;epoch++}
      return {ok:true}
    },
    getSettings() {return {theme,style,showWikiBrackets,...active.settings}},
    configure(patch) {
      if (!patch || typeof patch!=='object' || Array.isArray(patch)) return {ok:false}
      for (const [key,value] of Object.entries(patch)) {
        if (key==='theme' && ['system','light','dark'].includes(value)) continue
        if (key==='style' && THEMES.some(theme=>theme.id===value)) continue
        if (key==='sort' && ['asc','desc'].includes(value)) continue
        if (['autoReveal','showWikiBrackets'].includes(key) && typeof value==='boolean') continue
        return {ok:false}
      }
      if (Object.hasOwn(patch,'showWikiBrackets')) showWikiBrackets=patch.showWikiBrackets
      if (Object.hasOwn(patch,'style')) style=patch.style
      if (Object.hasOwn(patch,'theme')) theme=patch.theme
      if (Object.hasOwn(patch,'sort')) active.settings.sort=patch.sort
      if (Object.hasOwn(patch,'autoReveal')) active.settings.autoReveal=patch.autoReveal
      return {ok:true}
    },
    async listBookmarks() {
      const owner=active, start=epoch
      if (!owner.bookmarks.size) return []
      try {
        const notes=await owner.host.list()
        const entries=[]
        for (const row of notes) {
          if (start!==epoch) return []
          if (!owner.bookmarks.has(row.noteId)) continue
          const path=await confirmedPath(owner.host,row)
          if (typeof path==='string') entries.push({noteId:row.noteId,path})
        }
        return start===epoch ? entries.filter(e=>owner.bookmarks.has(e.noteId)) : []
      } catch {return []}
    },
    async setBookmark(noteId,enabled) {
      if (typeof noteId!=='string' || typeof enabled!=='boolean') return {ok:false}
      const owner=active, start=epoch, request=Symbol()
      owner.pending.set(noteId,request)
      try {
        const catalog=await owner.host.list()
        const row=catalog.find(note=>note.noteId===noteId)
        if (start!==epoch || !row || !await confirmedPath(owner.host,row)) return {ok:false}
        if (start!==epoch || owner.pending.get(noteId)!==request) return {ok:false}
        if (enabled) owner.bookmarks.add(noteId)
        else owner.bookmarks.delete(noteId)
        return {ok:true}
      } catch {return {ok:false}}
      finally {if(owner.pending.get(noteId)===request) owner.pending.delete(noteId)}
    },
  }
}
