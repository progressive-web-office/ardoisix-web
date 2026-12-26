// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// Placement of the side panels: columns of groups of tabs, saved layouts, moves and sizes.
import {expect, test} from 'bun:test'
import {activatePanel, closePanel, defaultLayout, hasPanels, locate, MAX_CLOSED, MAX_COLUMNS, MAX_GROUPS, MAX_WIDTH, MIN_SIZE, MIN_WIDTH, movePanel, normalizeLayout, panelsOf, resizeColumns, resizeGroups, setOpen, setStacked, setWidth, sideOf, SIDES} from '../../ardoisix-shell/ardoisix-dock-model.mts'

const ALL = ['library', 'backlinks', 'outline', 'tags']
const base = () => normalizeLayout(null, ALL)

test('the default layout: the library on the left, incoming links and outline on the right', () => {
  expect(SIDES).toEqual(['left', 'right'])
  expect(defaultLayout()).toEqual({
    left: {columns: [{groups: [{panels: ['library'], active: 'library', size: 100}], size: 100}], open: true, width: 270},
    right: {columns: [{groups: [{panels: ['backlinks', 'outline'], active: 'backlinks', size: 100}], size: 100}], open: true, width: 290},
  })
  // A panel without a default place joins the first group on the right.
  expect(panelsOf(base(), 'right')).toEqual(['backlinks', 'outline', 'tags'])
})

test('saved layouts of earlier formats are read, unknown and repeated panels dropped', () => {
  const panels = normalizeLayout({left: {panels: ['library', 'gone', 'library'], active: 'gone', width: 5}, right: {groups: [{panels: ['outline'], size: 5000, stacked: true}], open: false}}, ALL)
  expect(panels.left).toEqual({columns: [{groups: [{panels: ['library'], active: 'library', size: 100}], size: 100}], open: true, width: MIN_WIDTH})
  expect(panels.right.open).toBe(false)
  expect(panels.right.columns[0]!.groups[0]).toEqual({panels: ['outline', 'backlinks', 'tags'], active: 'outline', size: 1000, stacked: true})
  const many = normalizeLayout({left: {columns: Array.from({length: 6}, (_, i) => ({groups: [{panels: [`p${i}`]}]}))}}, Array.from({length: 6}, (_, i) => `p${i}`))
  expect(many.left.columns.length).toBe(MAX_COLUMNS)
})

test('closed panels stay closed, even before they exist; new panels get their own place', () => {
  const layout = normalizeLayout({left: {columns: [{groups: [{panels: ['library']}]}]}, right: {columns: [{groups: [{panels: ['graph']}]}]}, closed: ['tags', 'extension-x', 'BAD ID', 'tags']},
    [...ALL, 'graph', 'graph-global', 'calendar'])
  expect(layout.closed).toEqual(['tags', 'extension-x'])
  expect(locate(layout, 'tags')).toBeNull()
  // The calendar gets a group of its own on the left; the global graph a tab beside the graph.
  expect(layout.left.columns[0]!.groups.map(group => group.panels)).toEqual([['library'], ['calendar']])
  expect(layout.left.columns[0]!.groups[1]!.size).toBe(45)
  expect(layout.right.columns[0]!.groups[0]!.panels).toEqual(['graph', 'backlinks', 'outline', 'graph-global'])
  const capped = normalizeLayout({closed: Array.from({length: MAX_CLOSED + 5}, (_, i) => `c${i}`)}, ALL)
  expect(capped.closed?.length).toBe(MAX_CLOSED)
})

test('a panel is found by its side, column and group', () => {
  expect(locate(base(), 'outline')).toEqual({side: 'right', column: 0, group: 0})
  expect(sideOf(base(), 'library')).toBe('left')
  expect(sideOf(base(), 'nowhere')).toBeNull()
  expect(hasPanels(base(), 'left')).toBe(true)
})

test('a panel joins a group, or opens a new group above or below one', () => {
  const layout = base()
  const joined = movePanel(layout, 'library', {side: 'right', column: 0, group: 0, index: 1})
  expect(joined.right.columns[0]!.groups[0]).toMatchObject({panels: ['backlinks', 'library', 'outline', 'tags'], active: 'library'})
  expect(joined.left.columns).toEqual([])
  // Within its own group, the index counts the panels before it left.
  expect(movePanel(layout, 'backlinks', {side: 'right', column: 0, group: 0, index: 2}).right.columns[0]!.groups[0]!.panels).toEqual(['outline', 'backlinks', 'tags'])
  const below = movePanel(layout, 'tags', {side: 'right', column: 0, group: 0, split: 'after'})
  expect(below.right.columns[0]!.groups.map(group => group.panels)).toEqual([['backlinks', 'outline'], ['tags']])
  const above = movePanel(layout, 'tags', {side: 'right', column: 0, group: 0, split: 'before'})
  expect(above.right.columns[0]!.groups.map(group => group.panels)).toEqual([['tags'], ['backlinks', 'outline']])
  const bottom = movePanel({...layout, left: {...layout.left, open: false}}, 'tags', {side: 'left'})
  expect(bottom.left.columns[0]!.groups.map(group => group.panels)).toEqual([['library'], ['tags']])
  expect(bottom.left.open).toBe(true)
  expect(layout.right.columns[0]!.groups[0]!.panels).toEqual(['backlinks', 'outline', 'tags'])
})

