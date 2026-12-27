// SPDX-License-Identifier: AGPL-3.0-or-later
import {openWorkspace} from './workspace.js'
import {queryStoredBase} from './query-base.js'
import {openBaseView} from './base-view.js'
import {downloadVault} from './download-vault.js'

export async function openSharedWorkspace(work, vault, status, mount, initialPath) {
  work.classList.add('aw-shared')
  work.hidden=false
  work.innerHTML=`<nav class="aw-vault-actions" aria-label="Actions du coffre">
    <details><summary>Actions du coffre</summary><div class="aw-action-list">
    <button type="button" class="aw-base">Ouvrir une vue .base</button>
    <button type="button" class="aw-export">Exporter le coffre chiffré</button>
    <button type="button" class="aw-switch">Changer de coffre</button>
    <button type="button" class="aw-home">Accueil PWO</button>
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
  actions.querySelector('.aw-home').onclick=()=>home?.click()
  const listeners=new AbortController()
  let pane, current=true
  function requireCurrent() {
    if (!current || !container.isConnected) throw new Error('Vault closed')
  }
  const downloads=new Map()
  function releaseDownload(url) {
    clearTimeout(downloads.get(url))
    downloads.delete(url)
    URL.revokeObjectURL(url)
  }
  async function readAttachment(note,reference) {
    requireCurrent()
    const result=await vault.readAttachment(note,reference)
    requireCurrent()
    return result
  }
  // The trusted shell receives note operations only, never the password,
  // the IndexedDB connection, or a method to open a different vault.
  const host={
    openVaultActions() {requireCurrent();menu.open=true;actions.querySelector('button:not([hidden])').focus()},
    ...(vault.image && {resolveImage(note,reference) {requireCurrent();return vault.image(note,reference)}}),
    ...(vault.readAttachment && {
      readAttachment, attachmentModes:['tab','download'],
      getAttachmentMode() {
        requireCurrent()
        return localStorage.getItem('ardoisix.attachmentOpen')==='download' ? 'download' : 'tab'
      },
      setAttachmentMode(mode) {
        requireCurrent()
        if (!['tab','download'].includes(mode)) return false
        localStorage.setItem('ardoisix.attachmentOpen',mode)
        return true
      },
      async downloadAttachment(note,reference,valid) {
        const media=await readAttachment(note,reference)
        if (!media || !valid()) return false
        const url=URL.createObjectURL(new Blob([media.bytes],{type:media.mediaType}))
        downloads.set(url,setTimeout(()=>releaseDownload(url),60000))
        const link=document.createElement('a')
        link.href=url
        link.download=media.path.split('/').at(-1)
        work.append(link)
        try {link.click()} finally {link.remove()}
        return true
      }
    }),
    list() {requireCurrent();return vault.list()},
    listIndexable() {requireCurrent();return vault.list().filter(note=>/\.md$/i.test(note.path)).map(note=>note.noteId)},
    read(id) {requireCurrent();return vault.read(id)},
    create(title) {requireCurrent();return vault.create(title)},
    ...(vault.createDocument ? {
      documentKinds:vault.descriptor.kind==='clear' ? ['md','base','canvas','svg','inkml'] : ['md'],
      createDocument(path,source) {requireCurrent();return vault.createDocument(path,source)},
      queryBase(definition,options) {requireCurrent();return queryStoredBase(vault,definition,options,listeners.signal)}
    } : {}),
    ...(vault.renameNote && {
      canMutateNote(id) {requireCurrent();return /\.md$/i.test(vault.read(id).path ?? '')},
      renameNote(args) {requireCurrent();return vault.renameNote(args)}
    }),
    ...(vault.deleteDrawingFile && {deleteDrawingFile(args) {requireCurrent();return vault.deleteDrawingFile(args,()=>current && container.isConnected)}}),
    ...(vault.createDrawingFile && {createDrawingFile(path,source,origin) {requireCurrent();return vault.createDrawingFile(path,source,origin)}}),
    write(update) {requireCurrent();return vault.write(update)},
    // The settings the vault keeps, the recent notes among them (WEB-020). Edits record
    // the recent notes themselves.
    vaultSettings() {requireCurrent();return vault.settings()},
    setVaultSettings(patch) {requireCurrent();return vault.saveSettings(patch)}
  }
  function release() {
    current=false
    for (const url of downloads.keys()) releaseDownload(url)
    vault.releaseImages?.()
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
    const path=pane?.currentNote?.() ?? initialPath
    release()
    work.classList.remove('aw-shared','aw-mounted')
    status('')
    openWorkspace(work,vault,status,{initialPath:path,returnToNotebook:next=>openSharedWorkspace(work,vault,status,mount,next)})
  })
  exportButton.onclick=()=>afterSave(async()=>{
    downloadVault(work,vault.descriptor.name,await vault.exportEncrypted())
    status('Copie chiffrée prête au téléchargement.')
  })
  base.onclick=()=>openBaseView(work,vault,note=>pane.openNote(note.path))
  try {
    pane=await mount(container,{name:vault.descriptor.name,protection:vault.descriptor.kind,host})
    work.classList.add('aw-mounted')
    base.hidden=typeof pane.openNote!=='function'
    if (initialPath) {
      try {await pane.openNote?.(initialPath)} catch {status('Impossible de rouvrir cette note.')}
    }
  } catch {
    current=false
    for (const url of downloads.keys()) releaseDownload(url)
    vault.releaseImages?.()
    container.replaceChildren()
    status('Échec du chargement de l’espace de travail. Vous pouvez ouvrir l’éditeur Markdown simple.')
  } finally {actions.inert=false}
}
