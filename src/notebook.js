// SPDX-License-Identifier: AGPL-3.0-or-later
import {vaultUsername,offerVaultCredential} from './vault-credentials.js'
import {askVaultRemoval} from './vault-removal.js'
import {connect} from './storage.js'
import {openSharedWorkspace} from './shared-workspace.js'
import {openWorkspace} from './workspace.js'
import {mountSourcePicker} from './source-picker.js'
import {mountTransferPicker} from './vault-transfer-picker.js'
import './picker.css'
import './notebook.css'

export async function mountNotebook(root,{home,mountWorkspace,initialVaultId}={}) {
  root.classList.add('aw-notebook')
  root.innerHTML=`
    <header class="aw-top"><div class="aw-brand"><span class="aw-mark" aria-hidden="true">▤</span><h1>Ardoisix</h1><span class="aw-stage">Expérimental</span></div></header>
    <section class="aw-gate" inert><h2>Mes coffres</h2>
      <p>Les coffres web sont conservés dans ce navigateur. Effacer les données du site les efface aussi. Vous pouvez exporter une copie des nouveaux coffres chiffrés au format .kdbx.</p>
      <form class="aw-login" hidden method="post">
        <label class="aw-existing">Coffre à ouvrir<select></select></label>
        <div class="aw-new"><label>Nom du coffre<input type="text" maxlength="100" autocomplete="off" placeholder="Nom du coffre"></label>
          <p>Le nom du coffre reste visible avant son ouverture.</p>
          <fieldset><legend>Stockage des notes</legend>
            <label><input type="radio" name="protection" value="clear" checked>Non chiffré</label>
            <label><input type="radio" name="protection" value="encrypted">Chiffré</label>
          </fieldset></div>
        <p class="aw-clear-warning" hidden>Les titres et le texte de ce coffre seront stockés en clair sur cet appareil.</p>
        <p class="aw-key-warning" hidden>Gardez votre mot de passe : il sera indispensable à chaque réouverture. En cas de perte, vos notes chiffrées seront irrécupérables.</p>
        <label class="aw-identity">Identifiant du coffre<input type="text" id="vault-username" name="username" autocomplete="username" autocapitalize="none" spellcheck="false"></label>
        <label class="aw-password">Mot de passe<input id="vault-password" name="password" type="password"></label>
        <label class="aw-confirm">Confirmer le mot de passe<input name="confirm-password" id="vault-confirm-password" type="password" autocomplete="new-password"></label>
        <button type="submit"></button><button type="button" class="aw-mode"></button>
      </form>
      <button type="button" class="aw-remove" hidden>Supprimer ce coffre</button>
      <details class="aw-transfer"><summary>Importer un coffre chiffré (.kdbx)</summary>
        <form aria-label="Importer un coffre chiffré" autocomplete="off">
          <label>Fichier .kdbx<input type="file" accept=".kdbx" required></label>
          <label>Mot de passe du fichier<input type="password" autocomplete="off" required></label>
          <label>Nom local (facultatif)<input maxlength="100" type="text"></label>
          <p>Une copie sera ajoutée à ce navigateur. Si son nom existe déjà, donnez-lui un autre nom local.</p>
          <button type="submit">Importer une copie</button>
        </form></details>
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
  const username=find('#vault-username')
  let newId=crypto.randomUUID()
  const password=find('.aw-password input'), confirm=find('.aw-confirm input')
  let storage,vaults
  try {storage=await connect(); vaults=await storage.listVaults()}
  catch {status('Stockage local indisponible.');return}
  let create=!vaults.length
  function updateOptions() {
    select.replaceChildren()
    for (const v of vaults) select.add(new Option(v.name+' · '+(v.kind==='encrypted'?'Chiffré':'Non chiffré'),v.id))
  }
  updateOptions()
  try {
    const last=sessionStorage.getItem('ardoisix-web.selected')
    if (vaults.some(v=>v.id===last)) select.value=last
  } catch { /* The vault list also works without remembering a selection. */ }
  const requested=vaults.find(v=>v.id===initialVaultId)
  if (requested) select.value=requested.id
  const kind=()=>create?login.elements.protection.value:vaults.find(v=>v.id===select.value)?.kind
  function render() {
    const encrypted=kind()==='encrypted'
    const selected=vaults.find(v=>v.id===select.value)
    username.parentElement.hidden=!encrypted
    username.disabled=!encrypted
    username.readOnly=create
    username.required=encrypted
    username.value=!encrypted ? '' : create ? newUsername() : vaultUsername(selected)
    find('.aw-remove').hidden=create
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
  function newUsername() {
    const title=name.value.trim().normalize('NFC')
    return title ? vaultUsername({name:title,credentialId:newId}) : ''
  }
  name.oninput=()=>{if (create && kind()==='encrypted') username.value=newUsername()}
  function matchingVault(value) {
    const exact=vaults.find(v=>v.kind==='encrypted' && vaultUsername(v)===value)
    if (exact) return exact
    // A manager may know the UUID from another device before this browser's
    // old catalogue does. Verify the complete identity again after decryption.
    return vaults.find(v=>v.kind==='encrypted' && !v.credentialId &&
      value.startsWith(v.name+' (') && /^\([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\)$/.test(value.slice(v.name.length+1)))
  }
  username.oninput=()=>{
    if (create) return
    const vault=matchingVault(username.value)
    if (vault) select.value=vault.id
  }
  function change() {password.value=confirm.value='';status('');render()}
  select.onchange=change
  find('fieldset').onchange=change
  find('.aw-mode').onclick=()=>{
    create=!create
    if (create) {newId=crypto.randomUUID(); name.value=''; login.elements.protection.value='clear'}
    change()
    if (create) name.focus()
  }
  const importer=find('.aw-transfer form')
  const gate=find('.aw-gate')
  mountSourcePicker(gate,async (name,files,origin)=>enter(await storage.importFolder(name,files,origin),''),status,storage.prepareFolderRefresh,()=>create ? null : select.value)
  mountTransferPicker(gate,storage)
  const removeButton=find('.aw-remove')
  removeButton.onclick=async()=>{
    if (gate.inert || create) return
    const id=select.value
    gate.inert=true
    let cancelled=false
    try {
      const ticket=await storage.prepareVaultRemoval(id)
      let removed=false
      if (ticket) {
        const name=await askVaultRemoval(root,ticket.name)
        if (name===null) {cancelled=true;return}
        removed=await ticket.confirm(name)
      }
      vaults=await storage.listVaults()
      updateOptions()
      if (vaults.some(v=>v.id===id)) select.value=id
      create=!vaults.length
      if (create) {newId=crypto.randomUUID(); login.elements.protection.value='clear';name.value=''}
      change()
      status(removed ? 'Coffre « '+ticket.name+' » supprimé de ce navigateur.' :
        'Ce coffre a été modifié ou supprimé. Vérifiez la sélection avant de réessayer.')
    } catch {status('Impossible de terminer la suppression du coffre. Vérifiez la liste avant de réessayer.')}
    finally {
      gate.inert=false
      if (cancelled) removeButton.focus()
      else (create ? name : select).focus()
    }
  }
  function enter(host,secret) {
    try {sessionStorage.setItem('ardoisix-web.selected',host.descriptor.id)} catch { /* optional preference */ }
    status('')
    if (host.descriptor.kind==='encrypted') {
      username.value=vaultUsername(host.descriptor)
      void offerVaultCredential(host.descriptor,secret)
    }
    gate.remove()
    const current=document.createElement('span')
    current.className='aw-current-name'
    current.textContent=host.descriptor.name
    find('.aw-brand').append(current)
    document.title=host.descriptor.name+' — Ardoisix (expérimental)'
    const work=find('.aw-work')
    if (mountWorkspace) void openSharedWorkspace(work,host,status,mountWorkspace)
    else openWorkspace(work,host,status)
  }
  importer.onsubmit=async event=>{
    event.preventDefault()
    if (gate.inert) return
    gate.inert=true
    const [file,key,alias]=importer.querySelectorAll('input')
    try { const secret=key.value; enter(await storage.importEncrypted(file.files[0],secret,alias.value),secret) }
    catch (error) {
      const messages={
        'wrong-password':'Mot de passe incorrect.',
        'unsupported-profile':'Format incompatible. Choisissez un coffre Ardoisix notes/1.',
        'name-taken':'Ce nom existe déjà. Indiquez un autre nom local pour importer une copie.',
        'invalid-file':'Fichier illisible ou trop volumineux (16 Mio maximum).'
      }
      status(messages[error.code] ?? 'Importation refusée. Le coffre existant est conservé.')
    } finally { gate.inert=false }
  }
  render()
  gate.inert=false
  login.onsubmit=async event=>{
    event.preventDefault()
    if (gate.inert) return
    if (create && kind()==='encrypted' && password.value!==confirm.value) {status('Les deux mots de passe diffèrent.');return}
    gate.inert=true
    try {
      const secret=password.value
      let host
      if (create) host=await storage.createVault(name.value,kind(),secret,newId)
      else {
        if (kind()==='encrypted') {
          const loginId=username.value
          const vault=matchingVault(loginId)
          if (!vault) throw new Error('Unknown vault')
          host=await storage.unlock(vault.id,secret)
          if (loginId!==vaultUsername(host.descriptor) && (vault.credentialId || loginId!==vault.name))
            throw new Error('Vault identity does not match')
        } else host=await storage.unlock(select.value,'')
      }
      enter(host,secret)
    } catch {status('Impossible d’ouvrir ou de créer le carnet. Vérifiez le nom du coffre, le mot de passe et le stockage du navigateur.')}
    finally {gate.inert=false}
  }
  if (requested?.kind==='clear') login.requestSubmit()
  else if (requested?.kind==='encrypted') password.focus()
  else if (initialVaultId) status('Ce coffre est introuvable dans ce navigateur.')
}
