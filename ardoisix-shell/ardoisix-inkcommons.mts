// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * A linked InkML drawing shown by the InkCommons plugin (`inkcommons/plugin.js` beside this module, pinned):
 * the picture, its replay bar (play, back to the start, position, recorded time), the edit
 * button and the menu of drawing actions. Ardoisix gives it the host capabilities of
 * `ardoisix-inkcommons-host.mts`, its own drawing editor, names in the interface language,
 * line icons, and its own actions (open, flatten, width).
 */
import {createInkCommonsHost, inkCommonsLabel, type InkContext, type InkHost, type InkHostSettings, type Translate} from './ardoisix-inkcommons-host.mjs'

/** What this module uses of a mounted preview of the plugin. */
export interface InkPreviewHandle {ready: Promise<{status: string}>, dispose(): void}
/** What this module uses of the plugin made for a host. */
export interface InkPlugin {
  mountPreview(holder: HTMLElement, context: InkContext, occurrence: {target: string},
    options: {crop: boolean, icon: (element: Element, name: string) => void}): InkPreviewHandle
  dispose(): void
}
/** What this module uses of the plugin module. */
export interface InkPluginModule {
  createInkCommonsPlugin(host: InkHost, options: {editor: {edit: (container: unknown, source: string) => Promise<unknown>}}): InkPlugin
}
/** An entry of the drawing menu, its label in French. */
export interface InkAction {label: string, run: () => unknown}

// A variable, not import.meta.url itself: bundlers rewrite `new URL('…', import.meta.url)`.
const here = import.meta.url
let plugin: Promise<InkPluginModule> | null = null
// Beside this module, so that a shell served under a path finds it too.
const loadPlugin = (): Promise<InkPluginModule> => plugin ??= import(new URL('./inkcommons/plugin.js', here).href) as Promise<InkPluginModule>

const SVG = 'http://www.w3.org/2000/svg'
const PATHS: Record<string, string> = {
  play: 'M7 4v16l13-8z',
  pause: 'M7 4h3v16H7zM14 4h3v16h-3z',
  'rotate-ccw': 'M3 12a9 9 0 1 0 2.6-6.4L3 8M3 3v5h5',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  width: 'M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4',
}

