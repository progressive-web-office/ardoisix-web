// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later

// Code blocks in the PWO notes editor: the language shown at the top right of each
// block, a field to change it while the caret is inside, fences typed as Markdown
// and Markdown pasted as plain text. The editor is the ProseMirror view of the
// pinned PWO DocumentEditor; code blocks are paragraphs with the `code` style.
import modules from './modules.js'
import {fenceOpening, languageChoices, languageLine, shouldConvertPaste, validLanguage} from './ardoisix-code-model.mjs'

// Markdown renderers, loaded with the first editor so that the unlock screen stays light.
let renderers, loaded
let fields = 0
function loadRenderers() {
  renderers ??= Promise.all([modules.reader, modules.html, modules.model].map(name => import(name)))
    .then(([reader, html, model]) => { loaded = {reader, html, model} }, () => { renderers = undefined })
  return renderers
}

/** Copy the languages of code blocks onto the rendered `pre` elements, in order. */
export function annotateCode(root, languages) {
  const blocks = root.querySelectorAll('pre')
  if (blocks.length !== languages.length) return
  blocks.forEach((pre, index) => { if (languages[index]) pre.dataset.codeInfo = languages[index] })
}

/** Markdown as clipboard HTML that the editor parses with its own schema. */
function markdownToHtml(text, {reader, html, model}) {
  const doc = reader.readMarkdown(text)
  const paragraphs = model.allParagraphs(doc.blocks)
  // The HTML renderer drops wiki destinations: pass them as fragment markers.
  const wiki = new Map()
  let seq = 0
  for (const run of paragraphs.flatMap(paragraph => paragraph.runs ?? [])) {
    if (!run.link?.startsWith('wiki:')) continue
    const marker = `#ardoisix-paste-${++seq}`
    wiki.set(marker, run.link)
    run.link = marker
  }
  const fragment = html.blocksToDom(doc.blocks, document, () => undefined, doc.references)
  for (const link of fragment.querySelectorAll('a[href^="#ardoisix-paste-"]')) {
    const target = wiki.get(link.getAttribute('href'))
    if (target) link.setAttribute('href', target)
  }
  annotateCode(fragment, paragraphs.filter(paragraph => paragraph.style === 'code').map(paragraph => paragraph.codeInfo ?? null))
  const wrapper = document.createElement('div')
  wrapper.append(fragment)
  if (!wrapper.firstElementChild) return null
  // A plain paragraph at either end joins the text around the caret.
  const open = node => node?.tagName === 'P' ? 1 : 0
  wrapper.dataset.pmSlice = `${open(wrapper.firstElementChild)} ${open(wrapper.lastElementChild)} []`
  return wrapper.outerHTML
}

const isCode = node => node?.type.name === 'paragraph' && node.attrs.style === 'code'

/** Attach the code block behaviour to a mounted DocumentEditor. */
const APPLE = /Mac|iPad|iPhone/.test(globalThis.navigator?.platform ?? '')
let activeEditor = null

/**
 * Open the equation editor (MathLive) to insert an equation at the caret of an editor,
 * centred on its own line when `display` is true.
 */
async function openEquation(editor, display) {
  if (!editor?.view?.editable || typeof editor.editMath !== 'function') return
  // The editor's dialog starts inline: tick "display" as soon as it is added.
  const watch = display ? new MutationObserver(() => {
    const box = editor.element.querySelector('dialog.equation-dialog #eq-display')
    if (box) { box.checked = true; watch.disconnect() }
  }) : null
  watch?.observe(editor.element, {childList: true})
  try { await editor.editMath() } finally { watch?.disconnect() }
}

/** Open the find bar of the editor used last, to replace when `replace` is true. */
export function findInNote(replace = false) {
  if (activeEditor?.element?.isConnected) activeEditor.findBar?.open(replace)
}

// The native and browser mount hooks supply the actual visual editor during shell.open().
const dailyOpenings = new WeakMap()

export function captureDailyEditor(editor) {
  const opening = dailyOpenings.get(globalThis.ardoisixShell?.host)
  if (opening && editor.element.closest('[data-note-path]')?.dataset.notePath === opening.path) {
    opening.editor = editor
    opening.doc = editor.view.state.doc
  }
}

/** Focus only the editor mounted by this successful create-and-open operation. */
export async function openCreatedDailyNote(shell, path) {
  const opening = {path}
  dailyOpenings.set(shell.host, opening)
  try {
    const opened = await shell.open(path)
    const editor = opening.editor
    if (opened && editor?.element.isConnected && !editor.view.isDestroyed &&
        dailyOpenings.get(shell.host) === opening && globalThis.ardoisixShell?.host === shell.host &&
        shell.current?.() === path && editor.view.state.doc === opening.doc) {
      placeCaretBelow(editor)
    }
    return opened
  } finally {
    if (dailyOpenings.get(shell.host) === opening) dailyOpenings.delete(shell.host)
  }
}

