// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later

// Placement of the side panels. Each side holds columns side by side; a column stacks
// groups of panels; a group shows its panels as tabs. Columns share the width of their
// side and groups the height of their column. Pure functions so that the rules can be
// tested without a browser; the same limits are checked in Rust.

/** A side of the notes. */
export type Side = 'left' | 'right'
/** Panels shown as tabs, or side by side when stacked. */
export interface Group {panels: string[], active: string | null, size: number, stacked?: true}
export interface Column {groups: Group[], size: number}
export interface SideLayout {columns: Column[], open: boolean, width: number}
export interface Layout {left: SideLayout, right: SideLayout, closed?: string[]}
/** Where a panel is: its side, column and group. */
export interface Place {side: Side, column: number, group: number}
/** Where movePanel puts a panel (see there). */
export interface Target {side?: unknown, column?: number, group?: number, index?: number, split?: 'before' | 'after' | 'left' | 'right'}
/** A layout as saved, of any earlier format: everything is checked. */
interface SavedSide {columns?: unknown, groups?: unknown, panels?: unknown, active?: unknown, open?: unknown, width?: unknown}

export const SIDES: readonly Side[] = ['left', 'right']
export const MIN_WIDTH = 160
export const MAX_WIDTH = 1280
export const MIN_SIZE = 10
export const MAX_SIZE = 1000
export const MAX_GROUPS = 8
export const MAX_COLUMNS = 4
/** Most panels kept closed. */
export const MAX_CLOSED = 64
const PANEL_ID = /^[a-z0-9-]{1,64}$/

const group = (panels: readonly string[], size = 100): Group => ({panels: [...panels], active: panels[0] ?? null, size})
const column = (groups: Group[], size = 100): Column => ({groups, size})

export function defaultLayout(): Layout {
  return {
    left: {columns: [column([group(['library'])])], open: true, width: 270},
    right: {columns: [column([group(['backlinks', 'outline'])])], open: true, width: 290},
  }
}

const clamp = (value: unknown, min: number, max: number): number => Math.min(max, Math.max(min, Math.round(Number(value) || 0)))

// Panels added after the first layouts were saved: their own group on a side.
const NEW_GROUPS: Readonly<Record<string, {side: Side, size: number}>> = {calendar: {side: 'left', size: 45}}
// Panels added later that first join the group of another panel, behind its tab.
const NEW_TABS: Readonly<Record<string, string>> = {'graph-global': 'graph', stats: 'graph'}

/** Index of the column next to the notes: the last one on the left, the first on the right. */
const inner = (side: Side, columns: readonly Column[]): number => side === 'left' ? columns.length - 1 : 0

function defaultPlace(id: string): {side: Side, index: number} {
  const fallback = defaultLayout()
  for (const side of SIDES) {
    const index = fallback[side].columns[0]!.groups.findIndex(item => item.panels.includes(id))
    if (index >= 0) return {side, index}
  }
  return {side: 'right', index: 0}
}

// The columns saved for a side, reading the earlier formats: stacked groups without
// columns, and the single list of panels of the first alpha.
function savedColumns(source: SavedSide): unknown[] {
  if (Array.isArray(source.columns)) return source.columns
  if (Array.isArray(source.groups)) return [{groups: source.groups, size: 100}]
  if (Array.isArray(source.panels)) return [{groups: [{panels: source.panels, active: source.active, size: 100}], size: 100}]
  return []
}

/** Gives panel `id`, placed nowhere, its default place in `layout`, changed in place. */
function placeMissing(layout: Layout, id: string): void {
  const tab = NEW_TABS[id]
  const partner = tab && locate(layout, tab)
  if (partner) {
    layout[partner.side].columns[partner.column]!.groups[partner.group]!.panels.push(id)
    return
  }
  const own = NEW_GROUPS[id]
  const {side, index} = own ? {side: own.side, index: Infinity} : defaultPlace(id)
  const columns = layout[side].columns
  if (!columns.length) columns.push(column([]))
  const groups = columns[inner(side, columns)]!.groups
  if (own && groups.length < MAX_GROUPS) groups.push(group([id], own.size))
  else if (groups.length) groups[Math.min(index, groups.length - 1)]!.panels.push(id)
  else groups.push(group([id]))
}

