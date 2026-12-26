// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// The phone layout: bars that hide, the on-screen keyboard, notices and swipes.
import {expect, test} from 'bun:test'
import {barsAfterScroll, EDGE, keyboardHeight, keyboardOf, noticeOf, panelHeight, PHONE_QUERY, shortLabel, sideSwipe, tabsLabel} from '../../ardoisix-shell/ardoisix-phone-model.mts'

const t = (text: string, values: unknown[] = []) => text.replace(/\{(\d+)\}/g, (_, i: string) => String(values[Number(i)]))

test('the bars hide when the note scrolls down and show when it scrolls up or reaches its top', () => {
  expect(PHONE_QUERY).toBe('(max-width: 700px)')
  expect(barsAfterScroll(true, {top: 10, delta: 40})).toBe(false)
  expect(barsAfterScroll(false, {top: 300, delta: 20})).toBe(true)
  expect(barsAfterScroll(true, {top: 300, delta: -20})).toBe(false)
  expect(barsAfterScroll(true, {top: 300, delta: 5})).toBe(true)
})

test('the keyboard is found whether the system pans the page or resizes the window', () => {
  expect(keyboardOf({tallest: 800, inner: 800, height: 500, top: 0})).toEqual({top: 0, covered: 300, shown: true})
  expect(keyboardOf({tallest: 800, inner: 500, height: 500, top: 0})).toEqual({top: 0, covered: 0, shown: true})
  expect(keyboardOf({tallest: 800, inner: 760, height: 760, top: -2})).toEqual({top: 0, covered: 0, shown: false})
  expect(keyboardHeight({tallest: 800, height: 500})).toBe(300)
  expect(keyboardHeight({tallest: 800, height: 740})).toBe(0)
  expect(panelHeight(280, 600)).toBe(280)
  expect(panelHeight(0, 601)).toBe(240)
})

test('the phone announces what is not a routine saving state, and names its menu shortly', () => {
  expect(tabsLabel(1, t)).toBe('1 onglet ouvert')
  expect(tabsLabel(3, t)).toBe('3 onglets ouverts')
  expect(noticeOf(' Enregistré dans le coffre ', t)).toBeNull()
  expect(noticeOf('Saved in the vault', text => text === 'Enregistré dans le coffre' ? 'Saved in the vault' : text)).toBeNull()
  expect(noticeOf('Conflit de modification', t)).toBe('Conflit de modification')
  expect(noticeOf(undefined, t)).toBeNull()
  expect(shortLabel('palette', 'Palette de commandes')).toBe('Commandes')
  expect(shortLabel('toString', 'Autre')).toBe('Autre')
})

test('a swipe from an edge opens its side, and one across an open side closes it', () => {
  const width = 400
  expect(sideSwipe({x: 10, y: 100}, {x: 120, y: 110}, width)).toEqual({side: 'left', open: true})
  expect(sideSwipe({x: 390, y: 100}, {x: 280, y: 100}, width)).toEqual({side: 'right', open: true})
  expect(sideSwipe({x: EDGE + 1, y: 100}, {x: 200, y: 100}, width)).toBeNull()
  expect(sideSwipe({x: 10, y: 100}, {x: 120, y: 200}, width)).toBeNull()
  expect(sideSwipe({x: 10, y: 100}, {x: 40, y: 100}, width)).toBeNull()
  expect(sideSwipe({x: 200, y: 0, inside: 'left'}, {x: 100, y: 0}, width, {left: true})).toEqual({side: 'left', open: false})
  expect(sideSwipe({x: 200, y: 0, inside: 'right'}, {x: 300, y: 0}, width, {right: true})).toEqual({side: 'right', open: false})
  expect(sideSwipe({x: 10, y: 0}, {x: 200, y: 0}, width, {right: true})).toBeNull()
})
