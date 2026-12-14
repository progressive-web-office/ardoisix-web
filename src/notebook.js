// SPDX-License-Identifier: AGPL-3.0-or-later
import {connect} from './storage.js'
import {openWorkspace} from './workspace.js'
import './picker.css'
import './notebook.css'

export async function mountNotebook(root,{home}={}) {
  root.classList.add('aw-notebook')
  root.innerHTML=`
    <header class="aw-top"><div class="aw-brand"><span class="aw-mark" aria-hidden="true">▤</span><h1>Ardoisix</h1><span class="aw-stage">Expérimental</span></div></header>
    <section class="aw-gate"><h2>Mes coffres</h2>
      <p>Les coffres web sont conservés dans ce navigateur. Effacer les données du site les efface aussi. Cette édition ne propose pas encore d’export.</p>
      <form class="aw-login" hidden autocomplete="off">
        <label class="aw-existing">Coffre à ouvrir<select></select></label>
        <div class="aw-new"><label>Nom du coffre<input type="text" maxlength="100" placeholder="Nom du coffre"></label>
          <p>Le nom du coffre reste visible avant son ouverture.</p>
          <fieldset><legend>Stockage des notes</legend>
            <label><input type="radio" name="protection" value="clear" checked>Non chiffré</label>
            <label><input type="radio" name="protection" value="encrypted">Chiffré</label>
          </fieldset></div>
        <p class="aw-clear-warning" hidden>Les titres et le texte de ce coffre seront stockés en clair sur cet appareil.</p>
        <p class="aw-key-warning" hidden>Gardez votre mot de passe : il sera indispensable à chaque réouverture. En cas de perte, vos notes chiffrées seront irrécupérables.</p>
        <label class="aw-password">Mot de passe<input type="password"></label>
        <label class="aw-confirm">Confirmer le mot de passe<input type="password" autocomplete="new-password"></label>
        <button type="submit"></button><button type="button" class="aw-mode"></button>
      </form>
    </section>
    <div class="aw-work" hidden></div>
    <p role="status" aria-live="polite"></p>
    <footer><a href="https://github.com/progressive-web-office/ardoisix-web" target="_blank" rel="noopener noreferrer">Code source du carnet</a></footer>`
  const find=s=>root.querySelector(s)
  const status=text=>{find(':scope > [role=status]').textContent=text}
  if (home) {
    const back=document.createElement('a')
    back.href=home
    back.textContent='Accueil PWO'
    find('header').append(back)
  }
  const login=find('.aw-login'), select=find('select'), name=find('.aw-new input[type=text]')
  const password=find('.aw-password input'), confirm=find('.aw-confirm input')
  let storage,vaults
  try {storage=await connect(); vaults=await storage.listVaults()}
  catch {status('Stockage local indisponible.');return}
  let create=!vaults.length
  for (const v of vaults) select.add(new Option(v.name+' · '+(v.kind==='encrypted'?'Chiffré':'Non chiffré'),v.id))
  try {
    const last=sessionStorage.getItem('ardoisix-web.selected')
    if (vaults.some(v=>v.id===last)) select.value=last
  } catch { /* The vault list also works without remembering a selection. */ }
  const kind=()=>create?login.elements.protection.value:vaults.find(v=>v.id===select.value)?.kind
  function render() {
    const encrypted=kind()==='encrypted'
    find('.aw-existing').hidden=create
    find('.aw-new').hidden=!create
    name.required=create
    find('.aw-clear-warning').hidden=encrypted
    find('.aw-key-warning').hidden=!encrypted || !create
    find('.aw-password').hidden=!encrypted
    find('.aw-confirm').hidden=!encrypted || !create
    for (const input of [password,confirm]) input.disabled=input.parentElement.hidden
    password.required=encrypted
    password.minLength=create && encrypted?10:1
    password.autocomplete=create?'new-password':'current-password'
    confirm.required=create && encrypted
    find('.aw-mode').hidden=!vaults.length
    find('.aw-mode').textContent=create?'Revenir aux coffres':'Nouveau coffre'
    find('button[type=submit]').textContent=create?'Créer le carnet':'Ouvrir le carnet'
    login.hidden=false
  }
  function change() {password.value=confirm.value='';status('');render()}
  select.onchange=change
  find('fieldset').onchange=change
  find('.aw-mode').onclick=()=>{
    create=!create
    if (create) {name.value=''; login.elements.protection.value='clear'}
    change()
    if (create) name.focus()
  }
  render()
  login.onsubmit=async event=>{
    event.preventDefault()
    if (login.inert) return
    if (create && kind()==='encrypted' && password.value!==confirm.value) {status('Les deux mots de passe diffèrent.');return}
    login.inert=true
    try {
      const host=create?await storage.createVault(name.value,kind(),password.value):await storage.unlock(select.value,password.value)
      try {sessionStorage.setItem('ardoisix-web.selected',host.descriptor.id)} catch { /* optional preference */ }
      login.reset()
      find('.aw-gate').remove()
      const current=document.createElement('span')
      current.className='aw-current-name'
      current.textContent=host.descriptor.name
      find('.aw-brand').append(current)
      document.title=host.descriptor.name+' — Ardoisix (expérimental)'
      openWorkspace(find('.aw-work'),host,status)
    } catch {status('Impossible d’ouvrir ou de créer le carnet. Vérifiez le nom du coffre, le mot de passe et le stockage du navigateur.')}
    finally {login.inert=false}
  }
}