let caretBelow = null

/**
 * Put the caret on an empty line under the last block of the note at `path` the next
 * time an editor shows it (a new daily note: under its date heading).
 */
export function caretBelowOnOpen(path) {
  caretBelow = {path, until: Date.now() + 10_000}
}

function placeCaretBelow(editor) {
  const view = editor.view
  if (!view?.editable || view.isDestroyed) return
  const doc = view.state.doc
  const last = doc.lastChild
  let tr = view.state.tr
  let target = doc.content.size
  const type = doc.type.schema.nodes.paragraph
  const plain = node => node.type === type && node.content.size === 0 && (node.attrs?.style ?? 'normal') === 'normal'
  if (!last || !plain(last)) {
    const paragraph = type?.createAndFill(type.spec.attrs?.style ? {style: 'normal'} : null)
    if (!paragraph) return
    tr = tr.insert(doc.content.size, paragraph)
    target = doc.content.size + 1
  } else {
    target = doc.content.size - 1
  }
  const Selection = view.state.selection.constructor
  tr = tr.setSelection(Selection.near(tr.doc.resolve(target)))
  view.dispatch(tr.scrollIntoView())
  view.focus()
}

/** The editor used last, while it is shown. */
export const currentEditor = () => activeEditor?.element?.isConnected ? activeEditor : null

/** Insert an equation in the editor used last (palette command). */
export function insertEquation(display = false) {
  if (activeEditor?.element?.isConnected) void openEquation(activeEditor, display)
}

