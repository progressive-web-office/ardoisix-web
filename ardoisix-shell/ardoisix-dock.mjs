// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
import {SIDES, MAX_WIDTH, MIN_WIDTH, activatePanel, closePanel, defaultLayout, hasPanels, locate, movePanel, normalizeLayout, resizeColumns, resizeGroups, setOpen, setStacked, setWidth, sideOf} from './ardoisix-dock-model.mjs'

function element(tag, properties = {}, ...children) {
  const node = Object.assign(document.createElement(tag), properties)
  node.append(...children.filter(child => child !== undefined && child !== null))
  return node
}

const ICONS = {
  // Links going out of the note and coming into it: a link with an arrow.
  outgoing: 'M6.5 8.8a2.8 2.8 0 0 0 4 0l2.1-2.1a2.8 2.8 0 0 0-4-4l-.7.7 M9.3 6a2.8 2.8 0 0 0-4 0l-2.1 2.1a2.8 2.8 0 0 0 4 4l.7-.7 M12 18h9 M18 15l3 3-3 3',
  tags: 'M3 12V4h8l10 10-8 8z M7.5 8a.5.5 0 1 0 1 0a.5.5 0 1 0-1 0',
  properties: 'M4 5h16v4H4z M4 13h16v6H4z M7 7h.01 M7 16h6',
  // Bars of a chart over a baseline.
  stats: 'M4 20h16 M6 20v-6 M10 20V8 M14 20v-9 M18 20V4',
  library: 'M3 7V5h6l2 2h10v12H3z',
  backlinks: 'M6.5 8.8a2.8 2.8 0 0 0 4 0l2.1-2.1a2.8 2.8 0 0 0-4-4l-.7.7 M9.3 6a2.8 2.8 0 0 0-4 0l-2.1 2.1a2.8 2.8 0 0 0 4 4l.7-.7 M21 18h-9 M15 15l-3 3 3 3',
  calendar: 'M4 6h16v14H4z M4 10h16 M8 3v4 M16 3v4',
  outline: 'M9 6h12 M9 12h12 M9 18h12 M4 6h.01 M4 12h.01 M4 18h.01',
  extensions: 'M4 4h7v7H4z M13 4h7v7h-7z M4 13h7v7H4z M16.5 13v7 M13 16.5h7',
  graph: 'M3.5 6a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0 M15.5 8a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0 M7.5 18a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0 M8.4 6.6l7.2 1 M7 8.3l2 7.4 M16.3 9.9l-4.6 6.3',
  // Six notes, each linked to two others: the whole vault.
  'graph-global': 'M10 3.5a2 2 0 1 0 4 0a2 2 0 1 0-4 0 M3 9a2 2 0 1 0 4 0a2 2 0 1 0-4 0 M17 9a2 2 0 1 0 4 0a2 2 0 1 0-4 0 M5.5 18.5a2 2 0 1 0 4 0a2 2 0 1 0-4 0 M14.5 18.5a2 2 0 1 0 4 0a2 2 0 1 0-4 0 M10.3 4.6l-4.6 3.3 M13.7 4.6l4.6 3.3 M5.6 11l1.3 5.5 M18.4 11l-1.3 5.5 M9.5 18.5h5',
}

function icon(name) {
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns, 'svg')
  const path = document.createElementNS(ns, 'path')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  path.setAttribute('d', ICONS[name] ?? ICONS.extensions)
  svg.append(path)
  return svg
}

