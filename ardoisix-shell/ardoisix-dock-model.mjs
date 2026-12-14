// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later

// Placement of the side panels. Each side holds columns side by side; a column stacks
// groups of panels; a group shows its panels as tabs. Columns share the width of their
// side and groups the height of their column. Pure functions so that the rules can be
// tested without a browser; the same limits are checked in Rust.

export const SIDES = ['left', 'right']
export const MIN_WIDTH = 160
export const MAX_WIDTH = 1280
export const MIN_SIZE = 10
export const MAX_SIZE = 1000
export const MAX_GROUPS = 8
export const MAX_COLUMNS = 4
/** Most panels kept closed. */
export const MAX_CLOSED = 64
const PANEL_ID = /^[a-z0-9-]{1,64}$/

const group = (panels, size = 100) => ({panels: [...panels], active: panels[0] ?? null, size})
const column = (groups, size = 100) => ({groups, size})

export function defaultLayout() {
  return {
    left: {columns: [column([group(['library'])])], open: true, width: 270},
    right: {columns: [column([group(['backlinks', 'outline'])])], open: true, width: 290},
  }
}

const clamp = (value, min, max) => Math.min(max, Math.max(min, Math.round(Number(value) || 0)))

// Panels added after the first layouts were saved: their own group on a side.
const NEW_GROUPS = {calendar: {side: 'left', size: 45}}
// Panels added later that first join the group of another panel, behind its tab.
const NEW_TABS = {'graph-global': 'graph', stats: 'graph'}

/** Index of the column next to the notes: the last one on the left, the first on the right. */
const inner = (side, columns) => side === 'left' ? columns.length - 1 : 0

function defaultPlace(id) {
  const fallback = defaultLayout()
  for (const side of SIDES) {
    const index = fallback[side].columns[0].groups.findIndex(item => item.panels.includes(id))
    if (index >= 0) return {side, index}
  }
  return {side: 'right', index: 0}
}

// The columns saved for a side, reading the earlier formats: stacked groups without
// columns, and the single list of panels of the first alpha.
function savedColumns(source) {
  if (Array.isArray(source.columns)) return source.columns
  if (Array.isArray(source.groups)) return [{groups: source.groups, size: 100}]
  if (Array.isArray(source.panels)) return [{groups: [{panels: source.panels, active: source.active, size: 100}], size: 100}]
  return []
}

/** Gives panel `id`, placed nowhere, its default place in `layout`, changed in place. */
function placeMissing(layout, id) {
  const partner = NEW_TABS[id] && locate(layout, NEW_TABS[id])
  if (partner) {
    layout[partner.side].columns[partner.column].groups[partner.group].panels.push(id)
    return
  }
  const own = NEW_GROUPS[id]
  const {side, index} = own ? {side: own.side, index: Infinity} : defaultPlace(id)
  const columns = layout[side].columns
  if (!columns.length) columns.push(column([]))
  const groups = columns[inner(side, columns)].groups
  if (own && groups.length < MAX_GROUPS) groups.push(group([id], own.size))
  else if (groups.length) groups[Math.min(index, groups.length - 1)].panels.push(id)
  else groups.push(group([id]))
}

/**
 * Keep only the panels that exist, each once, drop empty groups and columns and give
 * missing panels their default place, except those closed by the user. A closed panel
 * stays closed while it does not exist, as the panel of an extension not started yet.
 */
export function normalizeLayout(saved, available) {
  const fallback = defaultLayout()
  const known = new Set(available)
  const seen = new Set()
  const layout = {}
  for (const side of SIDES) {
    const source = saved?.[side] && typeof saved[side] === 'object' ? saved[side] : fallback[side]
    layout[side] = {columns: [], open: source.open !== false, width: clamp(source.width ?? fallback[side].width, MIN_WIDTH, MAX_WIDTH)}
    for (const item of savedColumns(source)) {
      if (layout[side].columns.length >= MAX_COLUMNS) break
      const groups = []
      for (const entry of Array.isArray(item?.groups) ? item.groups : []) {
        const panels = []
        for (const id of Array.isArray(entry?.panels) ? entry.panels : []) {
          if (known.has(id) && !seen.has(id)) { seen.add(id); panels.push(id) }
        }
        if (!panels.length || groups.length >= MAX_GROUPS) continue
        groups.push({panels, active: panels.includes(entry.active) ? entry.active : panels[0],
          size: clamp(entry.size ?? 100, MIN_SIZE, MAX_SIZE), ...(entry.stacked === true ? {stacked: true} : {})})
      }
      if (groups.length) layout[side].columns.push(column(groups, clamp(item.size ?? 100, MIN_SIZE, MAX_SIZE)))
    }
  }
  const closed = []
  for (const id of Array.isArray(saved?.closed) ? saved.closed : []) {
    if (closed.length >= MAX_CLOSED) break
    if (typeof id === 'string' && PANEL_ID.test(id) && !seen.has(id)) { seen.add(id); closed.push(id) }
  }
  if (closed.length) layout.closed = closed
  const missing = available.filter(id => !seen.has(id))
  // Panels joining another one come last, once that one is placed.
  for (const id of [...missing.filter(id => !NEW_TABS[id]), ...missing.filter(id => NEW_TABS[id])]) placeMissing(layout, id)
  return layout
}

const copy = layout => ({
  ...Object.fromEntries(SIDES.map(side => [side, {...layout[side],
    columns: layout[side].columns.map(item => ({...item, groups: item.groups.map(entry => ({...entry, panels: [...entry.panels]}))}))}])),
  ...(layout.closed?.length ? {closed: [...layout.closed]} : {}),
})