/**
 * Keep only the panels that exist, each once, drop empty groups and columns and give
 * missing panels their default place, except those closed by the user. A closed panel
 * stays closed while it does not exist, as the panel of an extension not started yet.
 */
export function normalizeLayout(saved: unknown, available: readonly string[]): Layout {
  const fallback = defaultLayout()
  const known = new Set(available)
  const seen = new Set<string>()
  const record = saved as {[key: string]: unknown} | null | undefined
  const layout = {} as Layout
  for (const side of SIDES) {
    const kept = record?.[side]
    const source: SavedSide = kept && typeof kept === 'object' ? kept : fallback[side]
    const sideLayout: SideLayout = {columns: [], open: source.open !== false, width: clamp(source.width ?? fallback[side].width, MIN_WIDTH, MAX_WIDTH)}
    layout[side] = sideLayout
    for (const item of savedColumns(source) as ({groups?: unknown, size?: unknown} | null)[]) {
      if (sideLayout.columns.length >= MAX_COLUMNS) break
      const groups: Group[] = []
      for (const entry of (Array.isArray(item?.groups) ? item.groups : []) as ({panels?: unknown, active?: unknown, size?: unknown, stacked?: unknown} | null)[]) {
        const panels: string[] = []
        for (const id of Array.isArray(entry?.panels) ? entry.panels : []) {
          if (known.has(id) && !seen.has(id)) { seen.add(id); panels.push(id) }
        }
        if (!panels.length || groups.length >= MAX_GROUPS) continue
        const active = entry?.active
        groups.push({panels, active: typeof active === 'string' && panels.includes(active) ? active : panels[0]!,
          size: clamp(entry?.size ?? 100, MIN_SIZE, MAX_SIZE), ...(entry?.stacked === true ? {stacked: true as const} : {})})
      }
      if (groups.length) sideLayout.columns.push(column(groups, clamp(item?.size ?? 100, MIN_SIZE, MAX_SIZE)))
    }
  }
  const closed: string[] = []
  const savedClosed = record?.['closed']
  for (const id of Array.isArray(savedClosed) ? savedClosed as unknown[] : []) {
    if (closed.length >= MAX_CLOSED) break
    if (typeof id === 'string' && PANEL_ID.test(id) && !seen.has(id)) { seen.add(id); closed.push(id) }
  }
  if (closed.length) layout.closed = closed
  const missing = available.filter(id => !seen.has(id))
  // Panels joining another one come last, once that one is placed.
  for (const id of [...missing.filter(id => !NEW_TABS[id]), ...missing.filter(id => NEW_TABS[id])]) placeMissing(layout, id)
  return layout
}

const copy = (layout: Layout): Layout => ({
  ...Object.fromEntries(SIDES.map(side => [side, {...layout[side],
    columns: layout[side].columns.map(item => ({...item, groups: item.groups.map(entry => ({...entry, panels: [...entry.panels]}))}))}])) as {left: SideLayout, right: SideLayout},
  ...(layout.closed?.length ? {closed: [...layout.closed]} : {}),
})

const sizes = (columns: readonly {size: number}[]): number => columns.reduce((total, item) => total + item.size, 0)

/** Side, column and group index of a panel, or null. */
export function locate(layout: Layout, id: string): Place | null {
  for (const side of SIDES) {
    for (const [index, item] of layout[side].columns.entries()) {
      const at = item.groups.findIndex(entry => entry.panels.includes(id))
      if (at >= 0) return {side, column: index, group: at}
    }
  }
  return null
}

export function sideOf(layout: Layout, id: string): Side | null {
  return locate(layout, id)?.side ?? null
}

