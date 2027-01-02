// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
import {mountBrowserWorkbench} from './browser-workbench.mjs'
import {drawBase} from './ardoisix-base-view.js'
import {mountCanvas,revokeCanvasPreviews} from './ardoisix-canvas-view.js'
import {dailyPatch,dailySettings,newNoteText} from './ardoisix-daily-model.mjs'
import {withNewNoteTemplate} from './ardoisix-new-note.mjs'
import {browserRecent} from './browser-recent.mjs'
import {mountBrowserDock} from './browser-dock.mjs'
import {mountSharedRightPanel} from './ardoisix-shared-right-panel.mjs'
import {notebookSnapshot} from './discovery.js'
import {createBrowserNoteMedia} from './browser-note-media.mjs'
import modules from './modules.js'
import {createAttachmentPane,isAttachmentReference} from './ardoisix-attachment-media.mjs'
import {chunkExplorer} from './ardoisix-chunks.js'

/** Mount once in a dedicated document. The caller owns the unlocked host and its lifetime. */
export async function mountSharedNotebook({host,name,capabilities={}} = {}) {
  if (!host || ['list','read','write','create'].some(key => typeof host[key] !== 'function'))
    throw new TypeError('Notebook host must provide list, read, write and create')
  if (typeof name !== 'string' || !name.trim()) throw new TypeError('A notebook name is required')
  if (globalThis.ardoisixVault) throw new Error('A notebook is already mounted in this document')
  let panel, dock, workbench, workspace, disposed = false
  const preferences={}
  const supports=kind=>host.documentKinds?.includes(kind)===true
  const drawingFile = path => /\.(inkml|svg)$/i.exec(path)?.[1].toLowerCase()
  const viewFile=path=>supports(drawingFile(path)) ? drawingFile(path) : supports('canvas') && path.endsWith('.canvas') ? 'canvas' : supports('base') && path.endsWith('.base') ? 'base' : null
  const epoch=crypto.randomUUID()
  const active=()=>!disposed && globalThis.ardoisixVault===vault
  let attachmentRequest=0
  function openAttachmentLink(reference,from,originValid) {
    if (!host.readAttachment || !isAttachmentReference(reference)) return false
    const request=++attachmentRequest
    const valid=()=>request===attachmentRequest && active() && originValid()
    const failed=()=>{if (valid()) document.getElementById('status').textContent='Ouverture de la pièce jointe refusée.'}
    async function open() {
      if (host.getAttachmentMode?.()==='download' && host.downloadAttachment) {
        if (!await host.downloadAttachment(from,reference,valid)) failed()
        return
      }
      const media=await host.readAttachment(from,reference)
      if (!valid()) return
      const pane=media && createAttachmentPane(media,active)
      if (!pane) {failed();return}
      let accepted=false
      try {
        accepted=await globalThis.ardoisixShell.openAttachment(media.path,pane,valid)
      } finally {if (!accepted) pane.destroy()}
      if (!accepted) failed()
    }
    void open().catch(failed)
    return true
  }
  async function showViewFile(container,source,path,update) {
    try {
      if (supports(drawingFile(path))) return media.showFile(container,source,drawingFile(path),update)
      if (viewFile(path)==='canvas') return await mountCanvas(container,source,{path,update})
      let generation=0
      async function draw(view) {
        const id=++generation
        const result=await host.queryBase(source,{view,path})
        if (!active() || !container.isConnected || id!==generation) return
        if (result?.kind!=='view') {container.textContent=result?.message ?? 'Base indisponible.';return}
        const node=await drawBase(result,{openNote:path=>globalThis.ardoisixShell?.open(path),switchView:draw,
          edit:()=>document.querySelector('#note-modes [data-mode=code]')?.click()})
        if (active() && container.isConnected && id===generation) container.replaceChildren(node)
      }
      await draw(null)
    } catch {if (active() && container.isConnected) container.textContent='Ouverture du document impossible.'}
  }
  const embed = await import(modules.fs)
  const media = createBrowserNoteMedia(embed, host, active, text => { document.getElementById('status').textContent = text })
  // The notes edited last (WEB-020), from the vault settings of the host; a host may give its own.
  const recent = browserRecent({host,notes:()=>globalThis.ardoisixShell?.notes() ?? []})
  const vault = Object.freeze({recentNotes:recent.list,...capabilities,...media.hooks,openAttachmentLink,markdownOptions:path=>({keepImageLinks:true,exactImageReferences:true,resolveImage:ref=>host.resolveImage?.(path,ref)}),name,kind:'web',viewFile,showViewFile,canvasEpoch:()=>epoch,canvasActive:active,openSettings:()=>workbench?.settings.open(),openCommands:()=>workbench?.openCommands(),openAbout:()=>workbench?.about.open(),refreshStart:()=>workbench?.start.refresh(),suppressFilePickers:false,panelChanged:()=>panel?.refresh()})
  globalThis.ardoisixVault = vault
  try {
    const fs = embed
    chunkExplorer(fs.Explorer)
    const {mountNotebook} = await import('./shell.js')
    // Notes created from the interface start with the template of new notes (WEB-018).
    const notebookHost = withNewNoteTemplate(host,{template:()=>String(preferences.newNoteTemplate ?? ''),
      fill:(source,title)=>newNoteText(source,title,new Date(),document.documentElement.lang || 'fr')})
    workspace = await mountNotebook(notebookHost)
    if (!workspace || typeof workspace.prepareLeave !== 'function' || typeof workspace.dispose !== 'function')
      throw new Error('Notebook workspace does not expose its lifecycle')
    const isCurrent = () => !disposed && globalThis.ardoisixVault === vault
    const graph = typeof host.listIndexable === 'function' ? async (_, {signal}) => {
      const catalog = new Map((await host.list()).map(({path,noteId}) => [path,noteId]))
      const snapshot = await notebookSnapshot(host,catalog,{signal})
      return snapshot.graph()
    } : undefined
    panel = mountSharedRightPanel({loadPropertyEngine:capabilities.loadPropertyEngine,container:document.getElementById('notebook'),shell:globalThis.ardoisixShell,isCurrent,graph,backlinksInNote:()=>preferences.backlinksInNote!==false,manyuiTags:()=>preferences.manyuiTags===true,graphSettings:scope=>preferences.graph?.[scope],saveGraph:(scope,view)=>{preferences.graph={...preferences.graph,[scope]:view}},dailySettings:()=>dailySettings(preferences),saveDaily:value=>Object.assign(preferences,dailyPatch(value)),say:text=>{document.querySelector('#status').textContent=text}})
    dock = mountBrowserDock(panel)
    workbench = mountBrowserWorkbench({shell:globalThis.ardoisixShell,vault,dock,panel,preferences,build:fs.BUILD,openPalette:fs.openPalette,editor:media.editor,recent})
    return {
      prepareLeave: () => disposed ? Promise.resolve({ok:false,message:'Carnet fermé.'}) : workspace.prepareLeave(),
      dispose() {
        if (disposed) return
        disposed = true
        media.dispose()
        revokeCanvasPreviews()
        workbench.dispose()
        dock.dispose()
        panel.dispose()
        workspace.dispose()
        if (globalThis.ardoisixVault === vault) delete globalThis.ardoisixVault
        delete globalThis.ardoisixShell
      },
      handleShortcut:workbench.handleShortcut,
      currentNote: () => disposed ? undefined : globalThis.ardoisixShell.current(),
      openNote: path => disposed ? Promise.resolve(false) : globalThis.ardoisixShell.open(path),
    }
  } catch (error) {
    disposed = true
    media.dispose()
    workbench?.dispose()
    dock?.dispose()
    panel?.dispose()
    workspace?.dispose()
    if (globalThis.ardoisixVault === vault) delete globalThis.ardoisixVault
    throw error
  }
}