test('a panel opens a column beside a group, the side widening by that column', () => {
  const layout = base()
  const right = movePanel(layout, 'tags', {side: 'right', column: 0, group: 0, split: 'right'})
  expect(right.right.columns.map(item => item.groups.map(group => group.panels))).toEqual([[['backlinks', 'outline']], [['tags']]])
  expect(right.right.width).toBe(580)
  const back = movePanel(right, 'tags', {side: 'right', column: 0, group: 0})
  expect(back.right.columns.length).toBe(1)
  expect(back.right.width).toBe(290)
  expect(movePanel(layout, 'tags', {side: 'right', split: 'left'})).toBe(layout)
})

test('moves that change nothing or break a limit leave the layout as it is', () => {
  const layout = base()
  expect(movePanel(layout, 'nowhere', {side: 'left'})).toBe(layout)
  expect(movePanel(layout, 'tags', {side: 'up'})).toBe(layout)
  expect(movePanel(layout, 'tags', {side: 'left', column: 3})).toBe(layout)
  expect(movePanel(layout, 'tags', {side: 'left', column: 0, group: 4})).toBe(layout)
  expect(movePanel(layout, 'library', {side: 'left', column: 0, group: 0, split: 'after'})).toBe(layout)
  const ids = Array.from({length: MAX_GROUPS + 1}, (_, i) => `g${i}`)
  let full = normalizeLayout({left: {columns: [{groups: ids.slice(0, MAX_GROUPS).map(id => ({panels: [id]}))}]}, right: {columns: [{groups: [{panels: [ids[MAX_GROUPS]!]}]}]}}, ids)
  expect(movePanel(full, ids[MAX_GROUPS]!, {side: 'left', column: 0})).toBe(full)
})

test('a closed panel leaves its group and comes back at its default place', () => {
  const layout = base()
  const closed = closePanel(layout, 'backlinks')
  expect(closed.closed).toEqual(['backlinks'])
  expect(closed.right.columns[0]!.groups[0]).toMatchObject({panels: ['outline', 'tags'], active: 'outline'})
  expect(closePanel(layout, 'nowhere')).toBe(layout)
  const reopened = activatePanel(closed, 'backlinks')
  expect(reopened.closed).toBeUndefined()
  expect(reopened.right.columns[0]!.groups[0]).toMatchObject({panels: ['outline', 'tags', 'backlinks'], active: 'backlinks'})
  expect(activatePanel(layout, 'nowhere')).toBe(layout)
  expect(activatePanel({...layout, right: {...layout.right, open: false}}, 'outline').right).toMatchObject({open: true})
})

test('tabs are stacked or shown again; sides open, close and get their width', () => {
  const layout = base()
  const stacked = setStacked(layout, 'outline', true)
  expect(stacked.right.columns[0]!.groups[0]!.stacked).toBe(true)
  expect(setStacked(stacked, 'outline', true)).toBe(stacked)
  expect(setStacked(stacked, 'outline', false).right.columns[0]!.groups[0]!.stacked).toBeUndefined()
  expect(setStacked(layout, 'nowhere', true)).toBe(layout)
  expect(setOpen(layout, 'left', 0).left.open).toBe(false)
  expect(setWidth(layout, 'left', 99999).left.width).toBe(MAX_WIDTH)
  expect(setWidth(layout, 'left', 'x').left.width).toBe(MIN_WIDTH)
})

test('groups and columns share their size within their limits', () => {
  const layout = movePanel(base(), 'tags', {side: 'right', column: 0, group: 0, split: 'after'})
  const resized = resizeGroups(layout, 'right', 0, 0, 500)
  expect(resized.right.columns[0]!.groups.map(group => group.size)).toEqual([200 - MIN_SIZE, MIN_SIZE])
  expect(resizeGroups(layout, 'right', 0, 1, 10)).toBe(layout)
  expect(resizeGroups(layout, 'right', 5, 0, 10)).toBe(layout)
  const wide = movePanel(base(), 'tags', {side: 'right', column: 0, group: 0, split: 'left'})
  expect(resizeColumns(wide, 'right', 0, -30).right.columns.map(item => item.size)).toEqual([70, 130])
  expect(resizeColumns(wide, 'right', 1, 10)).toBe(wide)
})
