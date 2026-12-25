// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
//
// Phone layout: the writing area takes the whole screen. The ribbon becomes a sheet
// opened by a menu button at the bottom right, the tab strip becomes a sheet listing
// the open tabs, the status bar is replaced by the top of that menu and by notices, and
// the bars above the note slide away while scrolling down or typing, then slide back
// when scrolling up.

import {t} from './ardoisix-i18n.js'
import {PHONE_QUERY, barsAfterScroll, keyboardHeight, keyboardOf, noticeOf, sideSwipe, tabsLabel} from './ardoisix-phone-model.mjs'

const SVG = 'http://www.w3.org/2000/svg'
const DISMISS = 70
const QUIET = 350
const NOTICE = 4000

function element(tag, properties = {}, ...children) {
  const node = Object.assign(document.createElement(tag), properties)
  node.append(...children.filter(child => child !== undefined && child !== null))
  return node
}

function glyph(d) {
  const svg = document.createElementNS(SVG, 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  const path = document.createElementNS(SVG, 'path')
  path.setAttribute('d', d)
  svg.append(path)
  return svg
}

/**
 * Let a bottom sheet be dragged down to close it: by touch from anywhere while its
 * content is scrolled to the top, or with the mouse from its handle.
 */
function swipeToDismiss(sheet, close) {
  let start = null
  let moved = 0
  const begin = y => { start = {y, top: sheet.scrollTop}; moved = 0 }
  const move = (y, event) => {
    if (!start || start.top > 0) return
    moved = Math.max(0, y - start.y)
    if (moved <= 8) return
    // The sheet follows the finger instead of scrolling.
    if (event.cancelable) event.preventDefault()
    sheet.classList.add('ardoisix-sheet-dragging')
    sheet.style.transform = `translateY(${moved}px)`
  }
  const end = () => {
    if (!start) return
    start = null
    sheet.classList.remove('ardoisix-sheet-dragging')
    sheet.style.transform = ''
    if (moved > DISMISS) close()
  }
  sheet.addEventListener('touchstart', event => begin(event.touches[0].clientY), {passive: true})
  sheet.addEventListener('touchmove', event => move(event.touches[0].clientY, event), {passive: false})
  sheet.addEventListener('touchend', end)
  sheet.addEventListener('touchcancel', end)
  sheet.addEventListener('pointerdown', event => {
    if (event.pointerType !== 'mouse' || !event.target.closest('.ardoisix-sheet-handle')) return
    begin(event.clientY)
    sheet.setPointerCapture?.(event.pointerId)
  })
  sheet.addEventListener('pointermove', event => { if (event.pointerType === 'mouse') move(event.clientY, event) })
  sheet.addEventListener('pointerup', event => { if (event.pointerType === 'mouse') end() })
  sheet.addEventListener('pointercancel', event => { if (event.pointerType === 'mouse') end() })
  // A drag is not a tap on the button where it started.
  sheet.addEventListener('click', event => {
    if (moved > 8) { event.stopPropagation(); event.preventDefault() }
    moved = 0
  }, true)
}

/**
 * On a touch screen a long press selects the word under the finger, with the selection
 * handles and the menu of the system, instead of opening the menu of the editor: the
 * word can then be made a link. A right click with a mouse still opens that menu.
 */
function keepLongPressSelection() {
  let lastPointer = 'mouse'
  globalThis.addEventListener('pointerdown', event => { lastPointer = event.pointerType }, true)
  globalThis.addEventListener('contextmenu', event => {
    const pointer = typeof event.pointerType === 'string' && event.pointerType ? event.pointerType : lastPointer
    if (pointer !== 'touch' && pointer !== 'pen') return
    if (!(event.target instanceof Element) || !event.target.closest('.note-pane')) return
    // The default action (the selection of the system) goes on; the editor never sees it.
    event.stopImmediatePropagation()
  }, true)
  // The editor also opens its menu after a long touch of its own, timed from touchstart:
  // once its timer is set, a touchcancel clears it. The touch itself goes on.
  globalThis.addEventListener('touchstart', event => {
    const target = event.target
    if (event.touches.length !== 1 || !(target instanceof Element) || !target.closest('.note-pane')) return
    setTimeout(() => target.dispatchEvent(new Event('touchcancel', {bubbles: true})))
  }, {capture: true, passive: true})
}

/** Whether `node` or a box holding it scrolls sideways, as the formatting bar or a table. */
function scrollsAcross(node) {
  for (let box = node; box instanceof Element && box !== document.body; box = box.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(box).overflowX) && box.scrollWidth > box.clientWidth + 1) return true
  }
  return false
}

