// SPDX-FileCopyrightText: 2026 Progressive Web Office contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** Attach one transient action panel to an accessible preview button. */
export function mountDrawingActions({trigger,address,open,edit,remove,deleteFile,confirmDeleteInHost=false,
  valid=()=>true,version=()=>undefined,say=()=>{},translate=text=>text}) {
  const doc=trigger.ownerDocument
  let panel, observer
  const label=text=>translate(text)
  trigger.setAttribute('aria-haspopup','dialog')
  trigger.setAttribute('aria-expanded','false')
  function close() {
    observer?.disconnect()
    if (panel) { panel.close(); panel.remove(); panel=undefined }
    trigger.setAttribute('aria-expanded','false')
  }
  function show() {
    if (panel?.open || !trigger.isConnected || !valid()) return
    const openedVersion=version()
    const current=()=>trigger.isConnected && valid() && version()===openedVersion
    const dialog=doc.createElement('dialog')
    panel=dialog
    dialog.className='ardoisix-drawing-actions'
    dialog.setAttribute('aria-label',label('Actions du dessin'))
    const path=doc.createElement('span')
    path.textContent=address
    path.title=address
    dialog.append(path)
    function button(text,action) {
      const item=doc.createElement('button')
      item.type='button';item.textContent=label(text)
      item.addEventListener('click',action)
      dialog.append(item)
      return item
    }
    function run(action) {
      return async ()=>{
        if (!current()) {close();return}
        close()
        try {
          const result=await action()
          if (result?.ok===false) say(result.message || label('Action refusée.'))
        } catch {say(label('Action refusée.'))}
      }
    }
    if (open) button('Ouvrir',run(open))
    if (edit) button('Modifier',run(edit))
    button('Copier l’adresse',async ()=>{
      try {
        await doc.defaultView.navigator.clipboard.writeText(address)
        close()
      } catch {
        if (panel!==dialog) return
        const input=doc.createElement('input')
        input.readOnly=true;input.value=address;input.setAttribute('aria-label',label('Adresse à copier'))
        dialog.replaceChildren(input);button('Fermer',close);input.select()
      }
    })
    if (remove) button('Retirer le lien',run(remove))
    if (deleteFile) button('Supprimer le fichier',confirmDeleteInHost ? run(deleteFile) : ()=>{
      const prompt=doc.createElement('p')
      prompt.textContent=label('Supprimer définitivement ce fichier du coffre ? Les liens vers ce fichier seront conservés.')
      dialog.replaceChildren(path,prompt)
      button('Annuler',close).focus()
      button('Confirmer la suppression',run(deleteFile))
    })
    button('Fermer',close)
    dialog.addEventListener('cancel',e=>{e.preventDefault();close()})
    dialog.addEventListener('click',e=>{if(e.target===dialog && !inside(e,dialog.getBoundingClientRect())) close()})
    doc.body.append(dialog)
    trigger.setAttribute('aria-expanded','true')
    dialog.showModal()
    const anchor=trigger.getBoundingClientRect(), box=dialog.getBoundingClientRect()
    const win=doc.defaultView
    dialog.style.left=Math.max(8,Math.min(anchor.left,win.innerWidth-box.width-8))+'px'
    const below=win.innerHeight-anchor.bottom
    dialog.style.top=Math.max(8,Math.min(below>=box.height+8 ? anchor.bottom+4 : anchor.top-box.height-4,win.innerHeight-box.height-8))+'px'
    observer=new MutationObserver(()=>{if (!current()) close()})
    observer.observe(doc.body,{childList:true,subtree:true})
  }
  function inside(e,r) {return e.clientX>=r.left && e.clientX<=r.right && e.clientY>=r.top && e.clientY<=r.bottom}
  trigger.addEventListener('click',show)
  return {dispose(){close();trigger.removeEventListener('click',show)}}
}
