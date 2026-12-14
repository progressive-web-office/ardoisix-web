// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * The language of the interface. Code asks for its text with `t(french)`; the rest of
 * the interface, written in French, is translated in the page as it appears: whole
 * texts and the title, label, placeholder and alternative text of elements. Notes and
 * everything showing their content (editor, reading, names, properties, search
 * results, bases, canvases) are never touched.
 */

import modules from './modules.js'
import {EN} from './ardoisix-i18n-en.mjs'
import {chooseLanguage, createTranslator, format, labelNames} from './ardoisix-i18n-model.mjs'

const CATALOGS = {en: EN}
const ATTRIBUTES = ['title', 'aria-label', 'placeholder', 'alt', 'aria-description', 'data-tooltip']
/** Content of the vault: notes, their names, paths, properties and views. */
const CONTENT = [
  '.ProseMirror', '.note-reading', '.note-file-title', '.note-source', 'textarea', 'pre', 'code',
  '#tree', '#note-tabs', '#path', '.note-properties', '#body-results', '.note-embed', '.note-preview',
  '.ardoisix-base-rows', '.ardoisix-base-name', '.ardoisix-base-views', '.canvas-view', '.ardoisix-note-backlinks li',
  '.ardoisix-recent', '.ardoisix-start-note', '[contenteditable="true"]', 'iframe', '[data-i18n-skip]',
].join(', ')

/** Where the device keeps its language, for the screens shown before a vault opens. */
export const LANGUAGE_KEY = 'ardoisix.language'

let current = 'fr'
let translate = () => undefined
let translateCode = () => undefined
const texts = new WeakMap()
const attributes = new WeakMap()
let observer = null
let menuSet = false

/** The names of a text of the interface in French and in English, for searching it in either. */
export const names = labelNames(EN)

/** The language shown: `fr` or `en`. */
export const language = () => current

/** The text of the interface for `french`, with `values` put into its {0}, {1}… or {name}. */
export function t(french, values) {
  const shown = current === 'fr' ? french : translateCode(french) ?? french
  return values === undefined ? shown : format(shown, values)
}

const skipped = element => Boolean(element?.closest?.(CONTENT))

function translateText(node) {
  if (skipped(node.parentElement)) return
  let state = texts.get(node)
  if (!state || node.data !== state.shown) state = {source: node.data}
  state.shown = current === 'fr' ? state.source : translate(state.source) ?? state.source
  texts.set(node, state)
  if (node.data !== state.shown) node.data = state.shown
}

function translateAttributes(element) {
  let states = attributes.get(element)
  for (const name of ATTRIBUTES) {
    const value = element.getAttribute(name)
    if (value === null) continue
    states ??= new Map()
    let state = states.get(name)
    if (!state || value !== state.shown) state = {source: value}
    state.shown = current === 'fr' ? state.source : translate(state.source) ?? state.source
    states.set(name, state)
    if (value !== state.shown) element.setAttribute(name, state.shown)
  }
  if (states) attributes.set(element, states)
}

function translateTree(root) {
  if (root.nodeType === Node.TEXT_NODE) return translateText(root)
  if (root.nodeType !== Node.ELEMENT_NODE && root.nodeType !== Node.DOCUMENT_NODE) return
  if (root.nodeType === Node.ELEMENT_NODE) {
    if (skipped(root)) return
    translateAttributes(root)
  }
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode: node => node.nodeType === Node.ELEMENT_NODE && node.matches(CONTENT) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
  })
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.nodeType === Node.TEXT_NODE) {
      if (/\S/.test(node.data)) translateText(node)
    } else {
      translateAttributes(node)
    }
  }
}

function watch() {
  if (observer) return
  observer = new MutationObserver(records => {
    for (const record of records) {
      if (record.type === 'childList') for (const node of record.addedNodes) translateTree(node)
      else if (record.type === 'characterData') translateText(record.target)
      else if (record.type === 'attributes' && !skipped(record.target)) translateAttributes(record.target)
    }
  })
  observer.observe(document, {subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRIBUTES})
}

/**
 * Show the interface in the language of `setting` (`system`, `fr` or `en`): its text,
 * the editor of Progressive Web Office, and the language of the page (dates of bases).
 */
export async function applyLanguage(setting) {
  const next = chooseLanguage(setting, globalThis.navigator?.languages ?? [globalThis.navigator?.language])
  const changed = next !== current
  current = next
  // Text of the page is matched against templates with enough text of their own only.
  translate = next === 'fr' ? () => undefined : createTranslator(CATALOGS[next], {minFixed: 8})
  translateCode = next === 'fr' ? () => undefined : createTranslator(CATALOGS[next])
  document.documentElement.lang = next
  if (changed) translateTree(document)
  // French is the text of the interface: nothing to watch.
  if (next === 'fr') { observer?.disconnect(); observer = null } else watch()
  // The menu bar of macOS follows, built by the Rust process.
  if (changed || !menuSet) {
    menuSet = true
    globalThis.__TAURI__?.core?.invoke?.('menu_language', {language: next})?.catch?.(() => {})
  }
  try {
    const locale = await import(modules.locale)
    if (locale.getLocale?.() !== next) locale.setLocale?.(next)
  } catch { /* the editor keeps its language */ }
  if (changed) document.dispatchEvent(new CustomEvent('ardoisix:language', {detail: next}))
  return next
}
