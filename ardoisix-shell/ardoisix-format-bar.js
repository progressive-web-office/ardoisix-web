// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * The format bar of the visual editor: the tools chosen in the settings, in their order.
 * Tools of the editor of Progressive Web Office are moved from its own bar, kept hidden,
 * so that they keep their commands and pressed states; the wikilink and equation tools
 * are Ardoisix's.
 */

import modules from './modules.js'
import {FORMAT_TOOLS, INSERT_TOOLS, KEYBOARD_BAR, PANEL_TOOLS, formatBarItems, formatBarMode, panelStyles, wikiName} from './ardoisix-format-bar-model.mjs'
import {panelHeight} from './ardoisix-phone-model.mjs'
import {matchNotes, noteLabel} from './ardoisix-note-picker-model.mjs'

/** Notes offered at once by the wikilink tool. */
const PICKER_LIMIT = 50
const bars = new WeakMap()
let settings = {mode: 'always', items: formatBarItems(null)}
let translate

const element = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props)
  node.append(...children.filter(child => child !== undefined && child !== null))
  return node
}

/**
 * Apply the format bar settings to every editor shown, and to those to come: `mode` is
 * where the bar shows (see `FORMAT_BAR_MODES`), told to the style sheet by the body.
 */
export function configureFormatBars({mode = 'always', items = null} = {}) {
  settings = {mode: formatBarMode(mode), items: formatBarItems(items)}
  document.body.dataset.formatBar = settings.mode
  for (const bar of document.querySelectorAll('.ardoisix-format-bar')) bars.get(bar)?.render()
}

/** Make the selected text a wikilink, or choose a note to link to at the caret. */
function wikilink(editor, anchor) {
  const view = editor.view
  const {state} = view
  const link = state.schema.marks.link
  if (!link || !view.editable) return
  const {from, to, empty, $from, $to} = state.selection
  if (!empty && $from.sameParent($to) && $from.parent.inlineContent && $from.parent.attrs.style !== 'code') {
    const name = state.doc.textBetween(from, to).trim()
    if (name && !/[[\]|#\n]/.test(name)) {
      view.dispatch(state.tr.addMark(from, to, link.create({href: `wiki:${name}`})))
      view.focus()
      return
    }
  }
  openWikiPicker(anchor, name => {
    if (view.isDestroyed) return
    const {state} = view
    const mark = state.schema.marks.link.create({href: `wiki:${name}`})
    view.dispatch(state.tr.replaceSelectionWith(state.schema.text(name, [mark]), false).removeStoredMark(mark.type))
    view.focus()
  }, () => { if (!view.isDestroyed) view.focus() })
}

/** A search field over the notes under `anchor`; `choose(name)` gets the name to link. */
function openWikiPicker(anchor, choose, cancel) {
  document.querySelector('.ardoisix-wiki-picker')?.remove()
  const paths = (globalThis.ardoisixShell?.notes?.() ?? []).filter(path => /\.md$/i.test(path))
  const search = element('input', {type: 'search', placeholder: 'Nom de la note…'})
  search.setAttribute('role', 'combobox')
  search.setAttribute('aria-label', 'Note à lier')
  search.setAttribute('aria-expanded', 'true')
  const list = element('ul', {id: 'ardoisix-wiki-picker-list'})
  list.setAttribute('role', 'listbox')
  list.setAttribute('aria-label', 'Notes du coffre')
  search.setAttribute('aria-controls', list.id)
  const panel = element('div', {className: 'ardoisix-note-picker-panel ardoisix-wiki-picker'}, search, list)
  let found = []
  let active = 0
  const close = chosen => {
    panel.remove()
    document.removeEventListener('pointerdown', outside, true)
    if (chosen) choose(chosen)
    else cancel()
  }
  const outside = event => { if (!panel.contains(event.target) && event.target !== anchor) close(null) }
  const show = () => {
    const query = search.value.trim()
    found = matchNotes(paths, query).slice(0, PICKER_LIMIT).map(path => ({name: wikiName(path, paths), label: noteLabel(path)}))
    if (query && !/[[\]|#\n]/.test(query) && !found.some(note => note.name.toLowerCase() === query.toLowerCase()))
      found.push({name: query, label: `${query} (note à créer)`})
    active = Math.min(active, Math.max(found.length - 1, 0))
    list.replaceChildren(...found.map((note, index) => {
      const option = element('li', {id: `ardoisix-wiki-option-${index}`, textContent: note.label, className: index === active ? 'active' : ''})
      option.setAttribute('role', 'option')
      option.setAttribute('aria-selected', String(index === active))
      option.addEventListener('pointerdown', event => event.preventDefault())
      option.addEventListener('click', () => close(note.name))
      return option
    }))
    if (found.length) search.setAttribute('aria-activedescendant', `ardoisix-wiki-option-${active}`)
    else search.removeAttribute('aria-activedescendant')
  }
  search.addEventListener('input', () => { active = 0; show() })
  search.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(null) }
    else if (event.key === 'Enter') { event.preventDefault(); if (found[active]) close(found[active].name) }
    else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      if (!found.length) return
      active = (active + (event.key === 'ArrowDown' ? 1 : -1) + found.length) % found.length
      show()
      list.children[active]?.scrollIntoView({block: 'nearest'})
    }
  })
  const box = anchor.getBoundingClientRect()
  Object.assign(panel.style, {position: 'fixed', top: `${box.bottom + 4}px`, left: `${Math.max(8, Math.min(box.left, innerWidth - 430))}px`, insetInlineEnd: 'auto'})
  document.body.append(panel)
  document.addEventListener('pointerdown', outside, true)
  show()
  search.focus()
}

