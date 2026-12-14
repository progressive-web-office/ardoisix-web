// SPDX-License-Identifier: AGPL-3.0-or-later
import {openWorkspace} from './workspace.js'
import {queryStoredBase} from './query-base.js'
import {openBaseView} from './base-view.js'
import {downloadVault} from './download-vault.js'

export async function openSharedWorkspace(work, vault, status, mount) {
  work.classList.add('aw-shared')
  work.hidden=false
  work.innerHTML=`<nav class="aw-vault-actions" aria-label="Actions du coffre">
    <details><summary>Actions du coffre</summary><div class="aw-action-list">
    <button type="button" class="aw-base">Ouvrir une vue .base</button>
    <button type="button" class="aw-export">Exporter le coffre chiffré</button>
    <button type="button" class="aw-switch">Changer de coffre</button>
    <button type="button" class="aw-simple">Éditeur Markdown simple</button>
    </div></details>
  </nav><div class="aw-shell-container"></div>`
  const actions=work.querySelector('.aw-vault-actions')
  const menu=actions.querySelector('details')
  actions.addEventListener('keydown',event=>{
    if (event.key==='Escape' && menu.open) {menu.open=false;menu.querySelector('summary').focus()}
  })
  actions.addEventListener('click',event=>{if (event.target.closest('button')) {menu.open=false;menu.querySelector('summary').focus()}})
  const container=work.querySelector('.aw-shell-container')
  const base=actions.querySelector('.aw-base')
  const exportButton=actions.querySelector('.aw-export')
  const simple=actions.querySelector('.aw-simple')
  const switchVault=actions.querySelector('.aw-switch')
  base.hidden=true
  exportButton.hidden=vault.descriptor.kind!=='encrypted'
  const home=work.closest('.aw-notebook')?.querySelector('.aw-top a')
  const listeners=new AbortController()
  let pane, current=true
  function requireCurrent() {
    if (!current || !container.isConnected) throw new Error('Vault closed')
  }
  // The trusted shell receives note operations only, never the password,
  // the IndexedDB connection, or a method to open a different vault.
  const host={
    list() {requireCurrent();return vault.list()},
    listIndexable() {requireCurrent();return vault.list().filter(note=>/\.md$/i.test(note.path)).map(note=>note.noteId)},
    read(id) {requireCurrent();return vault.read(id)},
    create(title) {requireCurrent();return vault.create(title)},
    ...(vault.createDocument ? {
      documentKinds:vault.descriptor.kind==='clear' ? ['md','base','canvas'] : ['md'],
      createDocument(path,source) {requireCurrent();return vault.createDocument(path,source)},
      queryBase(definition,options) {requireCurrent();return queryStoredBase(vault,definition,options,listeners.signal)}
    } : {}),
    write(update) {requireCurrent();return vault.write(update)}
  }
  function release() {
    current=false
    listeners.abort()
    pane?.dispose()
    container.replaceChildren()
  }
  async function afterSave(action) {
    if (actions.inert) return
    actions.inert=container.inert=true
    try {
      if (pane) {
        const result=await pane.prepareLeave()
        if (!result?.ok) {status(result?.message || 'Sauvegarde refusée. Le brouillon reste ouvert.');return}
      }
      await action()
    } catch {status('Opération impossible. Le coffre reste ouvert.')}
    finally {actions.inert=container.inert=false}
  }
  actions.inert=true
  home?.addEventListener('click',event=>{
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    void afterSave(()=>{release();location.assign(home.href)})
  },{signal:listeners.signal})
  switchVault.onclick=()=>afterSave(()=>{release();location.reload()})
  simple.onclick=()=>afterSave(()=>{
    release()
    work.classList.remove('aw-shared')
    status('')
    openWorkspace(work,vault,status)
  })
  exportButton.onclick=()=>afterSave(async()=>{
    downloadVault(work,vault.descriptor.name,await vault.exportEncrypted())
    status('Copie chiffrée prête au téléchargement.')
  })
  base.onclick=()=>openBaseView(work,vault,note=>pane.openNote(note.path))
  try {
    pane=await mount(container,{name:vault.descriptor.name,protection:vault.descriptor.kind,host})
    base.hidden=typeof pane.openNote!=='function'
  } catch {
    current=false
    container.replaceChildren()
    status('Échec du chargement de l’espace de travail. Vous pouvez ouvrir l’éditeur Markdown simple.')
  } finally {actions.inert=false}
}
