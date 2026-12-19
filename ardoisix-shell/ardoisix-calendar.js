// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later

// Calendar of the notebook: a month of daily notes in a side panel (a dot on each day
// that has its note, a click opening it or creating it from its template), and the
// calendar of events of Progressive Web Office (events kept as notes of an `Events`
// folder, .ics import and export) over the same notes. Accounts of calendar servers
// are not offered: Ardoisix makes no network request on its own.
import {openStartDocument, planStartDocument} from './ardoisix-start-documents.mjs'
import {language, t} from './ardoisix-i18n.js'
import {DEFAULT_DAILY, dailyPath, dayKey, formatDate, formatHeading, monthGrid, notesByDay} from './ardoisix-daily-model.mjs'
import {createNotesProvider} from './ardoisix-notes-provider.mjs'
import {caretBelowOnOpen} from './ardoisix-code.js'
import modules from './modules.js'
import {ribbonIcon} from './ardoisix-ribbon-icons.js'
import {outlineIcon} from './ardoisix-outline-icons.mjs'

// Paths and text of daily notes keep the language of the vault (French for now), so that a
// note named after its month is found whatever the language of the interface.
const LANG = 'fr'
const HEADINGS = ['full', 'long', 'medium', 'YYYY-MM-DD']

function element(tag, properties = {}, ...children) {
  const node = Object.assign(document.createElement(tag), properties)
  node.append(...children.filter(child => child !== null && child !== undefined && child !== false))
  return node
}

function button(label, run, {text = label, className = ''} = {}) {
  const node = element('button', {type: 'button', className, textContent: text, title: label})
  node.setAttribute('aria-label', label)
  node.addEventListener('click', run)
  return node
}

const nameOf = path => path.split('/').at(-1).replace(/\.(md|markdown)$/i, '')

/**
 * Mount the calendar over the notes interface. `shell` is the bridge exposed by the
 * patched notes interface: {host, notes(), current(), open(path), sync()}.
 */