/**
 * The menu of the sketch tool: where this sketch goes, in the note or in a file, whatever the
 * vault settings say; `actions.drawingPlace()` names the place they give, marked.
 */
function sketchMenu(anchor, actions) {
  document.querySelector('.ardoisix-sketch-menu')?.remove()
  const menu = element('div', {className: 'ardoisix-sketch-menu'})
  menu.setAttribute('role', 'menu')
  menu.setAttribute('aria-label', 'Où mettre ce croquis')
  const close = () => { menu.remove(); document.removeEventListener('pointerdown', outside, true); anchor.focus() }
  const outside = event => { if (!menu.contains(event.target) && event.target !== anchor) close() }
  const usual = actions.drawingPlace?.()
  const items = [['note', 'Croquis dans la note'], ['file', 'Croquis dans un fichier']].map(([where, label]) => {
    const item = element('button', {type: 'button', textContent: `${where === usual ? '✓ ' : ''}${label}`})
    item.setAttribute('role', 'menuitem')
    item.addEventListener('click', () => { close(); actions.drawing(where) })
    return item
  })
  menu.append(...items)
  menu.addEventListener('keydown', event => {
    const at = items.indexOf(document.activeElement)
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close() }
    else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      items[(at + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length].focus()
    }
  })
  const box = anchor.getBoundingClientRect()
  Object.assign(menu.style, {position: 'fixed', top: `${box.bottom + 4}px`, left: `${Math.max(8, Math.min(box.left, innerWidth - 240))}px`})
  document.body.append(menu)
  document.addEventListener('pointerdown', outside, true)
  items[0].focus()
}

function ownTool(tool, editor, actions) {
  if (tool.id === 'equation' && !actions.equation) return null
  if (tool.id === 'drawing' && !actions.drawing) return null
  const button = element('button', {type: 'button', textContent: tool.text, title: tool.label, className: `ardoisix-tool-${tool.id}`})
  button.setAttribute('aria-label', tool.label)
  if (tool.id === 'wikilink') button.addEventListener('click', () => wikilink(editor, button))
  if (tool.id === 'equation') button.addEventListener('click', () => actions.equation?.())
  if (tool.id !== 'drawing') return button
  // A sketch goes where the vault settings say; ▾ chooses otherwise for this one.
  button.addEventListener('click', () => actions.drawing())
  if (!actions.drawingPlaces) return button
  const more = element('button', {type: 'button', textContent: '▾', title: 'Où mettre ce croquis', className: 'ardoisix-tool-drawing-place'})
  more.setAttribute('aria-label', 'Où mettre ce croquis')
  more.setAttribute('aria-haspopup', 'menu')
  more.addEventListener('click', () => sketchMenu(more, actions))
  const group = element('span', {className: 'ardoisix-tool-group'}, button, more)
  group.setAttribute('role', 'group')
  group.setAttribute('aria-label', tool.label)
  return group
}

