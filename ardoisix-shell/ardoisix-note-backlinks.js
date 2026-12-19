// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later

// Incoming links at the end of the open note, unless the vault setting turns them off:
// the notes citing it, read by the Rust side, grouped by note with the number of lines
// citing it and those lines, the links marked; below, the notes naming it without a
// link, read when that part is opened.
import {t} from './ardoisix-i18n.js'
import {linkParts, mentionParts} from './ardoisix-note-backlinks-model.mjs'

const element = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props)
  node.append(...children.filter(child => child !== null && child !== undefined))
  return node
}
const nameOf = path => path.split('/').pop().replace(/\.md$/i, '')

/** A line as text, its `parts` ({text, mark}) marked. */
const lineOf = parts => parts.map(part => part.mark ? element('mark', {textContent: part.text}) : part.text)

/**
 * The notes of `found` ([{path, contexts}]), each a group that folds, named by a button
 * opening it and counting its lines, which open it too; `parts(line, path)` marks them.
 */
function groups(found, target, parts, open) {
  return found.map(note => {
    const button = element('button', {type: 'button', className: 'ardoisix-note-backlinks-name', textContent: nameOf(note.path), title: note.path})
    button.dataset.path = note.path
    // The button opens the note without folding its group.
    button.onclick = event => { event.preventDefault(); open(note.path) }
    const count = element('span', {className: 'ardoisix-note-backlinks-count', textContent: note.contexts.length.toLocaleString()})
    const lines = note.contexts.map(line => {
      const context = element('button', {type: 'button', className: 'ardoisix-note-backlinks-context'}, ...lineOf(parts(line, target)))
      context.onclick = () => open(note.path)
      return context
    })
    return element('li', {}, element('details', {open: true, className: 'ardoisix-note-backlinks-group'},
      element('summary', {}, button, count), ...lines))
  })
}

/**
 * `load(path)` gives the notes linking to a note, `mentions(path)` those naming it
 * without a link, `open(path)` opens one, `current()` is the path of the note shown and
 * `enabled()` tells whether the setting is on.
 */
export function mountNoteBacklinks({load, mentions = async () => null, open, current, enabled, viewFor = () => document.getElementById('view')}) {
  const summary = element('summary')
  const list = element('ul', {className: 'ardoisix-note-backlinks-list'})
  const details = element('details', {open: true}, summary, list)
  const mentionsSummary = element('summary')
  const mentionsList = element('ul', {className: 'ardoisix-note-backlinks-list'})
  const unlinked = element('details', {className: 'ardoisix-note-mentions'}, mentionsSummary, mentionsList)
  const section = element('section', {className: 'ardoisix-note-backlinks'}, details, unlinked)
  section.setAttribute('aria-label', t('Liens entrants de la note'))
  let shownFor = null
  let stale = true
  let request = 0
  let mentionsFor = null

  async function drawMentions(path) {
    const ask = request
    mentionsFor = path
    mentionsList.replaceChildren()
    const found = await mentions(path)
    if (ask !== request || mentionsFor !== path || current() !== path || !enabled()) return
    if (!found) { mentionsList.replaceChildren(element('li', {className: 'ardoisix-note-backlinks-empty', textContent: t('Mentions indisponibles.')})); return }
    mentionsSummary.textContent = `${t('Mentions non liées')} (${found.length.toLocaleString()})`
    mentionsList.replaceChildren(...found.length ? groups(found, path, mentionParts, open)
      : [element('li', {className: 'ardoisix-note-backlinks-empty', textContent: t('Aucune note ne la nomme sans lien.')})])
  }
  // Mentions cost a search of the vault: read only once asked for.
  unlinked.addEventListener('toggle', () => {
    if (unlinked.open && shownFor && mentionsFor !== shownFor) void drawMentions(shownFor)
  })

  async function draw(path) {
    const ask = ++request
    shownFor = path
    stale = false
    mentionsFor = null
    summary.textContent = t('Liens entrants')
    mentionsSummary.textContent = t('Mentions non liées')
    if (unlinked.open) void drawMentions(path)
    else mentionsList.replaceChildren()
    list.replaceChildren()
    const links = await load(path)
    if (ask !== request) return
    // Shown again before the answer came (a note switch, the setting): the next poll draws it.
    if (current() !== path || !enabled()) { stale = true; return }
    if (!links) { list.replaceChildren(element('li', {className: 'ardoisix-note-backlinks-empty', textContent: t('Liens entrants indisponibles.')})); return }
    summary.textContent = `${t('Liens entrants')} (${links.length.toLocaleString()})`
    list.replaceChildren(...links.length ? groups(links, path, linkParts, open)
      : [element('li', {className: 'ardoisix-note-backlinks-empty', textContent: t('Aucune note ne cite cette note.')})])
  }

  function poll() {
    const path = current()
    const view = viewFor(path)
    // Under the text, in what scrolls with it: the page of the visual editor or the reading.
    const host = view?.querySelector('.doc-scroll') ?? view?.querySelector('.note-reading')?.parentElement ?? null
    if (!enabled() || !path || !host) { section.remove(); return }
    // The notes interface redraws the view when a note opens: the section goes back under it.
    if (section.parentElement !== host || host.lastElementChild !== section) host.append(section)
    if (stale || path !== shownFor) void draw(path)
  }
  let changed = 0
  const onChange = () => {
    clearTimeout(changed)
    changed = setTimeout(() => { stale = true; poll() }, 800)
  }
  document.addEventListener('ardoisix:notes-changed', onChange)
  let watch = 0
  return {
    element: section,
    dispose() {
      ++request
      clearTimeout(changed)
      clearInterval(watch)
      document.removeEventListener('ardoisix:notes-changed', onChange)
      shownFor = mentionsFor = null
      section.remove()
      list.replaceChildren()
      mentionsList.replaceChildren()
    },
    start() {
      if (!watch) watch = setInterval(poll, 700)
      poll()
    },
  }
}
