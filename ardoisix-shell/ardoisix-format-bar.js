// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * The format bar of the visual editor: the tools chosen in the settings, in their order.
 * Tools of the editor of Progressive Web Office are moved from its own bar, kept hidden,
 * so that they keep their commands and pressed states; the wikilink and equation tools
 * are Ardoisix's.
 */

import modules from './modules.js'
import {FORMAT_TOOLS, formatBarItems, formatBarMode, wikiName} from './ardoisix-format-bar-model.mjs'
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

/**
 * Give the visual editor `editor` the format bar; `actions.equation` inserts an equation,
 * `actions.drawing(where)`, when the interface draws, a sketch where the vault settings say or
 * at `where` (`note`, `file`), offered by ▾ when `actions.drawingPlaces`.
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
}