export function mountCalendar({shell, say = () => {}, settings: readSettings = () => ({...DEFAULT_DAILY}), save = () => {}, allowCreate = () => true, navigationOnly = false}) {
  if (!shell?.host || typeof shell.open !== 'function') return null
  const provider = createNotesProvider({host: shell.host, changed: () => shell.sync()})
  const root = element('div', {className: 'daily-calendar ardoisix-calendar'})
  const now = new Date()
  let month = new Date(now.getFullYear(), now.getMonth(), 1)
  let settingsShown = false
  let busy = false
  let destroyed = false

  async function openDay(date) {
    if (busy || destroyed) return
    busy = true
    try {
      const settings = readSettings()
      const plan = planStartDocument('dailyNote', shell.notes(), {date, settings})
      if (plan.kind === 'open') return void await shell.open(plan.path)
      const wanted = plan.path
      if (!allowCreate()) return
      let template
      if (settings.template) {
        template = await provider.read(settings.template).then(blob => blob.text(), () => undefined)
        if (destroyed) return
        if (template === undefined) say(`Modèle introuvable : ${settings.template}. Modèle intégré utilisé.`)
      }
      if (typeof shell.host.createDocument==='function') {
        await openStartDocument(shell,'dailyNote',{date,settings,template})
        if (!destroyed) say(`Note du jour ouverte · ${wanted}`)
        return
      }
      await provider.write(wanted, new Blob([template === undefined ? plan.source : planStartDocument('dailyNote', [], {date, settings, template}).source]))
      if (destroyed) return
      caretBelowOnOpen(wanted)
      await shell.open(wanted)
      say(`Note du jour créée · ${wanted}`)
    } catch {
      say('Création de la note du jour impossible.')
    } finally {
      busy = false
      if (!destroyed) render()
    }
  }

  // What the calendar shows: a watched change that leaves it equal keeps its buttons,
  // so a click between pressing and releasing one is not lost.
  let shown = ''
  function render() {
    if (destroyed) return
    const settings = readSettings()
    const days = notesByDay(shell.notes(), settings)
    const current = shell.current?.()
    const today = dayKey(new Date())
    const year = month.getFullYear()
    const index = month.getMonth()
    const signature = JSON.stringify([year, index, today, current ?? null, [...days], settingsShown && [...shell.notes()], allowCreate(), settings, language()])
    if (signature === shown && root.firstChild) return
    shown = signature
    const title = new Intl.DateTimeFormat(language(), {month: 'long', year: 'numeric'}).format(month)
    const move = by => { month = new Date(year, index + by, 1); render() }
    const names = Array.from({length: 7}, (_, i) =>
      element('span', {className: 'daily-weekday', textContent: new Intl.DateTimeFormat(language(), {weekday: 'narrow'}).format(new Date(2024, 0, 1 + i))}))
    names.forEach(node => node.setAttribute('aria-hidden', 'true'))
    const {lead, days: dates} = monthGrid(year, index)
    const cells = dates.map(date => {
      const key = dayKey(date)
      const note = days.get(key)
      const long = new Intl.DateTimeFormat(language(), {dateStyle: 'full'}).format(date)
      const cell = button(note ? `Ouvrir la note du ${long}` : `Créer la note du ${long}`, () => void openDay(date), {
        text: String(date.getDate()),
        className: `daily-day${note ? ' has-note' : ''}${key === today ? ' today' : ''}${note && note === current ? ' current' : ''}`,
      })
      cell.dataset.day = key
      if (!note && !allowCreate()) {
        cell.disabled = true
        cell.title = `Aucune note du ${long}`
        cell.setAttribute('aria-label', cell.title)
      }
      if (key === today) cell.setAttribute('aria-current', 'date')
      return cell
    })
    const gear = button('Réglages des notes du jour', () => { settingsShown = !settingsShown; render() }, {text: '⚙', className: 'icon'})
    gear.replaceChildren(outlineIcon('settings'))
    gear.setAttribute('aria-pressed', String(settingsShown))
    const grid = element('div', {className: 'daily-grid'}, ...names,
      ...Array.from({length: lead}, () => element('span', {className: 'daily-blank'})), ...cells)
    grid.setAttribute('role', 'group')
    grid.setAttribute('aria-label', title)
    const label = element('span', {className: 'daily-month', textContent: title})
    label.setAttribute('aria-live', 'polite')
    const todayButton = button('Note du jour', () => { month = new Date(new Date().getFullYear(), new Date().getMonth(), 1); void openDay(new Date()) },
      {text: 'Aujourd’hui', className: 'daily-today'})
    if (!days.has(today) && !allowCreate()) todayButton.disabled = true
    const eventsButton = button('Calendrier des événements', () => void openEvents(), {className: 'icon ardoisix-calendar-events'})
    eventsButton.replaceChildren(ribbonIcon('events'))
    root.replaceChildren(...[
      element('div', {className: 'daily-head'},
        button('Mois précédent', () => move(-1), {text: '‹', className: 'icon'}),
        label,
        button('Mois suivant', () => move(1), {text: '›', className: 'icon'}),
        element('div', {className: 'daily-actions'}, todayButton, navigationOnly ? null : eventsButton, navigationOnly ? null : gear)),
      settingsShown ? settingsForm(settings) : null,
      grid].filter(Boolean))
  }

  function settingsForm(settings) {
    const field = (label, value, change, placeholder = '', list = null) => {
      const input = element('input', {type: 'text', value, placeholder, spellcheck: false})
      input.setAttribute('aria-label', label)
      if (list) input.setAttribute('list', list.id)
      input.addEventListener('change', async () => {
        await save({...readSettings(), ...change(input.value)})
        render()
        root.querySelector(`input[aria-label="${CSS.escape(label)}"]`)?.focus()
      })
      return element('label', {}, element('span', {textContent: label}), input, list)
    }
    // The folders holding notes, to choose the folder of daily notes among them.
    const folderList = () => {
      const folders = new Set()
      for (const path of shell.notes()) {
        const parts = path.split('/').slice(0, -1)
        for (let i = 1; i <= parts.length; i++) folders.add(parts.slice(0, i).join('/'))
      }
      return element('datalist', {id: 'ardoisix-daily-folders'}, ...[...folders].sort((a, b) => a.localeCompare(b)).map(folder => new Option(folder)))
    }
    const found = count => count === 0 ? 'Aucune note du jour trouvée dans ce dossier.'
      : count === 1 ? '1 note du jour trouvée dans ce dossier.' : `${count} notes du jour trouvées dans ce dossier.`
    const today = new Date()
    const heading = element('select')
    heading.setAttribute('aria-label', 'Titre de la note')
    for (const style of HEADINGS) heading.append(element('option', {value: style, textContent: formatHeading(today, style, LANG)}))
    heading.value = HEADINGS.includes(settings.heading) ? settings.heading : 'full'
    heading.addEventListener('change', async () => { await save({...readSettings(), heading: heading.value}); render() })
    return element('div', {className: 'daily-settings'},
      field('Nom des notes', settings.format, value => ({format: value.trim() || DEFAULT_DAILY.format}), DEFAULT_DAILY.format),
      element('p', {className: 'hint', textContent: 'YYYY année · MM mois · DD jour · ww semaine · [texte] tel quel · / crée des dossiers.'}),
      field('Dossier', settings.folder, value => ({folder: value}), 'Racine du carnet', folderList()),
      element('p', {className: 'hint daily-found', textContent: found(notesByDay(shell.notes(), settings).size)}),
      element('label', {}, element('span', {textContent: 'Titre de la note'}), heading),
      field('Modèle', settings.template, value => ({template: value.trim()}), 'Modèle intégré'),
      element('p', {className: 'hint daily-example', textContent:
        t('Aujourd’hui : {0} (« {1} »)', [dailyPath(today, settings, LANG), formatDate(today, settings.format, LANG).split('/').pop()])}))
  }

  // --- Calendar of events ---------------------------------------------------------------
  let eventsOpen = false
  let disposeEvents
  async function openEvents() {
    if (destroyed || eventsOpen || !modules.calendar) return
    eventsOpen = true
    try {
      const {CalendarView} = await import(modules.calendar)
      if (destroyed) return
      const dialog = element('dialog', {className: 'ardoisix-events'})
      dialog.setAttribute('aria-label', 'Calendrier des événements')
      const close = () => dialog.close()
      const view = new CalendarView({
        provider,
        serverSync: false,
        open: path => { close(); void shell.open(path) },
        openDaily: date => { close(); void openDay(date) },
        noteNames: () => shell.notes().map(nameOf),
        changed: () => render(),
        error: message => say(message),
        notify: message => say(message),
        download: (name, text, type) => {
          const url = URL.createObjectURL(new Blob([text], {type}))
          element('a', {href: url, download: name}).click()
          setTimeout(() => URL.revokeObjectURL(url), 10_000)
        },
      })
      dialog.append(element('div', {className: 'ardoisix-events-head'},
        element('h2', {textContent: 'Calendrier'}),
        button('Fermer le calendrier', close, {text: '✕', className: 'icon'})), view.element)
      disposeEvents = () => {
        view.destroy()
        dialog.remove()
        eventsOpen = false
        disposeEvents = undefined
        render()
      }
      dialog.addEventListener('close', () => disposeEvents?.(), {once: true})
      document.body.append(dialog)
      dialog.showModal()
      view.mounted()
      view.render?.()
    } catch {
      eventsOpen = false
      say('Calendrier des événements indisponible.')
    }
  }

  // Days with a note change as notes are created, renamed or deleted elsewhere.
  let pending = 0
  const later = () => { cancelAnimationFrame(pending); pending = requestAnimationFrame(render) }
  const observers = []
  for (const id of ['tree', 'note-tabs']) {
    const node = document.getElementById(id)
    if (node) { const observer = new MutationObserver(later); observer.observe(node, {childList: true, subtree: true}); observers.push(observer) }
  }
  document.addEventListener('ardoisix:settings', later)
  // Month and day names follow the language of the interface.
  document.addEventListener('ardoisix:language', later)
  render()
  return {element: root, render, openDay, today: () => openDay(new Date()), openEvents, destroy() {
    if (destroyed) return
    destroyed = true
    disposeEvents?.()
    cancelAnimationFrame(pending)
    observers.forEach(observer => observer.disconnect())
    document.removeEventListener('ardoisix:settings', later)
    document.removeEventListener('ardoisix:language', later)
    root.replaceChildren()
    root.remove()
  }}
}
