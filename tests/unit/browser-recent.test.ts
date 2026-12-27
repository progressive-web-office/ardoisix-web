// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// WEB-020: the recent notes of the vault given to the start page, the tab chooser and the settings.
import {expect, test} from 'bun:test'
import {browserRecent} from '../../ardoisix-shell/browser-recent.mts'

function fakeHost(initial: {recentCount: number, recentNotes: string[]}, answer = 'saved') {
  let settings = {...initial}
  const patches: unknown[] = []
  return {
    patches,
    vaultSettings: () => ({...settings}),
    setVaultSettings: async (patch: Partial<typeof settings>) => {
      patches.push(patch)
      if (answer !== 'saved') return {kind: answer}
      settings = {...settings, ...patch}
      return {kind: 'saved'}
    },
  }
}

test('the notes edited last that still exist, the latest first, as many as the vault sets', () => {
  const host = fakeHost({recentCount: 2, recentNotes: ['C.md', 'Gone.md', 'A.md', 'B.md']})
  const recent = browserRecent({host, notes: () => ['A.md', 'B.md', 'C.md']})
  expect(recent.kept).toBe(true)
  expect(recent.list()).toEqual(['C.md', 'A.md'])
  expect(recent.count()).toBe(2)
})

test('the number and the clearing are saved in the vault settings', async () => {
  const host = fakeHost({recentCount: 20, recentNotes: ['A.md', 'B.md']})
  const recent = browserRecent({host, notes: () => ['A.md', 'B.md']})
  expect(await recent.setCount(0)).toBe(true)
  expect(recent.list()).toEqual([])
  expect(await recent.setCount(10)).toBe(true)
  expect(recent.list()).toEqual(['A.md', 'B.md'])
  expect(await recent.clear()).toBe(true)
  expect(recent.list()).toEqual([])
  expect(host.patches).toEqual([{recentCount: 0}, {recentCount: 10}, {recentNotes: []}])
})

test('a refused or failed write is reported and leaves the list', async () => {
  const host = fakeHost({recentCount: 20, recentNotes: ['A.md']}, 'conflict')
  const recent = browserRecent({host, notes: () => ['A.md']})
  expect(await recent.clear()).toBe(false)
  expect(recent.list()).toEqual(['A.md'])
  const failing = {vaultSettings: () => ({recentCount: 20, recentNotes: ['A.md']}), setVaultSettings: async () => { throw new Error('storage') }}
  expect(await browserRecent({host: failing, notes: () => ['A.md']}).setCount(10)).toBe(false)
})

test('a host without vault settings offers no recent notes', async () => {
  const recent = browserRecent({host: {}, notes: () => ['A.md']})
  expect(recent.kept).toBe(false)
  expect(recent.list()).toEqual([])
  expect(await recent.clear()).toBe(false)
  const broken = browserRecent({host: {vaultSettings: () => { throw new Error('Vault closed') }}, notes: () => ['A.md']})
  expect(broken.list()).toEqual([])
  expect(broken.count()).toBe(20)
})
