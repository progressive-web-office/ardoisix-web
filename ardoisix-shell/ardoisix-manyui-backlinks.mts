// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// The experimental ManyUI incoming links panel (WEB-016): the notes citing the open note,
// in the order the host found them, each unfolding to its lines citing it as plain text.
// Activating a note or a line opens the note; the expander folds it. The panel keeps its
// own state (folded notes, window, focus) and starts again for another note.
import type {ManyUIPanel, PanelDeps, Slot} from './ardoisix-manyui-panel.mjs'
import type {Loaded, PanelInput} from './ardoisix-manyui-tags.mjs'

/** A note citing the open one, with its lines citing it, as the side panel reads them. */
export interface Citing {
  path: string
  contexts: string[]
}

/** What the panel remembers of the note shown. */
export interface BacklinksState {
  collapsed: Set<string>
  offset: number
  focused: string | null
}

export interface BacklinksDeps {
  load(): Promise<Loaded>
  open(path: string): void
  /** The element the component is mounted in. */
  host: HTMLElement
  warn?(message: string): void
  /** The panel controller: createManyUIPanel, or a fake in tests. Given, not imported, so
   * that this module and the controller stay separate entries for the Ardoisix hosts. */
  panel(deps: PanelDeps): ManyUIPanel
}

export interface ManyUIBacklinks {
  /** Draw the notes citing `path` in `slot`; false when the caller should draw its usual panel. */
  draw(slot: Slot, path: string, found: Citing[]): Promise<boolean>
  close(): void
}

/** The input of the backlinks document (crates/panel-view: src/backlinks.rs). */
export function backlinksInput(found: Citing[], state: BacklinksState): PanelInput {
  return {
    title: 'Liens entrants', labels: {note: 'Note', count: 'Lignes'},
    notes: found.map(note => ({path: note.path, lines: note.contexts})),
    collapsed: [...state.collapsed], offset: state.offset, focused: state.focused,
  }
}

export function createManyUIBacklinks(deps: BacklinksDeps): ManyUIBacklinks {
  const state: BacklinksState = {collapsed: new Set(), offset: 0, focused: null}
  let shown: {slot: Slot, path: string, found: Citing[]} | null = null
  const redraw = () => { if (shown) void draw(shown.slot, shown.path, shown.found) }
  const panel = deps.panel({
    screen: 'ardoisix-backlinks', name: 'incoming links', host: deps.host,
    load: () => deps.load(), pick: loaded => loaded.buildBacklinks,
    options: {activateOn: 'click', showTitle: false, density: 'compact'},
    onItem(action, item, raw) {
      state.focused = raw
      const [kind, path] = item
      if (typeof path !== 'string') return
      if (action === 'activate' && (kind === 'incoming' || kind === 'line')) deps.open(path)
      else if (action === 'toggle' && kind === 'incoming') {
        if (!state.collapsed.delete(path)) state.collapsed.add(path)
        redraw()
      }
    },
    onNeed(first) { state.offset = first; redraw() },
    ...(deps.warn ? {warn: deps.warn} : {}),
  })

  function draw(slot: Slot, path: string, found: Citing[]): Promise<boolean> {
    if (shown?.path !== path) Object.assign(state, {collapsed: new Set(), offset: 0, focused: null})
    shown = {slot, path, found}
    return panel.draw(slot, backlinksInput(found, state))
  }

  return {draw, close: () => { shown = null; panel.close() }}
}