/**
 * A swipe from an edge of the screen inwards opens the side panel of that edge, and one
 * from an open side towards its edge closes it, while `active()`. `sides` reads and sets
 * whether a side is open. Android keeps the very edge for its back gesture: the band
 * where a swipe may start is wider than that.
 */
function swipeSides(sides, active) {
  let start = null
  document.addEventListener('touchstart', event => {
    start = null
    if (event.touches.length !== 1 || !active()) return
    const target = event.target instanceof Element ? event.target : null
    if (target && scrollsAcross(target)) return
    const touch = event.touches[0]
    start = {x: touch.clientX, y: touch.clientY, inside: target?.closest('.ardoisix-dock')?.dataset.side ?? null}
  }, {capture: true, passive: true})
  document.addEventListener('touchend', event => {
    const touch = event.changedTouches[0]
    const action = start && touch && sideSwipe(start, {x: touch.clientX, y: touch.clientY}, globalThis.innerWidth,
      {left: sides.isOpen('left'), right: sides.isOpen('right')})
    start = null
    if (action) sides.setOpen(action.side, action.open)
  }, {capture: true, passive: true})
  // Only a cancellation by the system: the long press of the editor sends one of its own.
  document.addEventListener('touchcancel', event => { if (event.isTrusted) start = null }, {capture: true, passive: true})
}

/**
 * Mount the phone layout; it applies while the window is at most 700 pixels wide. `sides`
 * ({isOpen(side), setOpen(side, open)}) lets swipes from the edges open the side panels.
 */
