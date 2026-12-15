// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later

// The ⋯ menu of the open note: modes, reading beside, actions on the note (rename,
// duplicate, delete through the same checks as the notes tree), find and replace,
// copying its path or link, and for a plain Markdown folder, opening its file with the
// default application or showing it in the file manager.

import {sourceFormat} from './ardoisix-source-model.mjs'
import {linkText} from './ardoisix-property-links-model.mjs'
import {placeChange, placeOf, renameArgument, titleChange, titleOf} from './ardoisix-note-title-model.mjs'

const APPLE = /Mac|iPad|iPhone/.test(globalThis.navigator?.platform ?? '')

function element(tag, properties = {}, ...children) {
  const node = Object.assign(document.createElement(tag), properties)
  node.append(...children.filter(child => child !== null && child !== undefined && child !== false))
  return node
}


/**
 * `shell` is the bridge of the notes interface ({current, inspect, run, idOf}); `gate`
 * opens files of a plain folder; `find(replace)` opens the find bar of the editor and
 * `insertTemplate()` the choice of a template to insert.
 */
export function mountNoteMenu({shell, gate, kind, find, insertTemplate, allowTitleRename = true, say = () => {}}) {
  const deskbar = document.querySelector('#notebook .deskbar')
  if (!deskbar || !shell?.inspect || deskbar.querySelector('.ardoisix-note-more')) return null
  const more = element('button', {type: 'button', className: 'ardoisix-note-more', textContent: '⋯', title: 'Actions de la note'})
  more.setAttribute('aria-label', 'Actions de la note')
  more.setAttribute('aria-haspopup', 'menu')
  const toggle = deskbar.querySelector('.ardoisix-dock-toggle[data-side=right]')
  if (toggle) toggle.before(more)
  else deskbar.append(more)
  const lifetime = new AbortController()
  const options = {signal:lifetime.signal}
  let menu = null

  // The source mode is named after the language of the open file: Markdown, JSON, YAML.
  const sourceButton = document.querySelector('#note-modes [data-mode=code]')
  const nameSource = () => {
    const format = sourceFormat(shell.current?.())
    if (!sourceButton || sourceButton.getAttribute('aria-label') === format) return
    if (!sourceButton.querySelector('svg')) sourceButton.textContent = format
    sourceButton.setAttribute('aria-label', format)
    sourceButton.title = `${format} · modifier le code`
  }
  // The title above the note, its file name: a click or Enter on it edits it in place, to
  // rename the note, or to move it by writing its folders (`Projets/Idées`).
  if (allowTitleRename) document.addEventListener('click', event => {
    const title = event.target.closest?.('#view .note-file-title')
    if (title) void editTitle(title)
  }, options)
  if (allowTitleRename) document.addEventListener('keydown', event => {
    const title = event.target.closest?.('#view .note-file-title')
    if (title && (event.key === 'Enter' || event.key === 'F2')) { event.preventDefault(); void editTitle(title) }
  }, options)
  const view = document.getElementById('view')
  const focusable = () => {
    const title = view?.querySelector(':scope > * > .note-file-title:not([tabindex]), .note-file-title:not([tabindex])')
    if (!title) return
    title.tabIndex = 0
    title.title = 'Renommer ou déplacer la note'
  }
  const titles = new MutationObserver(focusable)
  if (allowTitleRename && view) {titles.observe(view, {childList:true,subtree:true}); focusable()}

  async function editTitle(title) {
    const notePath = title.closest('[data-note-path]')?.dataset.notePath ?? shell.current?.()
    if (!notePath || title.querySelector('input')) return
    const info = await shell.inspect(notePath).catch(() => null)
    if (!info?.ok || !info.actions.includes('rename')) return
    const before = titleOf(notePath)
    const input = element('input', {type: 'text', value: before, spellcheck: false, className: 'ardoisix-title-input'})
    input.setAttribute('aria-label', 'Nouveau nom de la note (Dossier/Nom pour la déplacer)')
    title.replaceChildren(input)
    input.select()
    let done = false
    const finish = async keep => {
      if (done) return
      done = true
      const change = keep ? titleChange(notePath, input.value) : null
      if (change) {
        const result = await shell.run('rename', notePath, info.token, renameArgument(change)).catch(() => null)
        if (result?.ok) return
        if (result?.message) say(result.message)
      } else if (keep && input.value.includes('/')) say('Chemin invalide : un dossier du coffre, puis le nom.')
      if (title.isConnected) { title.textContent = before; title.focus() }
    }
    input.addEventListener('keydown', event => {
      event.stopPropagation()
      if (event.key === 'Enter') { event.preventDefault(); void finish(true) }
      else if (event.key === 'Escape') { event.preventDefault(); void finish(false) }
    })
    input.addEventListener('blur', () => void finish(true))
  }

  const path = document.getElementById('path')
  const names = new MutationObserver(nameSource)
  if (path) names.observe(path, {childList: true, characterData: true, subtree: true})
  nameSource()

  function close(focus = true) {
    if (!menu) return
    menu.remove()
    menu = null
    more.setAttribute('aria-expanded', 'false')
    document.removeEventListener('pointerdown', outside, true)
    if (focus) more.focus()
  }
  function outside(event) {
    if (menu && !menu.contains(event.target) && event.target !== more) close(false)
  }

  async function open() {
    const path = shell.current?.()
    if (!path) return say('Aucune note ouverte.')
    const info = await shell.inspect(path).catch(() => null)
    if (lifetime.signal.aborted || path !== shell.current() || menu) return
    const allowed = new Set(info?.ok ? info.actions : [])
    const run = async (action, value) => {
      close()
      const result = await shell.run(action, path, info.token, value).catch(() => null)
      if (result && !result.ok && result.message) say(result.message)
      return result
    }
    const modes = [['visual', 'Mode visuel'], ['code', `Mode ${sourceFormat(path)}`], ['reading', 'Mode lecture']]
    const modeButton = mode => document.querySelector(`#note-modes [data-mode=${mode}]`)
    const items = [
      ...modes.map(([mode, label]) => ({label, role: 'menuitemradio', checked: modeButton(mode)?.getAttribute('aria-pressed') === 'true',
        disabled: modeButton(mode)?.disabled, run: () => { close(); modeButton(mode)?.click() }})),
      'separator',
      {label: 'Lire à côté', run: () => { close(); document.getElementById('split-reading')?.click() }},
      {label: 'Ouvrir à droite', disabled: !allowed.has('right'), run: () => run('right')},
      'separator',
      {label: 'Renommer ou déplacer…', disabled: !allowed.has('rename'), run: () => rename()},
      {label: 'Dupliquer', disabled: !allowed.has('duplicate'), run: () => run('duplicate')},
      'separator',
      {label: 'Chercher dans la note…', disabled:!find, keys: APPLE ? '⌘ F' : 'Ctrl+F', run: () => { close(false); find(false) }},
      {label: 'Remplacer…', disabled:!find, run: () => { close(false); find(true) }},
      ...(insertTemplate ? [{label: 'Insérer un modèle…', run: () => { close(false); insertTemplate() }}] : []),
      'separator',
      {label: 'Copier le chemin', run: () => copy(path, 'Chemin copié.')},
      {label: 'Copier le lien de la note', run: () => copy(linkText(path, shell.notes?.() ?? [path]), 'Lien copié.')},
      ...(kind === 'folder' ? [
        'separator',
        {label: 'Ouvrir avec l’application par défaut', run: () => external(gate.openNoteFile, 'Note ouverte avec l’application par défaut.')},
        {label: APPLE ? 'Révéler dans le Finder' : 'Afficher dans le gestionnaire de fichiers', run: () => external(gate.revealNote, 'Fichier affiché.')},
      ] : []),
      'separator',
      {label: 'Supprimer la note…', danger: true, disabled: !allowed.has('delete'), run: () => {
        close()
        if (confirm(`Supprimer « ${path} » ? ${kind === 'folder' ? 'Le fichier va dans la corbeille du dossier.' : ''}`)) void run('delete')
      }},
    ]
    async function copy(text, done) {
      close()
      try { await navigator.clipboard.writeText(text); say(done) } catch { say('Copie impossible.') }
    }
    async function external(action, done) {
      close()
      const noteId = shell.idOf?.(path)
      const result = noteId ? await action(noteId) : {kind: 'invalid'}
      say(result?.kind === 'opened' ? done : 'Ouverture du fichier impossible.')
    }
    // The vault path of the note without extension: a new name renames it, other folders
    // move it (a name alone to the top of the vault); its links follow either way.
    function rename() {
      const input = element('input', {type: 'text', value: placeOf(path), spellcheck: false})
      input.setAttribute('aria-label', 'Nouveau chemin de la note (Dossier/Nom)')
      const form = element('form', {className: 'ardoisix-note-rename'}, input,
        element('button', {type: 'submit', textContent: 'Valider'}))
      form.addEventListener('submit', event => {
        event.preventDefault()
        const change = placeChange(path, input.value)
        if (change) void run('rename', renameArgument(change))
        else if (input.value.trim() && input.value.trim() !== placeOf(path)) say('Chemin invalide : un dossier du coffre, puis le nom.')
        else close()
      })
      menu.replaceChildren(form)
      input.select()
    }

    close(false)
    menu = element('div', {className: 'ardoisix-note-menu', role: 'menu'})
    menu.setAttribute('aria-label', 'Actions de la note')
    for (const item of items) {
      if (item === 'separator') {
        if (menu.lastElementChild && !menu.lastElementChild.matches('hr')) menu.append(element('hr', {role: 'separator'}))
        continue
      }
      const button = element('button', {type: 'button', className: item.danger ? 'danger' : '', disabled: Boolean(item.disabled)},
        element('span', {className: 'check', textContent: item.checked ? '✓' : ''}),
        element('span', {className: 'label', textContent: item.label}),
        item.keys ? element('kbd', {textContent: item.keys}) : null)
      button.setAttribute('role', item.role ?? 'menuitem')
      if (item.role === 'menuitemradio') button.setAttribute('aria-checked', String(Boolean(item.checked)))
      button.addEventListener('click', item.run)
      menu.append(button)
    }
    menu.addEventListener('keydown', event => {
      const buttons = [...menu.querySelectorAll('button:not(:disabled)')]
      const at = buttons.indexOf(document.activeElement)
      const next = {ArrowDown: buttons[(at + 1) % buttons.length], ArrowUp: buttons[(at - 1 + buttons.length) % buttons.length],
        Home: buttons[0], End: buttons.at(-1)}[event.key]
      if (event.key === 'Escape') { event.preventDefault(); close() }
      else if (next && !event.target.matches('input')) { event.preventDefault(); next.focus() }
    })
    document.body.append(menu)
    const rect = more.getBoundingClientRect()
    menu.style.top = `${Math.min(rect.bottom + 4, innerHeight - menu.offsetHeight - 8)}px`
    menu.style.left = `${Math.max(8, Math.min(rect.right - menu.offsetWidth, innerWidth - menu.offsetWidth - 8))}px`
    more.setAttribute('aria-expanded', 'true')
    document.addEventListener('pointerdown', outside, true)
    menu.querySelector('button:not(:disabled)')?.focus()
  }

  more.addEventListener('click', () => menu ? close() : void open())
  return {open,dispose(){ lifetime.abort(); names.disconnect(); titles.disconnect(); close(false); more.remove() }}
}
