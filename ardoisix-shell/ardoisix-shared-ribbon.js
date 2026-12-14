// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
import {ribbonIcon} from './ardoisix-ribbon-icons.js'
import {shortLabel} from './ardoisix-phone-model.mjs'
import {arrangeRibbon} from './ardoisix-ribbon-model.mjs'
function element(tag, properties = {}, ...children) {const node=Object.assign(document.createElement(tag), properties);node.append(...children.filter(child=>child!==undefined && child!==null));return node}

/** The name of a ribbon button, shown beside its icon in the phone menu only. */
function ribbonName(text) {
  const name = element('span', {className: 'ardoisix-ribbon-name', textContent: text})
  name.setAttribute('aria-hidden', 'true')
  return name
}

/**
 * A column of command icons along the left edge of the window. Its upper buttons, those
 * of Ardoisix then those of the extensions, follow the arrangement of the device
 * settings: an order, hidden buttons, and folders shown as one button opening a menu.
 */
/**
 * A click on `node` as an extension sees it: the point beside the button, where a menu
 * opened from it goes (its right edge, at its top), the button itself, and `detail`, 0
 * when it was pressed from the keyboard.
 */
function besideOf(node, event) {
  const rect = node.getBoundingClientRect()
  return {x: Math.round(rect.right), y: Math.round(rect.top), detail: event?.detail ?? 1,
    rect: {left: rect.left, top: rect.top, width: rect.width, height: rect.height}}
}