/** Closes the formatting panel open on a phone, if any. */
let closeOpenPanel = null

/**
 * For a host's own back button (Android): close the formatting panel, keeping the keyboard
 * hidden and the caret, and tell whether one was open.
 */
export function closeFormatPanel() {
  if (!closeOpenPanel) return false
  closeOpenPanel()
  return true
}

/** Tools never take the focus: the editor keeps its caret and selection, and the keyboard stays as it is. */
function keepFocus(node) {
  const hold = event => { if (event.target.closest('button')) event.preventDefault() }
  node.addEventListener('pointerdown', hold)
  node.addEventListener('mousedown', hold)
}

/** The button of a tool of the format bar (the sketch tool is a group). */
const toolButton = node => node?.matches?.('button') ? node : node?.querySelector?.('button')

/** Names of the paragraph styles in the panel. */
const STYLE_NAMES = {normal: 'Corps', h1: 'Titre 1', h2: 'Titre 2', h3: 'Titre 3', h4: 'Titre 4', h5: 'Titre 5'}

/**
 * On a phone, the bar above the on-screen keyboard and the formatting panel shown in its
 * place (inputmode="none" hides the keyboard and keeps the caret). The panel holds the tools
 * of the format bar, run through their buttons: their commands and pressed states are the
 * editor's own.
 */