export function enhanceEditor(editor) {
  const view = editor?.view
  const host = editor?.element
  if (!view || !host) return
  void loadRenderers()
  activeEditor = editor
  captureDailyEditor(editor)
  host.addEventListener('focusin', () => { activeEditor = editor })
  const shown = host.closest('[data-note-path]')?.dataset.notePath
  if (caretBelow && Date.now() < caretBelow.until && shown === caretBelow.path) {
    caretBelow = null
    setTimeout(() => placeCaretBelow(editor), 0)
  }

  // --- Equations: Mod+Shift+M inline, Mod+Shift+E centred; Enter edits the selected one -
  // (Mod+M of the editor is taken by the system on macOS: it minimises the window.)
  host.addEventListener('keydown', event => {
    if (!view.editable || event.isComposing || !view.dom.contains(event.target)) return
    const mod = APPLE ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey
    if (mod && event.shiftKey && !event.altKey && (event.code === 'KeyM' || event.code === 'KeyE')) {
      event.preventDefault()
      event.stopPropagation()
      void openEquation(editor, event.code === 'KeyE')
      return
    }
    const {selection} = view.state
    if (!mod && !event.altKey && (event.key === 'Enter' || event.key === ' ') && selection.node?.type.name === 'math') {
      event.preventDefault()
      event.stopPropagation()
      void editor.editMath(selection.from, selection.node)
    }
  }, true)

  // --- Fences: ```lang then Enter -----------------------------------------------------
  host.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || event.shiftKey || event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return
    if (!view.editable || !view.dom.contains(event.target)) return
    const {state} = view
    const {$from, empty} = state.selection
    const node = $from.parent
    if (!empty || node.type.name !== 'paragraph' || $from.parentOffset !== node.content.size) return
    let language
    if (isCode(node)) {
      // ``` already made a code block: a known language alone on its first line names it.
      if (node.attrs.codeInfo || node.childCount !== 1 || !node.firstChild.isText) return
      language = languageLine(node.textContent)
      if (!language) return
    } else {
      const fence = fenceOpening(node.textContent)
      if (!fence) return
      language = fence.language
    }
    event.preventDefault()
    event.stopPropagation()
    const attrs = {...node.attrs, style: 'code', codeInfo: language, listOrdered: null, listLevel: 0}
    view.dispatch(state.tr.delete($from.start(), $from.end()).setNodeMarkup($from.before(), undefined, attrs).scrollIntoView())
  }, true)

  // --- Markdown pasted as plain text ---------------------------------------------------
  host.addEventListener('paste', event => {
    const data = event.clipboardData
    if (!data || data.files.length || !loaded || !view.editable || !view.dom.contains(event.target)) return
    const text = data.getData('text/plain')
    const inCode = isCode(view.state.selection.$from.parent)
    if (!shouldConvertPaste({text, html: data.getData('text/html'), inCode})) return
    let markup
    try { markup = markdownToHtml(text, loaded) } catch { return }
    if (!markup) return
    event.preventDefault()
    event.stopPropagation()
    view.pasteHTML(markup)
  }, true)

  // --- Language field of the code block holding the caret ------------------------------
  // A combobox: any one-word language can be typed, and the known languages matching
  // the text are offered in a list chosen with the arrows and Enter or a click.
  const field = Object.assign(document.createElement('input'), {
    type: 'text', className: 'ardoisix-code-language', placeholder: 'langage', spellcheck: false, autocomplete: 'off', hidden: true,
  })
  const list = Object.assign(document.createElement('ul'), {className: 'ardoisix-code-languages', hidden: true})
  list.id = `ardoisix-code-languages-${++fields}`
  list.setAttribute('role', 'listbox')
  list.setAttribute('aria-label', 'Langages connus')
  field.setAttribute('role', 'combobox')
  field.setAttribute('aria-label', 'Langage du bloc de code')
  field.setAttribute('aria-autocomplete', 'list')
  field.setAttribute('aria-expanded', 'false')
  field.setAttribute('aria-controls', list.id)
  document.body.append(field, list)
  let position = null
  let active = -1

  const options = () => [...list.children]
  const closeList = () => {
    list.hidden = true
    active = -1
    field.setAttribute('aria-expanded', 'false')
    field.removeAttribute('aria-activedescendant')
  }
  const highlight = index => {
    const items = options()
    active = items.length ? (index + items.length) % items.length : -1
    items.forEach((item, at) => item.setAttribute('aria-selected', String(at === active)))
    if (active < 0) { field.removeAttribute('aria-activedescendant'); return }
    field.setAttribute('aria-activedescendant', items[active].id)
    items[active].scrollIntoView({block: 'nearest'})
  }
  const openList = text => {
    const names = languageChoices(text)
    list.replaceChildren(...names.map((name, at) => {
      const item = Object.assign(document.createElement('li'), {textContent: name, id: `${list.id}-${at}`})
      item.setAttribute('role', 'option')
      item.setAttribute('aria-selected', 'false')
      return item
    }))
    if (!names.length) { closeList(); return }
    const box = field.getBoundingClientRect()
    list.style.top = `${box.bottom + 2}px`
    list.hidden = false
    list.style.left = `${Math.max(4, box.right - list.offsetWidth)}px`
    field.setAttribute('aria-expanded', 'true')
    active = -1
    const current = names.indexOf(text.trim().toLowerCase())
    if (current >= 0) highlight(current)
  }

  const place = () => {
    if (!host.isConnected) { field.remove(); list.remove(); return }
    if (document.activeElement === field) return
    closeList()
    const {$from} = view.state.selection
    if (!view.editable || !view.hasFocus() || !isCode($from.parent) || $from.depth === 0) { field.hidden = true; return }
    position = $from.before()
    const pre = view.nodeDOM(position)
    if (!(pre instanceof Element)) { field.hidden = true; return }
    const box = pre.getBoundingClientRect()
    field.value = $from.parent.attrs.codeInfo ?? ''
    field.hidden = false
    field.style.top = `${box.top + 4}px`
    field.style.left = `${box.right - field.offsetWidth - 6}px`
  }
  const later = () => requestAnimationFrame(place)
  document.addEventListener('selectionchange', later)
  host.addEventListener('focusout', later)
  host.addEventListener('scroll', later, true)
  window.addEventListener('resize', later)

  const commit = () => {
    const language = validLanguage(field.value)
    if (language === undefined) { field.setCustomValidity('Un seul mot, sans espace ni accolade.'); field.reportValidity(); return false }
    field.setCustomValidity('')
    const node = position === null ? null : view.state.doc.nodeAt(position)
    if (isCode(node) && (node.attrs.codeInfo ?? null) !== language)
      view.dispatch(view.state.tr.setNodeMarkup(position, undefined, {...node.attrs, codeInfo: language}))
    return true
  }
  const choose = name => {
    field.value = name
    closeList()
    if (commit()) view.focus()
  }
  field.addEventListener('focus', () => openList(''))
  field.addEventListener('input', () => { field.setCustomValidity(''); openList(field.value) })
  field.addEventListener('keydown', event => {
    if (event.isComposing) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      if (list.hidden) openList(field.value)
      highlight(active + (event.key === 'ArrowDown' ? 1 : active < 0 ? 0 : -1))
    } else if (event.key === 'Enter') {
      event.preventDefault()
      if (!list.hidden && active >= 0) choose(options()[active].textContent)
      else { closeList(); if (commit()) view.focus() }
    } else if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      if (!list.hidden) { closeList(); return }
      field.setCustomValidity('')
      view.focus()
    }
  })
  list.addEventListener('mousedown', event => event.preventDefault())
  list.addEventListener('click', event => {
    const item = event.target.closest?.('[role=option]')
    if (item) choose(item.textContent)
  })
  field.addEventListener('change', () => void commit())
  field.addEventListener('blur', () => { closeList(); later() })
}
