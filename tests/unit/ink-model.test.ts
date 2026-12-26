// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// Sketches kept in a note as InkML code blocks.
import {expect, test} from 'bun:test'
import {EMPTY_INK, INK_BLOCK_LIMIT, INK_LANGUAGE, inkFence, inkFileTarget, inkPlace, inkText, isInkInfo} from '../../ardoisix-shell/ardoisix-ink-model.mts'

test('a sketch is a code block of the inkml language', () => {
  expect(INK_LANGUAGE).toBe('inkml')
  expect(EMPTY_INK).toContain('http://www.w3.org/2003/InkML')
  expect(isInkInfo(' InkML title=x')).toBe(true)
  expect(isInkInfo('xml')).toBe(false)
  expect(isInkInfo(undefined)).toBe(false)
})

test('links to local InkML files are kept without fragment or query', () => {
  expect(inkFileTarget('<Dessins/plan.inkml#v2>')).toBe('Dessins/plan.inkml')
  expect(inkFileTarget('Dessins/Pl%C3%A0n.InkML?x=1')).toBe('Dessins/Pl%C3%A0n.InkML')
  for (const href of ['https://exemple.org/a.inkml', '//h/a.inkml', '#a.inkml', 'a.svg', '', '%E0%A4%A.inkml', null]) expect(inkFileTarget(href)).toBeNull()
})

test('the text of a sketch loses its XML declaration, and its fence cannot be closed by it', () => {
  expect(inkText('<?xml version="1.0"?>\n\n<ink/>\n')).toBe('<ink/>')
  expect(inkFence('<ink/>')).toBe('```inkml\n<ink/>\n```')
  expect(inkFence('a ```` b')).toBe('`````inkml\na ```` b\n`````')
})

test('a sketch stays in the note while small and made of strokes', () => {
  expect(inkPlace('inkml', '<ink/>')).toBe('note')
  expect(inkPlace('inkml', 'é'.repeat(INK_BLOCK_LIMIT / 2 + 1))).toBe('large')
  expect(inkPlace('svg', '<svg/>')).toBe('shapes')
  expect(inkPlace('png', '')).toBeNull()
})
