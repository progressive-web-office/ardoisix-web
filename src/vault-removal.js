// SPDX-License-Identifier: AGPL-3.0-or-later
export function askVaultRemoval(root,name) {
  const dialog=document.createElement('dialog')
  dialog.className='aw-remove-dialog'
  dialog.setAttribute('aria-label','Confirmer la suppression du coffre')
  dialog.innerHTML=`<form method="dialog" autocomplete="off">
    <h2>Supprimer le coffre « <span></span> » ?</h2>
    <p>Toutes ses notes seront définitivement effacées de ce navigateur. Vos copies exportées seront conservées.</p>
    <label>Retapez le nom du coffre<input type="text" autocomplete="off" autocapitalize="off" spellcheck="false" autofocus></label>
    <div><button type="button">Annuler</button><button type="submit" value="remove" disabled>Supprimer définitivement</button></div>
  </form>`
  dialog.querySelector('span').textContent=name
  const input=dialog.querySelector('input')
  const confirm=dialog.querySelector('[type=submit]')
  input.oninput=()=>{confirm.disabled=input.value.normalize('NFC')!==name}
  dialog.querySelector('[type=button]').onclick=()=>dialog.close()
  root.append(dialog)
  return new Promise(resolve=>{
    dialog.addEventListener('close',()=>{
      const answer=dialog.returnValue==='remove' && !confirm.disabled ? input.value : null
      dialog.remove()
      resolve(answer)
    },{once:true})
    dialog.showModal()
  })
}
