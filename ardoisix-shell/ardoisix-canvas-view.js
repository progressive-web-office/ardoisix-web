// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * Canvas files of the vault, drawn and edited by the canvas view of Progressive Web
 * Office. Its cards read the notes of the vault through the notebook host; a link to a
 * note opens it in the notes interface, a web link only in the system's browser.
 */

import modules from './modules.js'
import {canvasTarget} from './ardoisix-canvas-model.mjs'
import {createCanvasFileHost} from './ardoisix-canvas-host.mjs'
import {t} from './ardoisix-i18n.js'

const views = new WeakMap()
const liveViews = new Set()

/** Clear authorised previews synchronously before locking or switching vaults. */
export function revokeCanvasPreviews() {
  for (const entry of liveViews) entry.revoke()
}

/** Ask the user to pick one option in a dialog; `null` when cancelled. */
function choose(title, message, options, preselected, signal) {
  return new Promise(resolve => {
    if (signal?.aborted) return resolve(null)
    const dialog = document.createElement('dialog')
    dialog.className = 'dialog ardoisix-canvas-choose'
    dialog.setAttribute('aria-label', title)
    const heading = Object.assign(document.createElement('h2'), {textContent: title})
    const text = Object.assign(document.createElement('p'), {textContent: message})
    const select = document.createElement('select')
    select.setAttribute('aria-label', title)
    for (const option of options) select.append(new Option(option, option, false, option === preselected))
    const ok = Object.assign(document.createElement('button'), {type: 'button', textContent: 'Choisir'})
    const cancel = Object.assign(document.createElement('button'), {type: 'button', className: 'secondary', textContent: 'Annuler'})
    const actions = Object.assign(document.createElement('div'), {className: 'actions'})
    actions.append(cancel, ok)
    dialog.append(heading, text, select, actions)
    let answer = null
    ok.addEventListener('click', () => { answer = select.value; dialog.close() })
    cancel.addEventListener('click', () => dialog.close())
    const abort = () => { answer = null; dialog.close() }
    signal?.addEventListener('abort', abort, {once:true})
    dialog.addEventListener('close', () => { signal?.removeEventListener('abort', abort); dialog.remove(); resolve(answer) })
    document.body.append(dialog)
    dialog.showModal()
    select.focus()
  })
}

/**
 * Show the canvas `source` of the file `path` in `container`; `update(text)` receives the
 * canvas as it should be saved after each change.
 */
export async function mountCanvas(container, source, {path, update}) {
  // One canvas per note pane: the previous one goes when the pane draws it again.
  const pane = container.closest('.note-pane') ?? container
  views.get(pane)?.destroy()
  views.delete(pane)
  const shell = globalThis.ardoisixShell
  const vault = globalThis.ardoisixVault
  const say = message => {
    const status = document.querySelector('#status')
    if (status) status.textContent = message
  }
  let CanvasView
  try {
    ({CanvasView} = await import(modules.canvas))
  } catch {
    container.replaceChildren(Object.assign(document.createElement('p'), {className: 'ardoisix-base-problems', textContent: 'Canevas indisponible.'}))
    return
  }
  const notes = () => shell?.notes?.() ?? []
  const read = async note => {
    const noteId = shell?.idOf?.(note)
    const result = noteId ? await shell.host.read(noteId) : null
    if (result?.kind !== 'opened' || typeof result.source !== 'string') throw new Error(`NotFound: ${note}`)
    return new TextEncoder().encode(result.source)
  }
  let view
  const context = {
    changed: () => update(new TextDecoder().decode(view.save())),
    statusChanged: () => {},
    choose,
    notify: say,
    openLink: href => {
      const target = canvasTarget(path, href, notes())
      if (!target) return false
      void shell?.open?.(target)
      return true
    },
    folderProject: () => ({
      path,
      children: async () => [],
      walk: async () => notes().map(note => ({path: note})),
      read,
    }),
    fileName: () => path,
  }
  let fileHost
  if (typeof CanvasView.prototype.revokeFilePreviews === 'function') {
    const expectedEpoch = await vault?.canvasEpoch?.()
    if (!container.isConnected || globalThis.ardoisixVault !== vault || !vault?.canvasActive?.()) return
    fileHost = createCanvasFileHost({
      active: () => container.isConnected && globalThis.ardoisixVault === vault && vault.canvasActive(),
      epoch: () => vault.canvasEpoch(), expectedEpoch,
      notes, noteId: target => shell?.idOf?.(target), read: id => shell.host.read(id),
      choose: (available, signal) => choose(t('Ajouter une note'), t('Quelle note du coffre ajouter au canevas ?'), available, available[0], signal),
      open: target => shell?.open?.(target),
    })
  }
  view = new CanvasView(new TextEncoder().encode(source), context, path.split('/').at(-1), fileHost)
  if (vault?.readOnly === true) view.setReadOnly(true)
  // Web links leave the application only through the system's browser, after a confirmation.
  view.openUrl = url => {
    if (!/^(https?|mailto):/i.test(url)) return say(`Lien refusé : ${url}`)
    if (confirm(`Ouvrir ${url} dans le navigateur ?`)) void vault?.openExternal?.(url)
  }
  const lifetime = new AbortController()
  let disposed = false
  const entry = {
    revoke: () => { fileHost?.revoke(); view.revokeFilePreviews?.() },
    destroy: () => {
      if (disposed) return
      disposed = true
      entry.revoke(); lifetime.abort(); observer.disconnect(); liveViews.delete(entry); view.destroy()
    },
  }
  const observer = new MutationObserver(() => { if (!container.isConnected) entry.destroy() })
  observer.observe(document, {childList:true, subtree:true})
  liveViews.add(entry)
  views.set(pane, entry)
  // Keep the canvas in the notebook's save session while expanding it over the window.
  const expand = Object.assign(document.createElement('button'), {type: 'button', className: 'ardoisix-canvas-expand', textContent: '⛶'})
  const setExpanded = value => {
    container.dataset.expanded = String(value)
    const label = t(value ? 'Réduire le canevas' : 'Agrandir le canevas')
    expand.title = label
    expand.setAttribute('aria-label', label)
    expand.setAttribute('aria-pressed', String(value))
  }
  expand.addEventListener('click', () => setExpanded(container.dataset.expanded !== 'true'))
  container.addEventListener('keydown', event => {
    if (event.key === 'Escape' && container.dataset.expanded === 'true' && !document.querySelector('dialog[open]')) {
      event.preventDefault()
      event.stopPropagation()
      setExpanded(false)
      expand.focus()
    }
  }, {capture: true, signal: lifetime.signal})
  setExpanded(false)
  container.replaceChildren(view.element, expand)
  requestAnimationFrame(() => { if (view.element.isConnected) view.mounted() })
}
