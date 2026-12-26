// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// One side panel drawn by ManyUI (WEB-013, WEB-015, WEB-016): it mounts the component once in its
// host element, draws each input as a new revision of its screen, passes on only the
// intents of the revision shown, and says once why it gives the usual panel back.
import type {Build, Loaded, PanelInput} from './ardoisix-manyui-tags.mjs'
import type {Options} from './vendor/manyui-web/component.js'

type Ready = Extract<Loaded, {ok: true}>
type Component = ReturnType<Ready['mount']>

/** Where the panel's host element goes: the body of the side panel. */
export interface Slot {
  contains(node: Node): boolean
  replaceChildren(...nodes: Node[]): void
}

export interface PanelDeps {
  /** The screen ID of the document, e.g. `ardoisix-links`. */
  screen: string
  /** The panel, as the console names it, e.g. `outgoing links`. */
  name: string
  /** The element the component is mounted in. */
  host: HTMLElement
  load(): Promise<Loaded>
  /** The builder of this panel's document. */
  pick(loaded: Ready): Build
  /** Mount options beside `manyui`, `onIntent` and `onError`. */
  options: Omit<Options, 'manyui' | 'onIntent' | 'onError'>
  /** An action on an item of the revision shown: its ID decoded, and as given. */
  onItem(action: string, item: unknown[], raw: string): void
  /** The window should start at `first`. */
  onNeed(first: number): void
  warn?(message: string): void
}

export interface ManyUIPanel {
  /** Draw the input in `slot`; false when the caller should draw its usual panel. */
  draw(slot: Slot, input: PanelInput): Promise<boolean>
  close(): void
}

interface ItemEvent {
  type?: string
  screen_id?: string
  revision?: number
  action?: {type?: string, item?: unknown, first?: unknown}
}

export function createManyUIPanel(deps: PanelDeps): ManyUIPanel {
  const warn = deps.warn ?? ((message: string) => console.warn(message))
  const said = new Set<string>()
  let revision = 0
  let component: Component | null = null
  let refusal: {code?: string} | null = null

  const fallback = (reason: string): false => {
    if (!said.has(reason)) {
      said.add(reason)
      warn(`ManyUI ${deps.name} panel: ${reason}; showing the usual panel.`)
    }
    return false
  }
  const close = () => { component?.unmount(); component = null }

  function onIntent(event: ItemEvent) {
    if (event?.type !== 'item' || event.screen_id !== deps.screen) return
    if (event.revision !== undefined && event.revision !== revision) return
    const action = event.action ?? {}
    if (action.type === 'need' && typeof action.first === 'number') { deps.onNeed(action.first); return }
    if (typeof action.type !== 'string' || typeof action.item !== 'string') return
    let item: unknown
    try { item = JSON.parse(action.item) } catch { return }
    if (Array.isArray(item)) deps.onItem(action.type, item, action.item)
  }

  async function draw(slot: Slot, input: PanelInput): Promise<boolean> {
    const loaded = await deps.load()
    if (!loaded.ok) return fallback(loaded.reason)
    let doc: string
    try {
      doc = deps.pick(loaded)({...input, screen: deps.screen, revision: ++revision})
    } catch (error) {
      return fallback(error instanceof Error ? error.message : String(error))
    }
    component ??= loaded.mount(deps.host, {...deps.options, manyui: loaded.manyui,
      onIntent: event => onIntent(event as ItemEvent), onError: refused => { refusal = refused }})
    if (!component.render(doc)) {
      close()
      return fallback(`the component refused the document (${refusal?.code ?? 'no code'})`)
    }
    if (!slot.contains(deps.host)) slot.replaceChildren(deps.host)
    return true
  }

  return {draw, close}
}
