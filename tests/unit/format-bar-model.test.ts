// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// The format bar of the visual editor: its tools, the list kept in the settings, the phone bars.
import {expect, test} from 'bun:test'
import {DEFAULT_FORMAT_BAR, FORMAT_BAR_MODES, FORMAT_TOOLS, formatBarItems, formatBarMode, INSERT_TOOLS, KEYBOARD_BAR, moveTool, PANEL_TOOLS, panelStyles, toggleTool, wikiName, withNewTools} from '../../ardoisix-shell/ardoisix-format-bar-model.mts'

test('every default, insert and phone panel tool is in the catalogue, but the indent keys', () => {
  const ids = new Set(FORMAT_TOOLS.map(tool => tool.id))
  for (const id of [...DEFAULT_FORMAT_BAR, ...INSERT_TOOLS]) expect(ids.has(id)).toBe(true)
  expect(PANEL_TOOLS.filter(id => !ids.has(id))).toEqual(['outdent', 'indent'])
  expect(FORMAT_TOOLS.find(tool => tool.id === 'clear')?.glyph).toBe('T\u0338')
  expect(KEYBOARD_BAR.map(entry => entry.id)).toEqual(['insert', 'commands', 'wikilink', 'undo', 'redo', 'format', 'close'])
  expect(Object.isFrozen(FORMAT_TOOLS) && Object.isFrozen(DEFAULT_FORMAT_BAR)).toBe(true)
})

test('the mode and the tools come from the settings, the former yes and no carried over', () => {
  expect(FORMAT_BAR_MODES).toEqual(['always', 'typing', 'hidden'])
  expect(formatBarMode(false)).toBe('hidden')
  expect(formatBarMode(true)).toBe('always')
  expect(formatBarMode('typing')).toBe('typing')
  expect(formatBarMode('other')).toBe('always')
  expect(formatBarItems(null)).toEqual([...DEFAULT_FORMAT_BAR])
  expect(formatBarItems(['bold', 'gone', 'bold', 'italic'])).toEqual(['bold', 'italic'])
})

test('tools a device never offered join the saved list beside their neighbour', () => {
  expect(withNewTools(null, null)).toEqual({items: null, seen: FORMAT_TOOLS.map(tool => tool.id)})
  // A device that kept no list knew every tool but the late ones: the sketch joins after the equation.
  expect(withNewTools(['bold', 'equation', 'link'], null).items).toEqual(['bold', 'equation', 'drawing', 'link'])
  const all = FORMAT_TOOLS.map(tool => tool.id)
  expect(withNewTools(['bold'], all).items).toEqual(['bold'])
  expect(withNewTools(['bold'], all.filter(id => id !== 'wikilink')).items).toEqual(['bold', 'wikilink'])
})

test('a tool is shown, hidden or moved within the ends of the list', () => {
  expect(toggleTool(['bold'], 'italic', true)).toEqual(['bold', 'italic'])
  expect(toggleTool(['bold', 'italic'], 'bold', false)).toEqual(['italic'])
  expect(toggleTool(['bold'], 'gone', true)).toEqual(['bold'])
  expect(moveTool(['a', 'b', 'c'], 'c', -5)).toEqual(['c', 'a', 'b'])
  expect(moveTool(['a', 'b', 'c'], 'a', 1)).toEqual(['b', 'a', 'c'])
  expect(moveTool(['a'], 'x', 1)).toEqual(['a'])
})

test('a wikilink names a note by its name unless another note has it', () => {
  expect(wikiName('Projets/Idées.md', ['Projets/Idées.md', 'Lire.md'])).toBe('Idées')
  expect(wikiName('Projets/Idées.md', new Set(['Projets/Idées.md', 'Archives/idées.MD']))).toBe('Projets/Idées')
  expect(panelStyles(['h2', 'normal', 'code', 'h6'])).toEqual(['normal', 'h2'])
})
