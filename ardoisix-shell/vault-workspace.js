// SPDX-FileCopyrightText: 2026 Progressive Web Office contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import {createVaultSession} from './vault-session.mjs'

// A workspace is bound to exactly one host. Never redirect an outstanding read or
// write to a new host when the user changes vaults.
export async function mountVaults(initialHost,mount) {
  const vaults=createVaultSession(initialHost)
  const template=document.body.cloneNode(true), views=new Map()
  let workspace,busy=false
  async function change({id,name}) {
    if (busy) return {ok:false,message:'Changement de coffre en cours.'}
    if (id===vaults.currentVault()) return {ok:true}
    if (id && !vaults.listVaults().some(v=>v.id===id)) return {ok:false}
    busy=true
    try {
      const result=await workspace.prepareLeave()
      if (!result.ok) return result
      if (name!==undefined) {
        const created=vaults.createVault(name)
        if (!created.ok) return {ok:false,message:'Nom de coffre invalide ou déjà utilisé.'}
        id=created.id
      }
      const previous=vaults.currentVault()
      views.set(previous,result.view)
      workspace.dispose()
      async function display(key) {
        vaults.selectVault(key)
        document.body.replaceWith(template.cloneNode(true))
        workspace=await mount(vaults.host(),vaults,change,views.get(key))
      }
      try {await display(id)}
      catch {
        await display(previous)
        document.getElementById('status').textContent='Ouverture du coffre impossible. Le coffre précédent a été rouvert.'
        return {ok:false}
      }
      return {ok:true}
    } finally {busy=false}
  }
  workspace=await mount(initialHost,vaults,change)
  if (globalThis.ardoisixVault) return {prepareLeave:()=>workspace.prepareLeave(),dispose:()=>workspace.dispose()}
}

// The distributed explorer groups folders first. Reorder its actual rows so
// keyboard traversal and the visible order agree, including newly opened folders.
export function orderTree(root,order) {
  const collator=new Intl.Collator('fr',{numeric:true,sensitivity:'base'})
  function sort() {
    const direction=order()==='desc' ? -1 : 1
    for (const list of root.querySelectorAll('ul.fs-list')) {
      const rows=Array.from(list.children,li=>({li,row:li.querySelector(':scope > .fs-entry')}))
      if (rows.length<2 || rows.some(({row})=>!row)) continue
      rows.sort(({row:a},{row:b})=>Number(b.classList.contains('fs-directory'))-Number(a.classList.contains('fs-directory')) ||
        direction*collator.compare(a.dataset.path,b.dataset.path))
      rows.forEach(({li},i)=>{if(list.children[i]!==li) list.insertBefore(li,list.children[i])})
    }
  }
  const observer=new MutationObserver(sort)
  observer.observe(root,{childList:true,subtree:true})
  return {sort,destroy:()=>observer.disconnect()}
}
