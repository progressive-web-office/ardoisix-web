// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * A button that chooses a note: it shows the chosen note and opens a search field
 * over the notes, read only when it opens, whose results are shown by chunks.
 */

import {appendByChunks} from './ardoisix-chunks.js'
import {matchNotes, noteLabel} from './ardoisix-note-picker-model.mjs'

/** Results shown at once, and added at each step. */
export const PICKER_CHUNK = 50
let pickers = 0

/**
 * @param {{id: string, value: () => string, notes: () => string[], choose: (path: string) => void,
 *   none?: string, templatesFirst?: boolean | string | (() => boolean | string)}} options
 */
export function createNotePicker({id, value, notes, choose, none = 'Aucune', templatesFirst = false}) {
  const listId = `ardoisix-note-picker-${++pickers}`
  const root = document.createElement('div')
  root.className = 'ardoisix-note-picker'
  const button = document.createElement('button')
  button.type = 'button'
  button.id = id
  button.className = 'ardoisix-note-picker-button'
  button.setAttribute('aria-haspopup', 'listbox')
  button.setAttribute('aria-expanded', 'false')
  const shown = document.createElement('span')
  button.append(shown)
  root.append(button)
  let panel = null
  let generation = 0

  const refresh = () => {
    const current = value() ?? ''
    shown.textContent = current ? noteLabel(current) : none
    button.title = current || none
  }

  const close = (focus = true) => {
    if (!panel) return
    panel.remove()
    panel = null
    button.setAttribute('aria-expanded', 'false')
    document.removeEventListener('pointerdown', outside, true)
    if (focus) button.focus()
  }
  const outside = event => { if (!root.contains(event.target)) close(false) }

  const open = () => {
    if (panel) return close()
    const all = notes() ?? []
    panel = document.createElement('div')
    panel.className = 'ardoisix-note-picker-panel'
    const search = document.createElement('input')
    search.type = 'search'
    search.setAttribute('role', 'combobox')
    search.setAttribute('aria-label', 'Rechercher une note')
    search.setAttribute('aria-controls', listId)
    search.setAttribute('aria-expanded', 'true')
    search.setAttribute('aria-autocomplete', 'list')
    search.placeholder = `Rechercher parmi ${all.length} notes…`
    const list = document.createElement('ul')
    list.id = listId
    list.setAttribute('role', 'listbox')
    list.setAttribute('aria-label', 'Notes')
    const count = document.createElement('p')
    count.className = 'ardoisix-note-picker-count'
    count.setAttribute('aria-live', 'polite')
    panel.append(search, list, count)
    root.append(panel)
    button.setAttribute('aria-expanded', 'true')
    document.addEventListener('pointerdown', outside, true)

    const option = (path, text) => {
      const item = document.createElement('li')
      item.setAttribute('role', 'option')
      item.id = `${listId}-${list.querySelectorAll('[role="option"]').length}`
      item.dataset.path = path
      item.textContent = text
      item.setAttribute('aria-selected', String(path === (value() ?? '')))
      item.addEventListener('click', () => pick(path))
      return item
    }
    const options = () => [...list.querySelectorAll('[role="option"]')]
    const activate = item => {
      for (const other of options()) other.classList.toggle('active', other === item)
      if (item) { search.setAttribute('aria-activedescendant', item.id); item.scrollIntoView({block: 'nearest'}) }
      else search.removeAttribute('aria-activedescendant')
    }
    const render = async () => {
      const mine = ++generation
      // The templates folder chosen may change while the picker exists.
      const found = matchNotes(all, search.value, {templatesFirst: typeof templatesFirst === 'function' ? templatesFirst() : templatesFirst})
      list.replaceChildren(option('', none))
      count.textContent = `${found.length} note${found.length > 1 ? 's' : ''}`
      await appendByChunks(list, found, path => option(path, noteLabel(path)), {
        size: PICKER_CHUNK,
        label: remaining => `Afficher plus (${remaining} restantes)`,
      })
      if (mine === generation) activate(options()[search.value.trim() ? 1 : 0] ?? options()[0])
    }
    const pick = path => { choose(path); refresh(); close() }
    let pending = 0
    search.addEventListener('input', () => {
      cancelAnimationFrame(pending)
      pending = requestAnimationFrame(() => void render())
    })
    search.addEventListener('keydown', event => {
      const items = options()
      const index = items.findIndex(item => item.classList.contains('active'))
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault()
        const next = items[Math.max(0, Math.min(items.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1)))]
        activate(next)
        if (next === items.at(-1)) list.querySelector('.ardoisix-chunk-more button')?.click()
      } else if (event.key === 'Enter') {
        event.preventDefault()
        if (items[index]) pick(items[index].dataset.path)
      } else if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        close()
      }
    })
    void render()
    search.focus()
  }

  button.addEventListener('click', open)
  refresh()
  return {element: root, refresh, close}
}
