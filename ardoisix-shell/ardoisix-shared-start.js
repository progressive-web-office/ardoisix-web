// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
import {ribbonIcon} from './ardoisix-ribbon-icons.js'
function element(tag, properties = {}, ...children) {const node=Object.assign(document.createElement(tag), properties);node.append(...children.filter(child=>child!==undefined && child!==null));return node}
export function mountStartPage({workspace, apple, openCommands, hasCalendar, run, click, recent, hideRecent = () => {}, current = () => null, openNote = () => {}, watchNodes = [], supports = () => true, shortcutText}) {
  if (!workspace || workspace.querySelector('.ardoisix-start')) return
  const keys = shortcutText ?? (key => apple ? `⌘ ${key}` : `Ctrl+${key}`)
  const choice = (icon, label, action, key, module) => {
    const button = element('button', {type: 'button', className: 'ardoisix-start-choice'}, ribbonIcon(icon),
      element('span', {textContent: label}), key ? element('kbd', {textContent: keys(key)}) : null)
    if (module) button.dataset.module = module
    button.addEventListener('click', action)
    return button
  }
  const page = element('nav', {className: 'ardoisix-start', hidden: true},
    supports('newNote') ? choice('newNote', 'Nouvelle note', () => click('#new'), 'N') : null,
    hasCalendar && supports('dailyNote') ? choice('today', 'Note du jour', () => run('dailyNote'), undefined, 'calendar') : null,
    supports('newBase') ? choice('base', 'Nouvelle base', () => run('newBase')) : null,
    supports('newCanvas') ? choice('canvas', 'Nouveau canevas', () => run('newCanvas')) : null,
    supports('find') ? choice('goto', 'Aller au fichier', () => click('#find'), 'O') : null,
    supports('searchContent') ? choice('content', 'Chercher dans le contenu', () => click('#body-find')) : null,
    supports('palette') ? choice('palette', 'Palette de commandes', () => void openCommands(), 'P') : null)
  page.setAttribute('aria-label', 'Aucune note ouverte')
  // The notes edited last, read again each time the page shows.
  const recentList = element('ul', {className: 'ardoisix-start-recent'})
  recentList.setAttribute('aria-label', 'Notes récemment modifiées')
  const hide = element('button', {type: 'button', className: 'ardoisix-start-recent-hide', textContent: '×', title: 'Masquer cette liste'})
  hide.setAttribute('aria-label', 'Masquer les notes modifiées récemment')
  hide.addEventListener('click', () => void hideRecent())
  const recentBlock = element('section', {className: 'ardoisix-start-recent-block', hidden: true},
    element('div', {className: 'ardoisix-start-recent-head'}, element('h2', {textContent: 'Modifiées récemment'}), hide), recentList)
  page.append(recentBlock)
  const showRecent = () => {
    const paths = recent()
    recentBlock.hidden = !paths.length
    recentList.replaceChildren(...paths.map(path => {
      const slash = path.lastIndexOf('/')
      const button = element('button', {type: 'button', className: 'ardoisix-start-note', title: path},
        element('span', {textContent: path.slice(slash + 1).replace(/\.md$/i, '')}),
        slash > 0 ? element('small', {textContent: path.slice(0, slash)}) : null)
      button.addEventListener('click', () => void openNote(path))
      return element('li', {}, button)
    }))
  }
  workspace.append(page)
  const update = () => {
    const hidden = Boolean(current())
    if (!hidden && page.hidden) showRecent()
    page.hidden = hidden
  }
  const observers = watchNodes.filter(Boolean).map(node => { const observer = new MutationObserver(update); observer.observe(node, {childList: true, subtree: true, characterData: true}); return observer })
  update()
  return {element: page, refresh: update, dispose() { for (const observer of observers) observer.disconnect(); page.remove() }}
}

