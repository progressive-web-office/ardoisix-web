// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// The outline panel of the open note (WEB-022), docked as `outline` (**Plan de la note**):
// the headings of the note shown in the active pane, in visual, Markdown and reading modes.
// Selecting a heading scrolls the note to it; in Markdown mode the caret goes to its line.
// The host gives the active pane and what to watch; the styles are in `ardoisix-dock.css`.
import {headingIndents, lineOf, markdownHeadings, outlineMessage, sameHeadings} from './ardoisix-outline-model.mjs'

/** A heading of a pane: drawn by the editor or the reader (`node`), or of the Markdown source (`offset`). */
export interface PaneHeading {
  level: number
  text: string
  node?: Element
  offset?: number
}

/** The headings of a pane, with the Markdown source they come from in Markdown mode. */
export interface PaneOutline {
  headings: PaneHeading[]
  source?: HTMLTextAreaElement
}

export interface OutlineOptions {
  /** The note pane whose outline to show, or null when no note is shown. */
  activePane(): Element | null
  /** Call `changed` whenever the shown note may have changed; gives the function that stops. */
  watch(changed: () => void): () => void
  document?: Document
  /** Run `run` once the changes settle; gives the function that cancels it. */
  schedule?(run: () => void): () => void
  /** The height of a line of the Markdown source, in pixels. */
  lineHeight?(source: HTMLTextAreaElement): number
}

export interface Outline {
  element: HTMLElement
  refresh(): void
  dispose(): void
}

/** The pane of the active group of the notebook, or of its main view. */
export function activePaneIn(root: ParentNode): Element | null {
  return root.querySelector('.dock-group.dock-active .note-pane') ?? root.querySelector('#view .note-pane')
}

/** Watch the notes of `workspace`: their drawing, modes and typing anywhere in `document`. */
export function watchWorkspace(workspace: Node, document: Document = globalThis.document): (changed: () => void) => () => void {
  return changed => {
    const observer = new MutationObserver(changed)
    observer.observe(workspace, {subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['data-mode', 'class']})
    document.addEventListener('input', changed, true)
    document.addEventListener('focusin', changed, true)
    return () => {
      observer.disconnect()
      document.removeEventListener('input', changed, true)
      document.removeEventListener('focusin', changed, true)
    }
  }
}

/** The headings of the note shown in `pane`, whatever its mode; null without a pane. */
export function headingsOf(pane: Element | null): PaneOutline | null {
  if (!pane) return null
  const source = pane.querySelector<HTMLTextAreaElement>('textarea.note-source')
  if (source && (pane as HTMLElement).dataset.mode === 'code') return {headings: markdownHeadings(source.value), source}
  const root = pane.querySelector('.ProseMirror') ?? pane.querySelector('.note-reading')
  if (!root) return {headings: []}
  return {headings: [...root.querySelectorAll('h1, h2, h3, h4, h5, h6')]
    .filter(node => !node.classList.contains('note-file-title') && node.textContent?.trim())
    .map(node => ({level: Number(node.tagName[1]), text: node.textContent!.trim(), node}))}
}

const later = (run: () => void) => {
  const timer = setTimeout(run, 150)
  return () => clearTimeout(timer)
}

function sourceLineHeight(source: HTMLTextAreaElement): number {
  return parseFloat(getComputedStyle(source).lineHeight) || 24
}

/** The outline panel. The list is rebuilt only when the headings change, so its focus stays. */
export function createOutline({activePane, watch, document = globalThis.document, schedule = later, lineHeight = sourceLineHeight}: OutlineOptions): Outline {
  const element = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '') => Object.assign(document.createElement(tag), {className})
  const list = element('ol', 'ardoisix-outline-list')
  const empty = element('p', 'ardoisix-panel-empty')
  const node = element('div', 'ardoisix-outline')
  node.id = 'ardoisix-outline'
  node.append(list, empty)
  let found: PaneOutline | null = null, alive = true, cancel: (() => void) | null = null

  // The note may have changed since the list was drawn (a mode shown, a key typed): read it
  // again, and go only if the heading at this place is still the one selected.
  function go(index: number, selected: PaneHeading) {
    if (!alive) return
    cancel?.()
    cancel = null
    refresh()
    const heading = found?.headings[index]
    if (!heading || heading.level !== selected.level || heading.text !== selected.text) return
    if (heading.node) heading.node.scrollIntoView({block: 'start', behavior: 'smooth'})
    else if (found?.source && heading.offset !== undefined) {
      const source = found.source
      source.focus()
      source.setSelectionRange(heading.offset, heading.offset)
      source.scrollTop = lineOf(source.value, heading.offset) * lineHeight(source)
    }
  }

  function refresh() {
    if (!alive) return
    const shown = headingsOf(activePane())
    const headings = shown?.headings ?? []
    const same = found !== null && sameHeadings(found.headings, headings)
    found = shown ?? {headings: []}
    if (!same) {
      const indents = headingIndents(headings)
      list.replaceChildren(...headings.map((heading, index) => {
        const button = element('button')
        button.type = 'button'
        button.textContent = heading.text
        button.style.paddingInlineStart = `${(5 + indents[index]! * 9) / 10}rem`
        button.addEventListener('click', () => go(index, heading))
        const item = element('li')
        item.dataset.level = String(heading.level)
        item.append(button)
        return item
      }))
    }
    const message = outlineMessage(shown !== null, headings.length)
    empty.hidden = !message
    if (empty.textContent !== message) empty.textContent = message
  }

  const changed = () => { cancel?.(); cancel = schedule(() => { cancel = null; refresh() }) }
  const stop = watch(changed)
  refresh()
  return {
    element: node,
    refresh,
    dispose() {
      if (!alive) return
      alive = false
      cancel?.()
      stop()
    },
  }
}
