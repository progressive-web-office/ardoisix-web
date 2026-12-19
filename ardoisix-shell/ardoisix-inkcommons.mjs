// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * A linked InkML drawing shown by the InkCommons plugin (`inkcommons/plugin.js` beside this module, pinned):
 * the picture, its replay bar (play, back to the start, position, recorded time), the edit
 * button and the menu of drawing actions. Ardoisix gives it the host capabilities of
 * `ardoisix-inkcommons-host.mjs`, its own drawing editor, names in the interface language,
 * line icons, and its own actions (open, flatten, width).
 */
import {createInkCommonsHost, inkCommonsLabel} from './ardoisix-inkcommons-host.mjs'

let plugin = null
// Beside this module, so that a shell served under a path finds it too.
const loadPlugin = () => plugin ??= import(new URL('./inkcommons/plugin.js', import.meta.url).href)

const SVG = 'http://www.w3.org/2000/svg'
const PATHS = {
  play: 'M7 4v16l13-8z',
  pause: 'M7 4h3v16H7zM14 4h3v16h-3z',
  'rotate-ccw': 'M3 12a9 9 0 1 0 2.6-6.4L3 8M3 3v5h5',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  width: 'M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4',
}

/** The line icon `name`, hidden from screen readers. */
export function inkIcon(name) {
  const svg = document.createElementNS(SVG, 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  svg.setAttribute('class', `ardoisix-icon ardoisix-ink-icon-${name}`)
  const path = document.createElementNS(SVG, 'path')
  path.setAttribute('d', PATHS[name] ?? '')
  svg.append(path)
  return svg
}

/** Names the English labels of the shared preview under `root` in the interface language. */
function localize(root, translate) {
  const name = element => {
    for (const attribute of ['aria-label', 'title']) {
      const value = element.getAttribute(attribute)
      const named = value === null ? null : inkCommonsLabel(value, translate)
      if (named !== null && named !== value) element.setAttribute(attribute, named)
    }
    if (element.childElementCount === 0 && element.firstChild?.nodeType === 3) {
      const named = inkCommonsLabel(element.textContent, translate)
      if (named !== null && named !== element.textContent) element.textContent = named
    }
  }
  const all = () => { name(root); for (const element of root.querySelectorAll('*')) name(element) }
  all()
  // The replay renames its play button and time as it runs.
  const observer = new MutationObserver(records => {
    for (const record of records) {
      const target = record.target.nodeType === 1 ? record.target : record.target.parentElement
      if (target && root.contains(target)) name(target)
      for (const added of record.addedNodes ?? []) if (added.nodeType === 1) { name(added); for (const element of added.querySelectorAll('*')) name(element) }
    }
  })
  observer.observe(root, {subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['aria-label', 'title']})
  return observer
}

/**
 * Shows the linked drawing `loaded` (read by `linked.load`) in `holder`. `edit(source)` runs the
 * drawing editor of Ardoisix and answers `{status, text}`; `actions` are extra menu entries
 * `{label, run}` (French labels); `otherEdit` `{label, run}` is the edit offered when the plugin
 * may not save over the drawing (`canReplace` false), shown as the edit button; `width` is the
 * width toggle button. Answers `null` when the plugin cannot show this drawing, so that the
 * caller shows it another way.
 */
export async function mountInkCommonsPreview({holder, loaded, target, notePath, linked, format, edit, canReplace,
  remove, deleteFile, say, translate, readOnly, actions = [], otherEdit, width, reload}) {
  let module
  try { module = await loadPlugin() } catch { return null }
  const {host, context} = createInkCommonsHost({linked, loaded, target, notePath, format, remove, deleteFile, readOnly, canReplace,
    container: () => document.body,
    reportResult: result => {
      const message = host.message(result)
      if (message) say(translate(message))
      if (result?.status === 'saved') reload?.()
    }})
  const ink = module.createInkCommonsPlugin(host, {editor: {edit: (container, source) => edit(source)}})
  const handle = ink.mountPreview(holder, context, {target}, {crop: true, icon: (element, name) => element.replaceChildren(inkIcon(name))})
  const ready = await handle.ready
  if (ready.status !== 'ready' || !holder.isConnected) { handle.dispose(); ink.dispose(); return null }
  const widget = holder.querySelector('.inkcommons-widget')
  widget.classList.add('ardoisix-inkcommons')
  const observer = localize(widget, translate)
  let editButton = widget.querySelector('.inkcommons-action')
  let editLabel = 'Modifier le tracé'
  if (!editButton && otherEdit) {
    editLabel = otherEdit.label
    editButton = Object.assign(document.createElement('button'), {type: 'button', className: 'inkcommons-action', title: translate(editLabel)})
    editButton.setAttribute('aria-label', translate(editLabel))
    editButton.addEventListener('click', async () => {
      if (editButton.disabled) return
      editButton.disabled = true
      try { await otherEdit.run() } finally { editButton.disabled = false }
    })
    widget.insertBefore(editButton, widget.querySelector('.inkcommons-menu'))
  }
  if (editButton) { editButton.replaceChildren(inkIcon('edit')); editButton.classList.add('ardoisix-ink-edit') }
  // The menu of the plugin, or one made alike when it offers no removal (reading view).
  let menu = widget.querySelector('.inkcommons-menu')
  if (!menu && (actions.length || editButton)) {
    menu = document.createElement('details')
    menu.className = 'inkcommons-menu'
    const summary = document.createElement('summary')
    summary.setAttribute('aria-label', translate('Actions du dessin'))
    summary.title = translate('Actions du dessin')
    menu.append(summary)
    widget.append(menu)
  }
  const cleanups = []
  if (menu) {
    const summary = menu.querySelector('summary')
    summary.replaceChildren(inkIcon('more'))
    summary.setAttribute('aria-haspopup', 'menu')
    const panel = document.createElement('div')
    panel.className = 'ardoisix-inkcommons-menu'
    panel.setAttribute('role', 'menu')
    const own = []
    const entry = (label, run) => {
      const item = Object.assign(document.createElement('button'), {type: 'button', textContent: translate(label)})
      item.addEventListener('click', () => { menu.open = false; void run() })
      own.push(item)
    }
    if (editButton) entry(editLabel, () => editButton.click())
    for (const action of actions) entry(action.label, action.run)
    // The plugin's own entries (remove from the note, and delete the file) come last.
    panel.append(...own, ...menu.querySelectorAll(':scope > button'))
    for (const item of panel.children) item.setAttribute('role', 'menuitem')
    menu.append(panel)
    const close = event => { if (menu.open && !menu.contains(event.target)) menu.open = false }
    const escape = event => { if (event.key === 'Escape' && menu.open) { menu.open = false; summary.focus() } }
    document.addEventListener('pointerdown', close, true)
    menu.addEventListener('keydown', escape)
    cleanups.push(() => document.removeEventListener('pointerdown', close, true))
  }
  if (width) {
    width.replaceChildren(inkIcon('width'))
    width.classList.add('inkcommons-action')
    widget.insertBefore(width, menu ?? null)
  }
  return {
    widget,
    dispose() {
      observer.disconnect()
      for (const cleanup of cleanups) cleanup()
      handle.dispose()
      ink.dispose()
    },
  }
}