const sizes = columns => columns.reduce((total, item) => total + item.size, 0)

/** Side, column and group index of a panel, or null. */
export function locate(layout, id) {
  for (const side of SIDES) {
    for (const [index, item] of layout[side].columns.entries()) {
      const at = item.groups.findIndex(entry => entry.panels.includes(id))
      if (at >= 0) return {side, column: index, group: at}
    }
  }
  return null
}

export function sideOf(layout, id) {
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
export function movePanel(layout, id, target) {
  const from = locate(layout, id)
  if (!from || !SIDES.includes(target?.side)) return layout
  const next = copy(layout)
  const columns = next[target.side].columns
  const place = Number.isInteger(target.column) ? columns[target.column] : undefined
  if (Number.isInteger(target.column) && !place) return layout
  const anchor = place && Number.isInteger(target.group) ? place.groups[target.group] : undefined
  if (Number.isInteger(target.group) && !anchor) return layout
  const sideways = target.split === 'left' || target.split === 'right'
  if (sideways && !anchor) return layout
  const sourceColumn = next[from.side].columns[from.column]
  const source = sourceColumn.groups[from.group]
  // Splitting the only panel of a group next to itself (or of the only group of a column
  // beside its column) changes nothing.
  if (anchor === source && source.panels.length === 1 && (!sideways || sourceColumn.groups.length === 1)) return layout
  // Width of a unit of column size on each side, kept while columns come and go.
  const unit = Object.fromEntries(SIDES.map(side => [side, layout[side].width / (sizes(layout[side].columns) || 1)]))
  const before = Object.fromEntries(SIDES.map(side => [side, layout[side].columns.length]))

  const position = source.panels.indexOf(id)
  source.panels.splice(position, 1)
  if (source.active === id) source.active = source.panels[Math.min(position, source.panels.length - 1)] ?? null
  if (sideways) {
    columns.splice(columns.indexOf(place) + (target.split === 'right' ? 1 : 0), 0, column([group([id])], place.size))
  } else if (!anchor || target.split) {
    const into = place ?? columns[inner(target.side, columns)]
    if (!into) {
      columns.push(column([group([id])]))
    } else {
      const at = anchor ? into.groups.indexOf(anchor) + (target.split === 'after' ? 1 : 0) : into.groups.length
      into.groups.splice(at, 0, group([id], anchor?.size ?? 100))
    }
  } else {
    // The index counts the panels before this one left its place in the same group.
    const index = Number.isInteger(target.index) && anchor === source && position < target.index ? target.index - 1 : target.index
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
  next[target.side].open = true
  return next
}

export function activatePanel(layout, id) {
  if (layout.closed?.includes(id)) {
    // A closed panel shown again comes back at its default place.
    const reopened = copy(layout)
    reopened.closed = reopened.closed.filter(item => item !== id)
    if (!reopened.closed.length) delete reopened.closed
    placeMissing(reopened, id)
    layout = reopened
  }
  const place = locate(layout, id)
  if (!place) return layout
  const next = copy(layout)
  next[place.side].columns[place.column].groups[place.group].active = id
  next[place.side].open = true
  return next
}

/**
 * Closes panel `id`: it leaves its group, an emptied group and column going with it, until
 * it is shown again with `activatePanel`.
 */
export function closePanel(layout, id) {
  const from = locate(layout, id)
  if (!from || (layout.closed?.length ?? 0) >= MAX_CLOSED) return layout
  const next = copy(layout)
  const side = next[from.side]
  const unit = layout[from.side].width / (sizes(layout[from.side].columns) || 1)
  const before = side.columns.length
  const source = side.columns[from.column].groups[from.group]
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
export function setStacked(layout, id, on) {
  const place = locate(layout, id)
  if (!place) return layout
  const entry = layout[place.side].columns[place.column].groups[place.group]
  if (Boolean(entry.stacked) === Boolean(on)) return layout
  const next = copy(layout)
  const target = next[place.side].columns[place.column].groups[place.group]
  if (on) target.stacked = true
  else delete target.stacked
  return next
}

export function setOpen(layout, side, open) {
  const next = copy(layout)
  next[side].open = Boolean(open)
  return next
}

export function setWidth(layout, side, width) {
  const next = copy(layout)
  next[side].width = clamp(width, MIN_WIDTH, MAX_WIDTH)
  return next
}

// Move `amount` of relative size from the item after `index` to the item at `index`.
function share(items, index, amount) {
  const total = items[index].size + items[index + 1].size
  const first = clamp(items[index].size + amount, MIN_SIZE, Math.min(MAX_SIZE, total - MIN_SIZE))
  items[index].size = first
  items[index + 1].size = clamp(total - first, MIN_SIZE, MAX_SIZE)
}

/** Move `amount` of relative height from the group below `index` to the group at `index`. */
export function resizeGroups(layout, side, columnIndex, index, amount) {
  const groups = layout[side].columns[columnIndex]?.groups
  if (!groups?.[index] || !groups[index + 1]) return layout
  const next = copy(layout)
  share(next[side].columns[columnIndex].groups, index, amount)
  return next
}

/** Move `amount` of relative width from the column after `index` to the column at `index`. */
export function resizeColumns(layout, side, index, amount) {
  const columns = layout[side].columns
  if (!columns[index] || !columns[index + 1]) return layout
  const next = copy(layout)
  share(next[side].columns, index, amount)
  return next
}

/** Every panel of a side, in display order. */
export function panelsOf(layout, side) {
  return layout[side].columns.flatMap(item => item.groups.flatMap(entry => entry.panels))
}

/** Whether a side holds any panel. */
export const hasPanels = (layout, side) => layout[side].columns.length > 0