function phoneTools(editor, tools, original, actions) {
  const view = editor.view
  const dom = view.dom
  const host = editor.element
  const button = (label, glyph, className, run) => {
    const node = element('button', {type: 'button', textContent: glyph, title: label, className})
    node.setAttribute('aria-label', label)
    node.addEventListener('click', run)
    return node
  }

  // --- The formatting panel -----------------------------------------------------------
  const panel = element('div', {className: 'ardoisix-format-panel'})
  panel.setAttribute('role', 'group')
  panel.setAttribute('aria-label', 'Mise en forme')
  keepFocus(panel)
  const shown = []
  // The list of paragraph styles is in the format bar when chosen, otherwise in the editor's own bar.
  const select = tools.get('style') ?? original.querySelector('select')
  if (select) {
    const row = element('div', {className: 'ardoisix-format-panel-styles'})
    for (const value of panelStyles([...select.options].map(option => option.value))) {
      const node = button(STYLE_NAMES[value], STYLE_NAMES[value], `ardoisix-panel-style-${value}`, () => {
        select.value = value
        select.dispatchEvent(new Event('change', {bubbles: true}))
        later()
      })
      shown.push({node, pressed: () => select.value === value})
      row.append(node)
    }
    panel.append(row)
  }
  const indent = {outdent: 'para.indentLess', indent: 'para.indentMore'}
  const all = [...original.querySelectorAll('button')]
  const row = element('div', {className: 'ardoisix-format-panel-tools'})
  for (const id of PANEL_TOOLS) {
    const target = indent[id]
      ? all.find(node => node.getAttribute('aria-label') === translate(indent[id]) || node.title === translate(indent[id]))
      : toolButton(tools.get(id))
    if (!target) continue
    const label = target.getAttribute('aria-label') || target.title
    const glyph = FORMAT_TOOLS.find(tool => tool.id === id)?.glyph ?? target.textContent
    const node = button(label, glyph, `ardoisix-panel-${id}`, () => { target.click(); later() })
    if (target.hasAttribute('aria-pressed')) shown.push({node, pressed: () => target.getAttribute('aria-pressed') === 'true'})
    row.append(node)
  }
  panel.append(row)
  const refresh = () => { for (const {node, pressed} of shown) node.setAttribute('aria-pressed', String(pressed())) }
  let frame = 0
  const later = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(refresh) }

  // --- Showing and hiding the keyboard and the panel -----------------------------------
  let open = false
  const root = document.documentElement
  const keyboard = mode => dom.setAttribute('inputmode', mode)
  /** The keyboard again at the caret kept: a new focus makes the system show it. */
  const showKeyboard = () => {
    const selection = view.state.selection
    keyboard('text')
    dom.blur()
    dom.focus({preventScroll: true})
    view.dispatch(view.state.tr.setSelection(selection).setMeta('addToHistory', false))
  }
  const back = () => close({keyboard: false, history: false})
  function show() {
    if (open || !view.editable) return
    const measured = parseFloat(getComputedStyle(root).getPropertyValue('--ardoisix-keyboard-height')) || 0
    root.style.setProperty('--ardoisix-panel', `${panelHeight(measured, globalThis.visualViewport?.height ?? innerHeight)}px`)
    keyboard('none')
    open = true
    host.classList.add('ardoisix-panel-open')
    document.body.classList.add('ardoisix-formatting')
    formatKey.textContent = 'ABC'
    formatKey.title = 'Clavier'
    formatKey.setAttribute('aria-label', 'Clavier')
    formatKey.setAttribute('aria-pressed', 'true')
    // The panel of another editor gives way, leaving its step of the history to this one.
    closeOpenPanel?.({history: false})
    closeOpenPanel = options => close({keyboard: false, ...options})
    // The back button of Android goes back one step: the panel closes first.
    if (!history.state?.ardoisixPanel) history.pushState({...history.state, ardoisixPanel: true}, '')
    addEventListener('popstate', back)
    document.addEventListener('selectionchange', later)
    refresh()
  }
  function close({keyboard: again, history: step = true}) {
    if (!open) return
    open = false
    closeOpenPanel = null
    removeEventListener('popstate', back)
    document.removeEventListener('selectionchange', later)
    if (step && history.state?.ardoisixPanel) history.back()
    host.classList.remove('ardoisix-panel-open')
    document.body.classList.remove('ardoisix-formatting')
    root.style.removeProperty('--ardoisix-panel')
    const entry = KEYBOARD_BAR.find(item => item.id === 'format')
    formatKey.textContent = entry.glyph
    formatKey.title = entry.label
    formatKey.setAttribute('aria-label', entry.label)
    formatKey.setAttribute('aria-pressed', 'false')
    if (again) showKeyboard()
  }
  // Touching the text brings the keyboard back where touched.
  dom.addEventListener('pointerdown', () => {
    if (open) close({keyboard: false})
    if (dom.getAttribute('inputmode') === 'none') keyboard('text')
  }, true)
  dom.addEventListener('blur', () => { if (!open && dom.getAttribute('inputmode') === 'none') dom.removeAttribute('inputmode') })
  host.addEventListener('keydown', event => { if (open && event.key === 'Escape') { event.preventDefault(); close({keyboard: true}) } })

  // --- Insérer ------------------------------------------------------------------------
  const inserts = () => INSERT_TOOLS.map(id => {
    if (id === 'drawing' && actions.drawing) return {id, label: FORMAT_TOOLS.find(tool => tool.id === id).label, run: () => actions.drawing()}
    if (id === 'equation' && actions.equation) return {id, label: 'Équation', run: () => actions.equation()}
    const target = toolButton(tools.get(id))
    return target && {id, label: id === 'table' ? 'Tableau' : target.getAttribute('aria-label') || target.title, run: () => target.click()}
  }).filter(Boolean)
  function insertMenu(anchor) {
    document.querySelector('.ardoisix-insert-menu')?.remove()
    const menu = element('div', {className: 'ardoisix-insert-menu'})
    menu.setAttribute('role', 'menu')
    menu.setAttribute('aria-label', 'Insérer')
    keepFocus(menu)
    const quit = () => { menu.remove(); document.removeEventListener('pointerdown', outside, true); removeEventListener('keydown', key, true) }
    const outside = event => { if (!menu.contains(event.target) && !anchor.contains(event.target)) quit() }
    const key = event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); quit() } }
    for (const item of inserts()) {
      const node = element('button', {type: 'button', textContent: item.label})
      node.setAttribute('role', 'menuitem')
      node.addEventListener('click', () => { quit(); item.run() })
      menu.append(node)
    }
    const box = anchor.getBoundingClientRect()
    Object.assign(menu.style, {position: 'fixed', bottom: `${innerHeight - box.top + 4}px`, left: `${Math.max(8, Math.min(box.left, innerWidth - 248))}px`})
    document.body.append(menu)
    document.addEventListener('pointerdown', outside, true)
    addEventListener('keydown', key, true)
  }

  // --- The bar ------------------------------------------------------------------------
  const commands = () => actions.commands ?? globalThis.ardoisixVault?.openCommands
  const runs = {
    insert: node => insertMenu(node),
    commands: () => { close({keyboard: false}); commands()?.() },
    wikilink: node => wikilink(editor, node),
    undo: () => toolButton(tools.get('undo'))?.click(),
    redo: () => toolButton(tools.get('redo'))?.click(),
    format: () => open ? close({keyboard: true}) : show(),
    close: () => { close({keyboard: false}); keyboard('none') },
  }
  const bar = element('div', {className: 'ardoisix-keyboard-bar'})
  bar.setAttribute('role', 'toolbar')
  bar.setAttribute('aria-label', 'Saisie sur téléphone')
  keepFocus(bar)
  let formatKey
  for (const entry of KEYBOARD_BAR) {
    const node = button(entry.label, entry.glyph, `ardoisix-key-${entry.id}`, () => { runs[entry.id](node); if (open) later() })
    if (entry.id === 'format') { formatKey = node; node.setAttribute('aria-pressed', 'false') }
    if (entry.id === 'insert') node.setAttribute('aria-haspopup', 'menu')
    if (entry.id === 'commands') node.hidden = !commands()
    bar.append(node)
  }
  host.append(bar, panel)
}