export function mountPhone({sides} = {}) {
  if (!globalThis.ardoisixLongPress) {
    globalThis.ardoisixLongPress = true
    keepLongPressSelection()
  }
  const notebook = document.getElementById('notebook')
  const ribbon = notebook?.querySelector(':scope > .ardoisix-ribbon')
  const deskbar = notebook?.querySelector('.deskbar')
  const query = globalThis.matchMedia?.(PHONE_QUERY)
  if (!notebook || !ribbon || !deskbar || !query || notebook.querySelector('.ardoisix-phone-menu-button')) return
  const body = document.body

  // --- Sheets ----------------------------------------------------------------------
  const scrim = element('div', {className: 'ardoisix-sheet-scrim'})
  const tabsSheet = element('div', {className: 'ardoisix-sheet ardoisix-phone-tabs-sheet'})
  tabsSheet.setAttribute('role', 'dialog')
  tabsSheet.setAttribute('aria-label', 'Onglets ouverts')
  ribbon.classList.add('ardoisix-sheet')
  // The status bar is gone on a phone: the menu shows its saving state and counts.
  const info = element('p', {className: 'ardoisix-phone-info'})
  ribbon.prepend(element('div', {className: 'ardoisix-sheet-handle'}), info)
  const statusNode = document.getElementById('status')
  const wordsNode = document.getElementById('words')
  const showInfo = () => {
    info.textContent = [statusNode?.textContent, wordsNode?.textContent].map(text => text?.trim()).filter(Boolean).join(' · ')
  }
  tabsSheet.append(element('div', {className: 'ardoisix-sheet-handle'}))
  const tabsList = element('div', {className: 'ardoisix-phone-tabs-list'})
  tabsSheet.append(tabsList)
  let openSheet = null
  const setOpen = (sheet, open) => {
    sheet.classList.toggle('ardoisix-sheet-open', open)
    sheet.inert = !open && body.classList.contains('ardoisix-phone')
  }
  // True when a sheet was open.
  const closeSheet = () => {
    if (!openSheet) return false
    setOpen(openSheet, false)
    openSheet = null
    scrim.classList.remove('ardoisix-sheet-open')
    menuButton.setAttribute('aria-expanded', 'false')
    return true
  }
  const showSheet = sheet => {
    if (openSheet === sheet) return closeSheet()
    closeSheet()
    showBars()
    openSheet = sheet
    setOpen(sheet, true)
    scrim.classList.add('ardoisix-sheet-open')
    if (sheet === ribbon) { showInfo(); menuButton.setAttribute('aria-expanded', 'true') }
  }
  scrim.addEventListener('click', closeSheet)
  swipeToDismiss(ribbon, closeSheet)
  swipeToDismiss(tabsSheet, closeSheet)
  // A command of the menu closes it.
  ribbon.addEventListener('click', event => {
    if (body.classList.contains('ardoisix-phone') && event.target.closest('button') && !event.target.closest('[aria-haspopup]')) closeSheet()
  })
  // So does a command chosen in the menu of a ribbon folder.
  document.addEventListener('ardoisix:ribbon-run', () => { if (body.classList.contains('ardoisix-phone')) closeSheet() })
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && openSheet) closeSheet() })

  // --- Menu button -----------------------------------------------------------------
  const menuButton = element('button', {type: 'button', className: 'ardoisix-phone-menu-button', title: t('Menu')},
    glyph('M4 7h16 M4 12h16 M4 17h16'))
  menuButton.setAttribute('aria-label', t('Menu'))
  menuButton.setAttribute('aria-expanded', 'false')
  menuButton.addEventListener('click', () => showSheet(ribbon))

  // --- Open tabs -------------------------------------------------------------------
  const tabsButton = element('button', {type: 'button', className: 'ardoisix-phone-tabs'})
  tabsButton.setAttribute('aria-haspopup', 'dialog')
  const tabs = () => [...document.querySelectorAll('#note-tabs .note-tab-group')]
  const countTabs = () => {
    const count = tabs().length
    tabsButton.textContent = String(count)
    const label = tabsLabel(count, t)
    tabsButton.title = label
    tabsButton.setAttribute('aria-label', label)
  }
  const renderTabs = () => {
    tabsList.replaceChildren()
    for (const group of tabs()) {
      const [tab, , close] = group.querySelectorAll(':scope > button')
      if (!tab) continue
      const row = element('div', {className: 'ardoisix-phone-tab'})
      const open = element('button', {type: 'button', className: 'ardoisix-phone-tab-open',
        textContent: tab.querySelector('.note-tab-title')?.textContent ?? tab.textContent})
      if (tab.getAttribute('aria-selected') === 'true') open.setAttribute('aria-current', 'page')
      open.addEventListener('click', () => { tab.click(); closeSheet() })
      row.append(open)
      if (close) {
        const remove = element('button', {type: 'button', className: 'ardoisix-phone-tab-close', textContent: '×',
          title: close.title})
        remove.setAttribute('aria-label', close.getAttribute('aria-label') ?? close.title)
        remove.addEventListener('click', () => { close.click(); setTimeout(() => tabs().length ? renderTabs() : closeSheet(), 0) })
        row.append(remove)
      }
      tabsList.append(row)
    }
    const add = element('button', {type: 'button', className: 'ardoisix-phone-tab-add', textContent: `＋ ${t('Ouvrir un onglet')}`})
    add.addEventListener('click', () => { closeSheet(); document.querySelector('#note-tabs .note-tab-add')?.click() })
    tabsList.append(add)
  }
  tabsButton.addEventListener('click', () => { renderTabs(); showSheet(tabsSheet) })
  const strip = document.getElementById('note-tabs')
  if (strip) new MutationObserver(countTabs).observe(strip, {childList: true, subtree: true})
  countTabs()
  deskbar.querySelector('#path')?.before(tabsButton)

  // --- Bars hidden while writing -----------------------------------------------------
  let hidden = false
  let quietUntil = 0
  const setHidden = value => {
    if (value === hidden) return
    hidden = value
    quietUntil = Date.now() + QUIET
    body.classList.toggle('ardoisix-bars-hidden', value)
  }
  const showBars = () => setHidden(false)
  const tops = new WeakMap()
  document.addEventListener('scroll', event => {
    const target = event.target
    if (!body.classList.contains('ardoisix-phone') || !(target instanceof Element) || !target.closest('#view')) return
    const top = target.scrollTop
    const previous = tops.get(target) ?? top
    tops.set(target, top)
    if (Date.now() < quietUntil) return
    setHidden(barsAfterScroll(hidden, {top, delta: top - previous}))
  }, {capture: true, passive: true})
  // Typing in the note hides the bars; the menu button brings them back.
  document.addEventListener('beforeinput', event => {
    if (body.classList.contains('ardoisix-phone') && event.target instanceof Element && event.target.closest('#view')) setHidden(true)
  }, true)

  // The note bar slides out by its own height.
  const measure = () => body.style.setProperty('--ardoisix-deskbar-height', `${deskbar.offsetHeight}px`)
  if (globalThis.ResizeObserver) new ResizeObserver(() => { if (!hidden) measure() }).observe(deskbar)
  measure()

  // On-screen keyboard: the system pans the page or resizes the window (Android). The page
  // follows the visible part of the screen so that the bars and the caret stay above it.
  const viewport = globalThis.visualViewport
  if (viewport) {
    const root = document.documentElement.style
    // The tallest window seen at this width: shorter by a keyboard height, one is shown.
    let width = 0
    let tallest = 0
    const follow = () => {
      if (globalThis.innerWidth !== width) { width = globalThis.innerWidth; tallest = 0 }
      tallest = Math.max(tallest, globalThis.innerHeight)
      // Not on a wide window, nor while the user zooms in.
      const off = !query.matches || viewport.scale > 1.01
      const keyboard = off ? {top: 0, covered: 0, shown: false}
        : keyboardOf({tallest, inner: globalThis.innerHeight, height: viewport.height, top: viewport.offsetTop})
      root.setProperty('--ardoisix-viewport-top', `${keyboard.top}px`)
      root.setProperty('--ardoisix-keyboard', `${keyboard.covered}px`)
      body.classList.toggle('ardoisix-keyboard', keyboard.shown)
      // The last keyboard's height, kept once it hides: the formatting panel takes its place.
      const lost = off ? 0 : keyboardHeight({tallest, height: viewport.height})
      if (lost) root.setProperty('--ardoisix-keyboard-height', `${lost}px`)
    }
    viewport.addEventListener('resize', follow)
    viewport.addEventListener('scroll', follow)
    query.addEventListener?.('change', follow)
    follow()
  }

  // Statuses other than the routine saving states show for a moment, once: the counts
  // changing at each keystroke do not show the same status again.
  const toast = element('p', {className: 'ardoisix-phone-toast', role: 'status'})
  let toastTimer = 0
  let announced = null
  toast.addEventListener('click', () => toast.classList.remove('ardoisix-phone-toast-shown'))
  const announce = () => {
    if (openSheet === ribbon) showInfo()
    const status = statusNode?.textContent ?? ''
    // The same status re-announces only once the toast has faded, so a repeated
    // command (e.g. checking for an update again) shows its notice anew, while the
    // counts changing at each keystroke never flash the same status twice.
    if (status === announced && toast.classList.contains('ardoisix-phone-toast-shown')) return
    announced = status
    const notice = body.classList.contains('ardoisix-phone') ? noticeOf(status, t) : null
    if (!notice) return
    toast.textContent = notice
    toast.classList.add('ardoisix-phone-toast-shown')
    clearTimeout(toastTimer)
    toastTimer = setTimeout(() => toast.classList.remove('ardoisix-phone-toast-shown'), NOTICE)
  }
  if (statusNode) new MutationObserver(announce).observe(statusNode, {childList: true, subtree: true, characterData: true})
  if (wordsNode) new MutationObserver(() => { if (openSheet === ribbon) showInfo() })
    .observe(wordsNode, {childList: true, subtree: true, characterData: true})

  notebook.append(scrim, tabsSheet, menuButton, toast)
  const apply = () => {
    const phone = query.matches
    // Sheets and bars move once in place: entering the layout does not animate them.
    body.classList.remove('ardoisix-phone-animated')
    body.classList.toggle('ardoisix-phone', phone)
    if (phone) requestAnimationFrame(() => requestAnimationFrame(() => body.classList.add('ardoisix-phone-animated')))
    if (!phone) { closeSheet(); setHidden(false) }
    setOpen(ribbon, openSheet === ribbon)
    setOpen(tabsSheet, openSheet === tabsSheet)
    measure()
  }
  query.addEventListener?.('change', apply)
  apply()
  if (sides) swipeSides(sides, () => body.classList.contains('ardoisix-phone') && !openSheet && !document.querySelector('dialog[open]'))
  return {showBars, closeSheet}
}
