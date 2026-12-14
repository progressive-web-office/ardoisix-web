// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
import {mountBrowserWorkbench} from './browser-workbench.mjs'
import {mountBrowserDock} from './browser-dock.mjs'
import {mountSharedRightPanel} from './ardoisix-shared-right-panel.mjs'
import {notebookSnapshot} from './discovery.js'
import modules from './modules.js'
import {chunkExplorer} from './ardoisix-chunks.js'

/** Mount once in a dedicated document. The caller owns the unlocked host and its lifetime. */
export async function mountSharedNotebook({host,name,capabilities={}} = {}) {
  if (!host || ['list','read','write','create'].some(key => typeof host[key] !== 'function'))
    throw new TypeError('Notebook host must provide list, read, write and create')
  if (typeof name !== 'string' || !name.trim()) throw new TypeError('A notebook name is required')
  if (globalThis.ardoisixVault) throw new Error('A notebook is already mounted in this document')
  let panel, dock, workbench, workspace, disposed = false
  const vault = Object.freeze({...capabilities,name,kind:'web',openSettings:()=>workbench?.settings.open(),openAbout:()=>workbench?.about.open(),refreshStart:()=>workbench?.start.refresh(),suppressFilePickers:false,panelChanged:()=>panel?.refresh()})
  globalThis.ardoisixVault = vault
  try {
    const fs = await import(modules.fs)
    chunkExplorer(fs.Explorer)
    const {mountNotebook} = await import('./shell.js')
    workspace = await mountNotebook(host)
    if (!workspace || typeof workspace.prepareLeave !== 'function' || typeof workspace.dispose !== 'function')
      throw new Error('Notebook workspace does not expose its lifecycle')
    const isCurrent = () => !disposed && globalThis.ardoisixVault === vault
    const graph = typeof host.listIndexable === 'function' ? async (_, {signal}) => {
      const catalog = new Map((await host.list()).map(({path,noteId}) => [path,noteId]))
      const snapshot = await notebookSnapshot(host,catalog,{signal})
      return snapshot.graph()
    } : undefined
    panel = mountSharedRightPanel({container:document.getElementById('notebook'),shell:globalThis.ardoisixShell,isCurrent,graph})
    dock = mountBrowserDock(panel)
    workbench = mountBrowserWorkbench({shell:globalThis.ardoisixShell,vault,build:fs.BUILD,openPalette:fs.openPalette})
    return {
      prepareLeave: () => disposed ? Promise.resolve({ok:false,message:'Carnet fermé.'}) : workspace.prepareLeave(),
      dispose() {
        if (disposed) return
        disposed = true
        workbench.dispose()
        dock.dispose()
        panel.dispose()
        workspace.dispose()
        if (globalThis.ardoisixVault === vault) delete globalThis.ardoisixVault
        delete globalThis.ardoisixShell
      },
      handleShortcut:workbench.handleShortcut,
      openNote: path => disposed ? Promise.resolve(false) : globalThis.ardoisixShell.open(path),
    }
  } catch (error) {
    disposed = true
    workbench?.dispose()
    dock?.dispose()
    panel?.dispose()
    workspace?.dispose()
    if (globalThis.ardoisixVault === vault) delete globalThis.ardoisixVault
    throw error
  }
}