export function mountRibbon({notebook, kind, apple, dock, openCommands, openSettings, run, click, arrangement = () => ({layout: null, hidden: []}), moduleOn = () => true, supports = () => true}) {
  if (!notebook || notebook.querySelector(':scope > .ardoisix-ribbon')) return null
  const mod = key => `${apple ? '⌘' : 'Ctrl+'}${key}`
  const item = (icon, label, action, keys, module) => {
    const button = element('button', {type: 'button', className: 'ardoisix-ribbon-button', title: keys ? `${label} (${keys})` : label}, ribbonIcon(icon),
      ribbonName(shortLabel(icon, label)))
    button.setAttribute('aria-label', label)
    button.dataset.ribbon = icon
    if (module) button.dataset.module = module
    button.addEventListener('click', action)
    return button
  }
  const panels = new Set(dock.panels().map(panel => panel.id))
  const core = [
    {id: 'goto', label: 'Aller au fichier', run: () => click('#find'), keys: mod('O')},
    {id: 'search', label: 'Rechercher dans les notes', run: () => click('#body-find'), keys: mod(apple ? '⇧F' : 'Shift+F')},
    panels.has('calendar') && {id: 'today', label: 'Ouvrir la note du jour', run: () => run('dailyNote'), module: 'calendar'},
    panels.has('calendar') && {id: 'events', label: 'Ouvrir le calendrier des événements', run: () => run('calendarEvents'), module: 'calendar'},
    panels.has('graph') && {id: 'graph', label: 'Ouvrir le graphe des notes', run: () => run('graphGlobal'), module: 'graph'},
    {id: 'newNote', label: 'Nouvelle note', run: () => click('#new')},
    {id: 'template', label: 'Insérer un modèle dans la note', run: () => run('insertTemplate')},
    {id: 'palette', label: 'Palette de commandes', run: () => void openCommands(), keys: mod('P')},
    {id: 'left', label: 'Afficher ou masquer le panneau latéral gauche', run: () => dock.setOpen('left', !dock.layout().left.open)},
    {id: 'right', label: 'Afficher ou masquer le panneau latéral droit', run: () => dock.setOpen('right', !dock.layout().right.open)},
  ].filter(entry => entry && supports(entry.id)).map(entry => ({...entry, icon: () => ribbonIcon(entry.id)}))
  let extensions = []
  // Buttons of core modules turned off are left out.
  const items = () => [...core.filter(entry => !entry.module || moduleOn(entry.module)), ...extensions]
  const top = element('div', {className: 'ardoisix-ribbon-group'})
  const button = entry => {
    const node = entry.plugin
      ? element('button', {type: 'button', className: 'ardoisix-ribbon-button ardoisix-ribbon-plugin', title: entry.label}, entry.icon(),
        ribbonName(entry.label))
      : item(entry.id, entry.label, entry.run, entry.keys, entry.module)
    if (entry.plugin) {
      node.setAttribute('aria-label', entry.label)
      node.dataset.plugin = entry.plugin
      node.addEventListener('click', event => entry.run(besideOf(node, event)))
    }
    return node
  }
  const folderButton = folder => {
    const node = element('button', {type: 'button', className: 'ardoisix-ribbon-button ardoisix-ribbon-folder', title: folder.name},
      folder.icon ? element('span', {className: 'ardoisix-ribbon-glyph', textContent: folder.icon, 'aria-hidden': 'true'}) : ribbonIcon('folder'),
      ribbonName(folder.name))
    node.setAttribute('aria-label', folder.name)
    node.setAttribute('aria-haspopup', 'menu')
    node.setAttribute('aria-expanded', 'false')
    node.addEventListener('click', () => openRibbonMenu(node, folder, 0))
    return node
  }
  // Menus and listeners belong to this mounted instance.
  const ribbonMenus = []
  function closeRibbonMenus(level = 0) {
    while (ribbonMenus.length > level) {
      const {menu, anchor} = ribbonMenus.pop()
      menu.remove()
      anchor.setAttribute('aria-expanded', 'false')
    }
    if (!ribbonMenus.length) {
      document.removeEventListener('pointerdown', outsideRibbonMenu, true)
      document.removeEventListener('keydown', ribbonMenuKeys, true)
    }
  }
  function outsideRibbonMenu(event) {
    if (!ribbonMenus.some(({menu, anchor}) => menu.contains(event.target) || anchor.contains(event.target))) closeRibbonMenus()
  }
  function ribbonMenuKeys(event) {
    const level = ribbonMenus.findIndex(({menu}) => menu.contains(document.activeElement))
    if (level < 0) { if (event.key === 'Escape') closeRibbonMenus(); return }
    const {menu, anchor} = ribbonMenus[level]
    const entries = [...menu.querySelectorAll('[role=menuitem]')]
    const index = entries.indexOf(document.activeElement)
    const step = {ArrowDown: 1, ArrowUp: -1}[event.key]
    if (step) {
      event.preventDefault()
      entries[(index + step + entries.length) % entries.length]?.focus()
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault()
      entries[event.key === 'Home' ? 0 : entries.length - 1]?.focus()
    } else if (event.key === 'ArrowRight' && document.activeElement?.getAttribute('aria-haspopup')) {
      event.preventDefault()
      document.activeElement.click()
    } else if (event.key === 'Escape' || (event.key === 'ArrowLeft' && level > 0)) {
      event.preventDefault()
      event.stopPropagation()
      closeRibbonMenus(level)
      anchor.focus()
    } else if (event.key === 'Tab') {
      closeRibbonMenus()
    }
  }

  /** Opens the menu of `folder` beside `anchor`, as level `level` of nested menus. */
  function openRibbonMenu(anchor, folder, level) {
    const open = ribbonMenus[level]?.anchor === anchor
    closeRibbonMenus(level)
    if (open) return
    const menu = element('div', {className: 'ardoisix-ribbon-menu', role: 'menu'})
    menu.setAttribute('aria-label', folder.name)
    for (const node of folder.children) {
      const entry = element('button', {type: 'button', role: 'menuitem', className: 'ardoisix-ribbon-menu-item'})
      if (node.kind === 'folder') {
        entry.append(node.icon ? element('span', {className: 'ardoisix-ribbon-glyph', textContent: node.icon, 'aria-hidden': 'true'}) : ribbonIcon('folder'),
          element('span', {textContent: node.name}), element('span', {className: 'ardoisix-ribbon-menu-more', textContent: '›', 'aria-hidden': 'true'}))
        entry.setAttribute('aria-haspopup', 'menu')
        entry.setAttribute('aria-expanded', 'false')
        entry.addEventListener('click', () => openRibbonMenu(entry, node, level + 1))
      } else {
        entry.append(node.item.icon(), element('span', {textContent: node.item.label}))
        if (node.item.plugin) entry.dataset.plugin = node.item.plugin
        else entry.dataset.ribbon = node.item.id
        entry.addEventListener('click', event => {
          const at = besideOf(entry, event)
          closeRibbonMenus()
          node.item.run(at)
          document.dispatchEvent(new CustomEvent('ardoisix:ribbon-run'))
        })
      }
      menu.append(entry)
    }
    document.body.append(menu)
    // Beside the button, kept inside the window.
    const rect = anchor.getBoundingClientRect()
    const size = menu.getBoundingClientRect()
    menu.style.left = `${Math.max(4, Math.min(rect.right + 4, innerWidth - size.width - 4))}px`
    menu.style.top = `${Math.max(4, Math.min(rect.top, innerHeight - size.height - 4))}px`
    anchor.setAttribute('aria-expanded', 'true')
    if (!ribbonMenus.length) {
      document.addEventListener('pointerdown', outsideRibbonMenu, true)
      document.addEventListener('keydown', ribbonMenuKeys, true)
    }
    ribbonMenus.push({menu, anchor})
    menu.querySelector('[role=menuitem]')?.focus()
  }


  let signature = ''
  function render() {
    const {layout, hidden} = arrangement()
    const list = items()
    // Rendered again only when something it shows changed, keeping the focus otherwise.
    const next = JSON.stringify([list.map(entry => [entry.id, entry.label]), layout, hidden])
    if (next === signature) return
    signature = next
    closeRibbonMenus()
    top.replaceChildren(...arrangeRibbon(list, layout, hidden).map(node => node.kind === 'folder' ? folderButton(node) : button(node.item)))
  }
  render()
  const bottom = element('div', {className: 'ardoisix-ribbon-group'},
    kind === 'encrypted'
      ? (supports('lock') ? item('lock', 'Verrouiller le coffre', () => run('lockNow')) : null)
      : (supports('close') ? item('close', 'Changer de coffre', () => run('switchVault')) : null),
    supports('settings') ? item('settings', 'Ouvrir les paramètres', openSettings, mod(',')) : null)
  const ribbon = element('nav', {className: 'ardoisix-ribbon'}, top, bottom)
  ribbon.setAttribute('aria-label', 'Ruban')
  // Its empty parts move the window, like the other top bars.
  ribbon.dataset.tauriDragRegion = 'deep'
  notebook.prepend(ribbon)
  return {
    element: ribbon,
    render,
    items,
    setVisible(visible) { ribbon.hidden = !visible },
    dispose() { closeRibbonMenus(); ribbon.remove() },
    setExtensions(list) { extensions = list; render() },
  }
}

/**
 * Editor of the ribbon arrangement: each button with its switch, each folder with its
 * name and icon; ↑ and ↓ move among siblings, « Ranger dans » moves into a folder.
 */
// --- Menus of the ribbon folders --------------------------------------------------------