/**
 * Move a panel and show it. `target.side` is required. Without `target.column` the panel
 * opens a new group at the bottom of the column next to the notes; with `target.column`
 * alone, at the bottom of that column. With `target.group` and `target.split` 'before' or
 * 'after' it opens a new group above or below that group; with 'left' or 'right', a new
 * column beside that group's column, the side widening by that column's width. Otherwise
 * it joins that group, before the panel at `target.index` (at the end by default). Empty
 * groups and columns are removed, the side narrowing by the width of a removed column.
 * A move breaking a limit (columns per side, groups per column) leaves the layout as is.
 */
export function movePanel(layout: Layout, id: string, target: Target | null | undefined): Layout {
  const from = locate(layout, id)
  const targetSide = SIDES.find(side => side === target?.side)
  if (!from || !target || !targetSide) return layout
  const next = copy(layout)
  const columns = next[targetSide].columns
  const place = Number.isInteger(target.column) ? columns[target.column!] : undefined
  if (Number.isInteger(target.column) && !place) return layout
  const anchor = place && Number.isInteger(target.group) ? place.groups[target.group!] : undefined
  if (Number.isInteger(target.group) && !anchor) return layout
  const sideways = target.split === 'left' || target.split === 'right'
  if (sideways && !anchor) return layout
  const sourceColumn = next[from.side].columns[from.column]!
  const source = sourceColumn.groups[from.group]!
  // Splitting the only panel of a group next to itself (or of the only group of a column
  // beside its column) changes nothing.
  if (anchor === source && source.panels.length === 1 && (!sideways || sourceColumn.groups.length === 1)) return layout
  // Width of a unit of column size on each side, kept while columns come and go.
  const unit = Object.fromEntries(SIDES.map(side => [side, layout[side].width / (sizes(layout[side].columns) || 1)])) as Record<Side, number>
  const before = Object.fromEntries(SIDES.map(side => [side, layout[side].columns.length])) as Record<Side, number>

  const position = source.panels.indexOf(id)
  source.panels.splice(position, 1)
  if (source.active === id) source.active = source.panels[Math.min(position, source.panels.length - 1)] ?? null
  if (sideways) {
    columns.splice(columns.indexOf(place!) + (target.split === 'right' ? 1 : 0), 0, column([group([id])], place!.size))
  } else if (!anchor || target.split) {
    const into = place ?? columns[inner(targetSide, columns)]
    if (!into) {
      columns.push(column([group([id])]))
    } else {
      const at = anchor ? into.groups.indexOf(anchor) + (target.split === 'after' ? 1 : 0) : into.groups.length
      into.groups.splice(at, 0, group([id], anchor?.size ?? 100))
    }
  } else {
    // The index counts the panels before this one left its place in the same group.
    const index = Number.isInteger(target.index) && anchor === source && position < target.index! ? target.index! - 1 : target.index
    const at = Number.isInteger(index) ? clamp(index, 0, anchor.panels.length) : anchor.panels.length
    anchor.panels.splice(at, 0, id)
    anchor.active = id
  }
  for (const side of SIDES) {
    for (const item of next[side].columns) item.groups = item.groups.filter(entry => entry.panels.length)
    next[side].columns = next[side].columns.filter(item => item.groups.length)
    if (next[side].columns.length > MAX_COLUMNS || next[side].columns.some(item => item.groups.length > MAX_GROUPS)) return layout
    // A side that had columns keeps the width of each; a new side keeps its width.
    if (before[side] && next[side].columns.length && next[side].columns.length !== before[side])
      next[side].width = clamp(unit[side] * sizes(next[side].columns), MIN_WIDTH, MAX_WIDTH)
  }
  next[targetSide].open = true
  return next
}