/** The line icon `name`, hidden from screen readers. */
export function inkIcon(name: string): SVGSVGElement {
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
function localize(root: Element, translate: Translate): MutationObserver {
  const name = (element: Element): void => {
    for (const attribute of ['aria-label', 'title']) {
      const value = element.getAttribute(attribute)
      const named = value === null ? null : inkCommonsLabel(value, translate)
      if (named !== null && named !== value) element.setAttribute(attribute, named)
    }
    if (element.childElementCount === 0 && element.firstChild?.nodeType === Node.TEXT_NODE) {
      const text = element.textContent ?? ''
      const named = inkCommonsLabel(text, translate)
      if (named !== null && named !== text) element.textContent = named
    }
  }
  const all = (): void => { name(root); for (const element of root.querySelectorAll('*')) name(element) }
  all()
  // The replay renames its play button and time as it runs.
  const observer = new MutationObserver(records => {
    for (const record of records) {
      const target = record.target instanceof Element ? record.target : record.target.parentElement
      if (target && root.contains(target)) name(target)
      for (const added of record.addedNodes) {
        if (!(added instanceof Element)) continue
        name(added)
        for (const element of added.querySelectorAll('*')) name(element)
      }
    }
  })
  observer.observe(root, {subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['aria-label', 'title']})
  return observer
}

export interface InkPreviewSettings extends Pick<InkHostSettings, 'linked' | 'loaded' | 'target' | 'notePath' | 'format' | 'canReplace' | 'remove' | 'deleteFile' | 'readOnly'> {
  holder: HTMLElement
  /** Runs the drawing editor of Ardoisix and answers `{status, text}`. */
  edit: (source: string) => Promise<unknown>
  /** Says a message to the user, already in the interface language. */
  say: (message: string) => void
  translate: Translate
  /** Extra menu entries, their labels in French. */
  actions?: InkAction[]
  /** The edit offered when the plugin may not save over the drawing (`canReplace` false). */
  otherEdit?: InkAction
  /** The width toggle button. */
  width?: HTMLElement
  /** Shows the drawing again once saved. */
  reload?: () => void
  /** Loads the plugin module; the vendored `inkcommons/plugin.js` by default. */
  load?: () => Promise<InkPluginModule>
}
export interface InkPreview {widget: HTMLElement, dispose(): void}

/**
 * Shows the linked drawing `loaded` (read by `linked.load`) in `holder`. Answers `null` when the
 * plugin cannot show this drawing, so that the caller shows it another way.
 */
export async function mountInkCommonsPreview({holder, loaded, target, notePath, linked, format, edit, canReplace,
  remove, deleteFile, say, translate, readOnly, actions = [], otherEdit, width, reload, load = loadPlugin}: InkPreviewSettings): Promise<InkPreview | null> {
  let module: InkPluginModule
  try { module = await load() } catch { return null }
  const {host, context} = createInkCommonsHost({linked, loaded, target, notePath, format, remove, deleteFile, readOnly, canReplace,
    container: () => document.body,
    reportResult: result => {
      const message = host.message(result)
      if (message) say(translate(message))
      if (result?.status === 'saved') reload?.()
    }})
  const ink = module.createInkCommonsPlugin(host, {editor: {edit: (_container, source) => edit(source)}})
  const handle = ink.mountPreview(holder, context, {target}, {crop: true, icon: (element, name) => element.replaceChildren(inkIcon(name))})
  const ready = await handle.ready
  const widget = holder.querySelector<HTMLElement>('.inkcommons-widget')
  if (ready.status !== 'ready' || !holder.isConnected || !widget) { handle.dispose(); ink.dispose(); return null }
  widget.classList.add('ardoisix-inkcommons')
  const observer = localize(widget, translate)
  let editButton = widget.querySelector<HTMLButtonElement>('.inkcommons-action')
  let editLabel = 'Modifier le tracé'
  if (!editButton && otherEdit) {
    editLabel = otherEdit.label
    const button = Object.assign(document.createElement('button'), {type: 'button', className: 'inkcommons-action', title: translate(editLabel)})
    button.setAttribute('aria-label', translate(editLabel))
    button.addEventListener('click', async () => {
      if (button.disabled) return
      button.disabled = true
      try { await otherEdit.run() } finally { button.disabled = false }
    })
    widget.insertBefore(button, widget.querySelector('.inkcommons-menu'))
    editButton = button
  }
  if (editButton) { editButton.replaceChildren(inkIcon('edit')); editButton.classList.add('ardoisix-ink-edit') }
  // The menu of the plugin, or one made alike when it offers no removal (reading view).
  let menu = widget.querySelector<HTMLDetailsElement>('.inkcommons-menu')
  if (!menu && (actions.length || editButton)) {
    menu = document.createElement('details')
    menu.className = 'inkcommons-menu'
    const summary = document.createElement('summary')
    summary.setAttribute('aria-label', translate('Actions du dessin'))
    summary.title = translate('Actions du dessin')
    menu.append(summary)
    widget.append(menu)
  }
  const cleanups: (() => void)[] = []
  const summary = menu?.querySelector<HTMLElement>('summary')
  if (menu && summary) {
    const details = menu
    summary.replaceChildren(inkIcon('more'))
    summary.setAttribute('aria-haspopup', 'menu')
    const panel = document.createElement('div')
    panel.className = 'ardoisix-inkcommons-menu'
    panel.setAttribute('role', 'menu')
    const own: HTMLButtonElement[] = []
    const entry = (label: string, run: () => unknown): void => {
      const item = Object.assign(document.createElement('button'), {type: 'button', textContent: translate(label)})
      item.addEventListener('click', () => { details.open = false; void run() })
      own.push(item)
    }
    const button = editButton
    if (button) entry(editLabel, () => button.click())
    for (const action of actions) entry(action.label, action.run)
    // The plugin's own entries (remove from the note, and delete the file) come last.
    panel.append(...own, ...details.querySelectorAll(':scope > button'))
    for (const item of panel.children) item.setAttribute('role', 'menuitem')
    details.append(panel)
    const close = (event: Event): void => { if (details.open && !(event.target instanceof Node && details.contains(event.target))) details.open = false }
    const escape = (event: KeyboardEvent): void => { if (event.key === 'Escape' && details.open) { details.open = false; summary.focus() } }
    document.addEventListener('pointerdown', close, true)
    details.addEventListener('keydown', escape)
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