export function mountDock({layout: saved, save, sources, narrow = () => matchMedia("(max-width: 700px)").matches}) {
  const notebook = document.getElementById('notebook')
  const desk = notebook?.querySelector('.desk')
  if (!notebook || !desk) return {layout: () => defaultLayout(), setOpen() {}, reset() {}, panels: () => [], show() {}, add() {}, remove() {}, setDisabled() {}}
  const lifetime = new AbortController()
  const panels = new Map()
  // Panels of core modules turned off: kept, with their state, but out of the layout.
  let disabled = new Set()
  const visible = () => [...panels.keys()].filter(id => !disabled.has(id))
  function makePanel(id, label, node) {
    const wrapper = element('section', {className: 'ardoisix-panel', id: `ardoisix-panel-${id}`})
    wrapper.dataset.panel = id
    wrapper.setAttribute('role', 'tabpanel')
    wrapper.setAttribute('aria-label', label)
    if (id === 'backlinks' && node.id === 'incoming') wrapper.append(element('p', {className: 'ardoisix-panel-empty', textContent: 'Ouvrez une note pour voir les notes qui la citent.'}))
    wrapper.prepend(node)
    panels.set(id, {id, label, wrapper})
  }
  for (const [id, label, node] of sources) makePanel(id, label, node)

  // Drop targets of dragged tabs, and whether the last press on a tab was a drag.
  let targets = []
  let dragged = false
  const sides = {}
  for (const side of SIDES) {
    const aside = element('aside', {className: 'ardoisix-dock'})
    aside.dataset.side = side
    aside.setAttribute('aria-label', side === 'left' ? 'Panneau latéral gauche' : 'Panneau latéral droit')
    const handle = element('div', {className: 'ardoisix-dock-handle', tabIndex: 0, role: 'separator'})
    handle.dataset.side = side
    handle.setAttribute('aria-orientation', 'vertical')
    handle.setAttribute('aria-label', side === 'left' ? 'Largeur du panneau gauche' : 'Largeur du panneau droit')
    handle.setAttribute('aria-valuemin', String(MIN_WIDTH))
    handle.setAttribute('aria-valuemax', String(MAX_WIDTH))
    const zone = element('div', {className: 'ardoisix-drop-zone', textContent: side === 'left' ? 'Ancrer à gauche' : 'Ancrer à droite'})
    zone.dataset.side = side
    sides[side] = {aside, handle, zone, columns: []}
    // Dropping on the edge of the notes opens a new group at the bottom of that side.
    acceptDrop(zone, () => ({side}))
    resizeSide(handle, aside, side)
  }
  desk.append(sides.left.zone, sides.right.zone)
  notebook.prepend(sides.left.aside, sides.left.handle)
  notebook.append(sides.right.handle, sides.right.aside)
  notebook.classList.add('ardoisix-docked')

  const toggles = {}
  const deskbar = desk.querySelector('.deskbar')
  for (const side of SIDES) {
    const button = element('button', {type: 'button', className: 'ardoisix-dock-toggle', textContent: side === 'left' ? '◧' : '◨'})
    button.dataset.side = side
    const label = side === 'left' ? 'Afficher ou masquer le panneau gauche' : 'Afficher ou masquer le panneau droit'
    button.setAttribute('aria-label', label)
    button.title = label
    button.addEventListener('click', () => change(setOpen(layout, side, !layout[side].open), !narrow()))
    toggles[side] = button
  }
  if (deskbar) { deskbar.prepend(toggles.left); deskbar.append(toggles.right) }

  let layout = normalizeLayout(saved, visible())
  // On a phone the sides float over the notes: they start closed, without changing the
  // saved layout, and open from the menu.
  if (narrow()) layout = setOpen(setOpen(layout, 'left', false), 'right', false)
  const closeSides = (only = SIDES) => {
    if (!only.some(side => layout[side].open)) return
    change(only.reduce((current, side) => setOpen(current, side, false), layout), false)
  }
  // A tap outside an open side closes it; so does a note opened from it.
  document.addEventListener('pointerdown', event => {
    if (!narrow() || event.target.closest?.('.ardoisix-dock, .ardoisix-dock-toggle, .ardoisix-dock-menu, .ardoisix-ribbon, .ardoisix-phone-menu-button, dialog, [role=menu], [role=dialog], .ardoisix-emoji-picker')) return
    closeSides()
  }, {capture: true, signal: lifetime.signal})
  for (const side of SIDES) {
    sides[side].aside.addEventListener('click', () => {
      if (!narrow()) return
      const before = globalThis.ardoisixShell?.current?.()
      setTimeout(() => { if (globalThis.ardoisixShell?.current?.() !== before) closeSides([side]) }, 400)
    })
  }

  function change(next, persist = true) {
    if (lifetime.signal.aborted) return
    layout = next
    render()
    if (persist) save(layout)
  }

  function render() {
    targets = targets.filter(({target}) => target.classList.contains('ardoisix-drop-zone'))
    for (const side of SIDES) {
      const {aside, handle} = sides[side]
      const config = layout[side]
      const shown = config.open && hasPanels(layout, side)
      // The side shown last lies above the other where both float over the notes.
      if (shown && aside.hidden) {
        for (const other of SIDES) delete sides[other].aside.dataset.front
        aside.dataset.front = ''
      }
      aside.hidden = !shown
      handle.hidden = !shown
      handle.setAttribute('aria-valuenow', String(config.width))
      notebook.style.setProperty(`--ardoisix-${side}-width`, shown ? `${config.width}px` : '0px')
      toggles[side]?.setAttribute('aria-pressed', String(shown))
      if (toggles[side]) toggles[side].disabled = !hasPanels(layout, side)
      const children = []
      sides[side].columns = config.columns.map((item, columnIndex) => {
        if (columnIndex > 0) children.push(columnHandle(side, columnIndex - 1))
        const parts = []
        const groups = item.groups.map((entry, index) => {
          if (index > 0) parts.push(groupHandle(side, columnIndex, index - 1))
          const node = renderGroup(side, columnIndex, index, entry)
          parts.push(node)
          return node
        })
        const node = element('div', {className: 'ardoisix-dock-column'}, ...parts)
        node.style.flexGrow = String(item.size)
        node.dataset.column = String(columnIndex)
        children.push(node)
        return {node, groups}
      })
      // Panel nodes move between groups; their state (scroll, extension views) is kept.
      aside.replaceChildren(...children)
    }
  }

  function renderGroup(side, column, index, item) {
    const tabs = element('div', {className: 'ardoisix-dock-tabs', role: 'tablist'})
    tabs.setAttribute('aria-label', `Groupe de panneaux ${index + 1}`)
    tabs.append(...item.panels.map(id => tabButton(id, item)))
    const more = element('button', {type: 'button', className: 'ardoisix-dock-more', textContent: '⋯'})
    more.setAttribute('aria-label', `Options du panneau ${panels.get(item.active)?.label ?? ''}`)
    more.title = 'Déplacer, séparer ou fusionner ce panneau'
    more.addEventListener('click', () => openMenu(more, item.active))
    const head = element('div', {className: 'ardoisix-dock-head'}, tabs, more)
    head.dataset.tauriDragRegion = 'deep'
    const body = element('div', {className: 'ardoisix-dock-body'})
    // Stacked, each panel is a vertical strip followed, when open, by the panel itself.
    const stacked = Boolean(item.stacked) && item.panels.length > 1
    for (const id of item.panels) {
      const {wrapper} = panels.get(id)
      wrapper.classList.toggle('ardoisix-panel-hidden', id !== item.active)
      if (stacked) body.append(stripButton(id, item))
      body.append(wrapper)
    }
    const node = element('div', {className: stacked ? 'ardoisix-dock-group stacked' : 'ardoisix-dock-group'}, head, body)
    // The open panel of a stacked group and its strip come into view once laid out.
    if (stacked) requestAnimationFrame(() => {
      const open = panels.get(item.active)?.wrapper
      const strip = open?.previousElementSibling
      if (!open || !strip) return
      const origin = body.getBoundingClientRect().left - body.scrollLeft
      const left = strip.getBoundingClientRect().left - origin
      const right = open.getBoundingClientRect().right - origin
      if (right - body.scrollLeft > body.clientWidth) body.scrollLeft = right - body.clientWidth
      if (left < body.scrollLeft) body.scrollLeft = left
    })
    node.style.flexGrow = String(item.size)
    node.dataset.index = String(index)
    // A tab strip receives the panel into its group, before the tab under the pointer, or
    // after it over its right half; elsewhere on the strip, last.
    acceptDrop(tabs, event => {
      const tab = event.target.closest?.('.ardoisix-dock-tab')
      const at = tab ? item.panels.indexOf(tab.dataset.panel) : -1
      if (at < 0) return {side, column, group: index, index: undefined}
      const box = tab.getBoundingClientRect()
      return {side, column, group: index, index: event.clientX > box.left + box.width / 2 ? at + 1 : at}
    })
    // The body: the quarter nearest an edge opens a group above or below, or a column on
    // the left or right; the middle joins the group.
    acceptDrop(body, event => {
      const rect = body.getBoundingClientRect()
      const x = (event.clientX - rect.left) / rect.width
      const y = (event.clientY - rect.top) / rect.height
      const [edge, distance] = [['left', x], ['right', 1 - x], ['before', y], ['after', 1 - y]]
        .reduce((best, candidate) => candidate[1] < best[1] ? candidate : best)
      return {side, column, group: index, split: distance < 0.25 ? edge : undefined}
    }, (event, target) => { node.dataset.drop = target ? target.split ?? 'into' : '' })
    return node
  }

  function tabButton(id, item) {
    const panel = panels.get(id)
    const selected = id === item.active
    const tab = element('button', {type: 'button', className: 'ardoisix-dock-tab', tabIndex: selected ? 0 : -1}, icon(id))
    tab.id = `ardoisix-tab-${id}`
    tab.dataset.panel = id
    // The strip moves the window; its tabs move panels.
    tab.dataset.tauriDragRegion = 'false'
    tab.setAttribute('role', 'tab')
    tab.setAttribute('aria-selected', String(selected))
    tab.setAttribute('aria-controls', panel.wrapper.id)
    tab.setAttribute('aria-label', panel.label)
    // A short tooltip: a long one covered the panel below the strip. How to move the
    // panel is told to assistive technology and by the menu of the panel.
    tab.title = panel.label
    tab.setAttribute('aria-description', 'Glissez l’onglet pour déplacer ou empiler le panneau')
    tab.addEventListener('click', event => {
      // The click that ends a drag selects nothing.
      if (dragged) { dragged = false; event.preventDefault(); return }
      change(activatePanel(layout, id))
      focusTab(id)
    })
    tab.addEventListener('keydown', event => {
      const place = locate(layout, id)
      const list = place ? layout[place.side].columns[place.column].groups[place.group].panels : [id]
      const at = list.indexOf(id)
      const target = {ArrowRight: list[at + 1], ArrowLeft: list[at - 1], Home: list[0], End: list.at(-1)}[event.key]
      if (target) {
        event.preventDefault()
        change(activatePanel(layout, target))
        focusTab(target)
      } else if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
        event.preventDefault()
        openMenu(tab, id)
      }
    })
    tab.addEventListener('contextmenu', event => { event.preventDefault(); openMenu(tab, id) })
    tab.addEventListener('pointerdown', event => dragPanel(event, tab, id))
    return tab
  }

  /** The vertical strip of a panel in a stacked group: opens it, moves it like a tab. */
  function stripButton(id, item) {
    const panel = panels.get(id)
    const open = id === item.active
    const strip = element('button', {type: 'button', className: 'ardoisix-dock-strip', title: panel.label}, icon(id),
      element('span', {className: 'ardoisix-dock-strip-label', textContent: panel.label}))
    strip.dataset.panel = id
    strip.dataset.tauriDragRegion = 'false'
    strip.setAttribute('aria-label', panel.label)
    strip.setAttribute('aria-expanded', String(open))
    strip.setAttribute('aria-controls', panel.wrapper.id)
    strip.addEventListener('click', event => {
      if (dragged) { dragged = false; event.preventDefault(); return }
      change(activatePanel(layout, id))
      focusTab(id)
    })
    strip.addEventListener('keydown', event => {
      if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) { event.preventDefault(); openMenu(strip, id) }
    })
    strip.addEventListener('contextmenu', event => { event.preventDefault(); openMenu(strip, id) })
    strip.addEventListener('pointerdown', event => dragPanel(event, strip, id))
    return strip
  }

  // The strip of a stacked panel, or its tab.
  function focusTab(id) {
    const strip = document.querySelector(`.ardoisix-dock-strip[data-panel="${CSS.escape(id)}"]`)
    ;(strip ?? document.getElementById(`ardoisix-tab-${id}`))?.focus()
  }

  // Keyboard and pointer alternative to dragging.
  let dismissMenu
  function openMenu(anchor, id) {
    dismissMenu?.()
    const place = locate(layout, id)
    if (!place) return
    const {side, column, group} = place
    const other = side === 'left' ? 'right' : 'left'
    const groups = layout[side].columns[column].groups
    const columns = layout[side].columns
    // Moves that change nothing (or break a limit) are not offered.
    const entries = [
      groups[group].panels.length > 1 && [groups[group].stacked ? 'Désempiler les onglets' : 'Empiler les onglets',
        setStacked(layout, id, !groups[group].stacked)],
      [other === 'right' ? 'Déplacer à droite' : 'Déplacer à gauche', movePanel(layout, id, {side: other})],
      groups[group].panels.length > 1 && ['Séparer dans un groupe en dessous', movePanel(layout, id, {side, column, group, split: 'after'})],
      ['Séparer dans une colonne à gauche', movePanel(layout, id, {side, column, group, split: 'left'})],
      ['Séparer dans une colonne à droite', movePanel(layout, id, {side, column, group, split: 'right'})],
      group > 0 && ['Joindre au groupe du dessus', movePanel(layout, id, {side, column, group: group - 1})],
      group < groups.length - 1 && ['Joindre au groupe du dessous', movePanel(layout, id, {side, column, group: group + 1})],
      column > 0 && ['Placer dans la colonne de gauche', movePanel(layout, id, {side, column: column - 1})],
      column < columns.length - 1 && ['Placer dans la colonne de droite', movePanel(layout, id, {side, column: column + 1})],
    ].filter(entry => entry && entry[1] !== layout)
    entries.push(['Fermer le panneau', closePanel(layout, id)])
    entries.push(['Masquer ce côté', setOpen(layout, side, false)])
    const menu = element('div', {className: 'ardoisix-dock-menu', role: 'menu'})
    menu.setAttribute('aria-label', `Panneau ${panels.get(id).label}`)
    for (const [text, next] of entries) {
      const button = element('button', {type: 'button', role: 'menuitem', textContent: text})
      button.addEventListener('click', () => { dismissMenu(); change(next); focusTab(id) })
      menu.append(button)
    }
    const rect = anchor.getBoundingClientRect()
    menu.style.left = `${Math.max(4, Math.min(rect.left, innerWidth - 220))}px`
    menu.style.top = `${rect.bottom + 2}px`
    document.body.append(menu)
    menu.querySelector('button').focus()
    const close = event => {
      if (event.type === 'keydown' && event.key !== 'Escape') return
      if (event.type === 'pointerdown' && menu.contains(event.target)) return
      dismissMenu()
      if (event.type === 'keydown') anchor.focus()
    }
    dismissMenu = () => {
      menu.remove()
      document.removeEventListener('pointerdown', close, true)
      document.removeEventListener('keydown', close, true)
      dismissMenu = null
    }
    document.addEventListener('pointerdown', close, true)
    document.addEventListener('keydown', close, true)
  }

  // Where a dragged tab may be dropped: `where(point)` tells where its panel goes, and
  // `hover(point, place)` shows it (null when the pointer leaves).
  function acceptDrop(target, where, hover = () => {}) {
    targets.push({target, where, hover})
  }
  // The innermost drop target under a point of the window.
  function dropAt(x, y) {
    const hit = document.elementFromPoint(x, y)
    if (!hit) return null
    const found = targets.filter(entry => entry.target.isConnected && entry.target.contains(hit))
    found.sort((a, b) => (a.target.contains(b.target) ? 1 : 0) - (b.target.contains(a.target) ? 1 : 0))
    const entry = found[0]
    return entry && {...entry, point: {clientX: x, clientY: y, target: hit}}
  }

  // A tab dragged with a mouse or a pen past a few pixels moves its panel where it is
  // released; Escape cancels. Touch keeps scrolling the strip and uses the tab menu.
  function dragPanel(event, tab, id) {
    if (event.button !== 0 || event.pointerType === 'touch') return
    const start = {x: event.clientX, y: event.clientY}
    // Targets of groups rendered since are gone; those shown now stay.
    targets = targets.filter(entry => entry.target.isConnected)
    let ghost = null, current = null
    const show = next => {
      if (current?.target !== next?.target) {
        current?.target.classList.remove('ardoisix-drop-target')
        current?.hover(current.point, null)
      }
      next?.target.classList.add('ardoisix-drop-target')
      next?.hover(next.point, next.where(next.point))
      current = next
    }
    const finish = drop => {
      document.removeEventListener('pointermove', move, true)
      document.removeEventListener('pointerup', up, true)
      document.removeEventListener('pointercancel', cancel, true)
      document.removeEventListener('keydown', escape, true)
      const target = current
      show(null)
      ghost?.remove()
      document.body.classList.remove('ardoisix-dragging-panel')
      if (drop && target) change(movePanel(layout, id, target.where(target.point)))
      // The click following the release is not a selection.
      if (ghost) setTimeout(() => { dragged = false }, 0)
    }
    const move = moved => {
      if (!ghost) {
        if (Math.hypot(moved.clientX - start.x, moved.clientY - start.y) < 6) return
        dragged = true
        ghost = element('div', {className: 'ardoisix-dock-ghost', ariaHidden: 'true'}, icon(id))
        document.body.append(ghost)
        document.body.classList.add('ardoisix-dragging-panel')
      }
      moved.preventDefault()
      ghost.style.transform = `translate(${moved.clientX + 8}px, ${moved.clientY + 8}px)`
      show(dropAt(moved.clientX, moved.clientY))
    }
    const up = released => {
      if (ghost) show(dropAt(released.clientX, released.clientY))
      finish(Boolean(ghost))
    }
    const cancel = () => finish(false)
    const escape = key => { if (key.key === 'Escape' && ghost) { key.preventDefault(); key.stopPropagation(); finish(false) } }
    document.addEventListener('pointermove', move, {capture: true, signal: lifetime.signal})
    document.addEventListener('pointerup', up, {capture: true, signal: lifetime.signal})
    document.addEventListener('pointercancel', cancel, {capture: true, signal: lifetime.signal})
    document.addEventListener('keydown', escape, {capture: true, signal: lifetime.signal})
  }

  // Separator between two stacked groups or two columns: shares their height or width.
  function shareHandle(handle, {horizontal, nodes, sizes, resize, focus}) {
    handle.addEventListener('pointerdown', event => {
      event.preventDefault()
      handle.setPointerCapture(event.pointerId)
      const [first, second] = nodes()
      const measure = node => horizontal ? node.getBoundingClientRect().height : node.getBoundingClientRect().width
      const [a, b] = sizes(layout)
      const pixels = measure(first) + measure(second)
      const start = horizontal ? event.clientY : event.clientX
      let pending = layout
      const move = moved => {
        const amount = ((horizontal ? moved.clientY : moved.clientX) - start) * (a + b) / Math.max(pixels, 1)
        pending = resize(layout, Math.round(amount))
        // Only the sizes change while dragging; the panels are not rebuilt.
        const [x, y] = sizes(pending)
        first.style.flexGrow = String(x)
        second.style.flexGrow = String(y)
      }
      const end = () => {
        handle.removeEventListener('pointermove', move)
        change(pending)
      }
      handle.addEventListener('pointermove', move)
      handle.addEventListener('pointerup', end, {once: true})
      handle.addEventListener('pointercancel', end, {once: true})
    })
    handle.addEventListener('keydown', event => {
      const [a, b] = sizes(layout)
      const step = Math.max(1, Math.round((a + b) / 10))
      const amount = (horizontal ? {ArrowDown: step, ArrowUp: -step} : {ArrowRight: step, ArrowLeft: -step})[event.key]
      if (!amount) return
      event.preventDefault()
      change(resize(layout, amount))
      focus()?.focus()
    })
    return handle
  }

  function groupHandle(side, column, index) {
    const handle = element('div', {className: 'ardoisix-group-handle', tabIndex: 0, role: 'separator'})
    handle.setAttribute('aria-orientation', 'horizontal')
    handle.setAttribute('aria-label', 'Hauteur des groupes de panneaux')
    return shareHandle(handle, {
      horizontal: true,
      nodes: () => sides[side].columns[column].groups.slice(index, index + 2),
      sizes: current => current[side].columns[column].groups.slice(index, index + 2).map(item => item.size),
      resize: (current, amount) => resizeGroups(current, side, column, index, amount),
      focus: () => sides[side].columns[column]?.node.querySelectorAll(':scope > .ardoisix-group-handle')[index],
    })
  }

  function columnHandle(side, index) {
    const handle = element('div', {className: 'ardoisix-column-handle', tabIndex: 0, role: 'separator'})
    handle.setAttribute('aria-orientation', 'vertical')
    handle.setAttribute('aria-label', 'Largeur des colonnes de panneaux')
    return shareHandle(handle, {
      horizontal: false,
      nodes: () => sides[side].columns.slice(index, index + 2).map(item => item.node),
      sizes: current => current[side].columns.slice(index, index + 2).map(item => item.size),
      resize: (current, amount) => resizeColumns(current, side, index, amount),
      focus: () => sides[side].aside.querySelectorAll(':scope > .ardoisix-column-handle')[index],
    })
  }

  function resizeSide(handle, aside, side) {
    handle.addEventListener('pointerdown', event => {
      event.preventDefault()
      handle.setPointerCapture(event.pointerId)
      const start = layout[side].width
      const rect = aside.getBoundingClientRect()
      const move = moved => {
        // Measure in the same coordinates as the pointer, whatever the zoom.
        const span = side === 'left' ? moved.clientX - rect.left : rect.right - moved.clientX
        layout = setWidth(layout, side, start * span / rect.width)
        notebook.style.setProperty(`--ardoisix-${side}-width`, `${layout[side].width}px`)
        handle.setAttribute('aria-valuenow', String(layout[side].width))
      }
      const end = () => {
        handle.removeEventListener('pointermove', move)
        save(layout)
      }
      handle.addEventListener('pointermove', move)
      handle.addEventListener('pointerup', end, {once: true})
      handle.addEventListener('pointercancel', end, {once: true})
    })
    handle.addEventListener('keydown', event => {
      const width = layout[side].width
      const grow = side === 'left' ? 1 : -1
      const next = {ArrowRight: width + 16 * grow, ArrowLeft: width - 16 * grow, Home: MIN_WIDTH, End: MAX_WIDTH}[event.key]
      if (next === undefined) return
      event.preventDefault()
      change(setWidth(layout, side, next))
    })
  }

  render()
  return {
    dispose() {
      lifetime.abort()
      dismissMenu?.()
      document.querySelector('.ardoisix-dock-ghost')?.remove()
      document.body.classList.remove('ardoisix-dragging-panel')
      for (const side of SIDES) {
        const {aside, handle, zone} = sides[side]
        aside.remove()
        handle.remove()
        zone.remove()
        toggles[side].remove()
      }
      notebook.classList.remove('ardoisix-docked')
      panels.clear()
      targets = []
    },
    layout: () => layout,
    // On a phone the sides float and start closed: opening one leaves the saved layout alone.
    setOpen: (side, open) => change(setOpen(layout, side, open), !narrow()),
    /** Close the sides floating over the notes of a phone; false when none was open. */
    closeFloating() {
      if (!narrow() || !SIDES.some(side => layout[side].open)) return false
      closeSides()
      return true
    },
    restore: saved => change(normalizeLayout(saved, visible())),
    reset: () => change(normalizeLayout(defaultLayout(), visible())),
    panels: () => [...panels.values()].filter(({id}) => !disabled.has(id)).map(({id, label}) => ({id, label})),
    setDisabled(ids) {
      const next = new Set(ids)
      if (next.size === disabled.size && [...next].every(id => disabled.has(id))) return
      // A panel turned on again comes back at its usual place.
      disabled = next
      change(normalizeLayout(layout, visible()), false)
    },
    // Panels of extensions started or stopped while the vault is open.
    add(id, label, node) {
      if (panels.has(id) || !node) return
      makePanel(id, label, node)
      change(normalizeLayout(layout, visible()), false)
    },
    remove(id) {
      const panel = panels.get(id)
      if (!panel) return
      panel.wrapper.remove()
      panels.delete(id)
      change(normalizeLayout(layout, visible()), false)
    },
    // A closed panel comes back at its default place.
    show(id) {
      if (!panels.has(id)) return
      const next = activatePanel(layout, id)
      const side = sideOf(next, id)
      if (!side) return
      change(setOpen(next, side, true))
      focusTab(id)
    },
  }
}