export function activatePanel(layout: Layout, id: string): Layout {
  if (layout.closed?.includes(id)) {
    // A closed panel shown again comes back at its default place.
    const reopened = copy(layout)
    const closed = (reopened.closed ?? []).filter(item => item !== id)
    if (closed.length) reopened.closed = closed
    else delete reopened.closed
    placeMissing(reopened, id)
    layout = reopened
  }
  const place = locate(layout, id)
  if (!place) return layout
  const next = copy(layout)
  next[place.side].columns[place.column]!.groups[place.group]!.active = id
  next[place.side].open = true
  return next
}

/**
 * Closes panel `id`: it leaves its group, an emptied group and column going with it, until
 * it is shown again with `activatePanel`.
 */
export function closePanel(layout: Layout, id: string): Layout {
  const from = locate(layout, id)
  if (!from || (layout.closed?.length ?? 0) >= MAX_CLOSED) return layout
  const next = copy(layout)
  const side = next[from.side]
  const unit = layout[from.side].width / (sizes(layout[from.side].columns) || 1)
  const before = side.columns.length
  const source = side.columns[from.column]!.groups[from.group]!
  const position = source.panels.indexOf(id)
  source.panels.splice(position, 1)
  if (source.active === id) source.active = source.panels[Math.min(position, source.panels.length - 1)] ?? null
  for (const item of side.columns) item.groups = item.groups.filter(entry => entry.panels.length)
  side.columns = side.columns.filter(item => item.groups.length)
  if (side.columns.length && side.columns.length !== before) side.width = clamp(unit * sizes(side.columns), MIN_WIDTH, MAX_WIDTH)
  next.closed = [...(next.closed ?? []), id]
  return next
}

/**
 * Stacks the tabs of the group of panel `id` side by side, each folded to a vertical
 * strip but the open one, or shows them as tabs again.
 */
export function setStacked(layout: Layout, id: string, on: unknown): Layout {
  const place = locate(layout, id)
  if (!place) return layout
  const entry = layout[place.side].columns[place.column]!.groups[place.group]!
  if (Boolean(entry.stacked) === Boolean(on)) return layout
  const next = copy(layout)
  const target = next[place.side].columns[place.column]!.groups[place.group]!
  if (on) target.stacked = true
  else delete target.stacked
  return next
}

export function setOpen(layout: Layout, side: Side, open: unknown): Layout {
  const next = copy(layout)
  next[side].open = Boolean(open)
  return next
}

export function setWidth(layout: Layout, side: Side, width: unknown): Layout {
  const next = copy(layout)
  next[side].width = clamp(width, MIN_WIDTH, MAX_WIDTH)
  return next
}

// Move `amount` of relative size from the item after `index` to the item at `index`.
function share(items: {size: number}[], index: number, amount: number): void {
  const here = items[index]!, after = items[index + 1]!
  const total = here.size + after.size
  const first = clamp(here.size + amount, MIN_SIZE, Math.min(MAX_SIZE, total - MIN_SIZE))
  here.size = first
  after.size = clamp(total - first, MIN_SIZE, MAX_SIZE)
}

/** Move `amount` of relative height from the group below `index` to the group at `index`. */
export function resizeGroups(layout: Layout, side: Side, columnIndex: number, index: number, amount: number): Layout {
  const groups = layout[side].columns[columnIndex]?.groups
  if (!groups?.[index] || !groups[index + 1]) return layout
  const next = copy(layout)
  share(next[side].columns[columnIndex]!.groups, index, amount)
  return next
}

/** Move `amount` of relative width from the column after `index` to the column at `index`. */
export function resizeColumns(layout: Layout, side: Side, index: number, amount: number): Layout {
  const columns = layout[side].columns
  if (!columns[index] || !columns[index + 1]) return layout
  const next = copy(layout)
  share(next[side].columns, index, amount)
  return next
}

/** Every panel of a side, in display order. */
export function panelsOf(layout: Layout, side: Side): string[] {
  return layout[side].columns.flatMap(item => item.groups.flatMap(entry => entry.panels))
}

/** Whether a side holds any panel. */
export const hasPanels = (layout: Layout, side: Side): boolean => layout[side].columns.length > 0