/**
 * Give the visual editor `editor` the format bar; `actions.equation` inserts an equation,
 * `actions.drawing(where)`, when the interface draws, a sketch where the vault settings say or
 * at `where` (`note`, `file`), offered by ▾ when `actions.drawingPlaces`. On a phone,
 * `actions.commands` (or the vault's `openCommands`) opens the command palette from the bar
 * above the on-screen keyboard.
 */
export async function mountFormatBar(editor, actions = {}) {
  const host = editor?.element
  const original = host?.querySelector('.toolbar[role=toolbar]:not(.table-bar):not(.ardoisix-format-bar)')
  if (!original || original.classList.contains('ardoisix-pwo-toolbar')) return
  translate ??= await import(modules.locale).then(locale => locale.t).catch(() => key => key)
  if (!original.isConnected) return
  const tools = new Map()
  const buttons = [...original.querySelectorAll('button')]
  for (const tool of FORMAT_TOOLS) {
    let node
    if (['image','diagram'].includes(tool.id) && actions[tool.id]) {
      node = element('button', {type:'button', title:tool.label, textContent:tool.id === 'image' ? '🖼' : '◇'})
      node.setAttribute('aria-label',tool.label)
      node.addEventListener('click',actions[tool.id])
    } else if (tool.source === 'own') node = ownTool(tool, editor, actions)
    else if (tool.key === 'style') node = original.querySelector('select')
    else {
      const label = translate(tool.key)
      node = buttons.find(button => button.getAttribute('aria-label') === label || button.title === label)
    }
    if (node) tools.set(tool.id, node)
  }
  const bar = element('div', {className: 'toolbar ardoisix-format-bar'})
  bar.setAttribute('role', 'toolbar')
  bar.setAttribute('aria-label', 'Barre de mise en forme')
  // Tools never take the focus: the editor keeps its selection.
  bar.addEventListener('mousedown', event => { if (event.target.closest('button')) event.preventDefault() })
  original.classList.add('ardoisix-pwo-toolbar')
  original.after(bar)
  const entry = {element: bar, render: () => bar.replaceChildren(...settings.items.map(id => tools.get(id)).filter(Boolean))}
  bars.set(bar, entry)
  entry.render()
  if (editor.view?.dom) phoneTools(editor, tools, original, actions)
}
