// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// WEB-020: the notes edited last in a vault, the model of the desktop application.
import {expect, test} from 'bun:test'
import {MAX_RECENT, forgetRecent, recentNotes, recordRecent, renameRecent} from '../../ardoisix-shell/ardoisix-recent-model.mts'

test('the note edited last comes first, once', () => {
  let list = recordRecent(null, 'A.md')
  list = recordRecent(list, 'B.md')
  list = recordRecent(list, 'A.md')
  expect(list).toEqual(['A.md', 'B.md'])
})

test('the list keeps at most the limit the settings accept', () => {
  let list: string[] = []
  for (let i = 0; i < MAX_RECENT + 20; i++) list = recordRecent(list, `N${i}.md`)
  expect(list.length).toBe(MAX_RECENT)
  expect(list[0]).toBe(`N${MAX_RECENT + 19}.md`)
  const long = Array.from({length: 40}, (_, i) => `${String(i).padStart(4, '0')}${'x'.repeat(1000)}.md`)
  // Long paths are kept within the size of the settings.
  expect(long.reduce<string[]>(recordRecent, []).length).toBeLessThan(40)
})

test('renamed and deleted notes follow', () => {
  const list = ['A.md', 'B.md', 'C.md']
  expect(renameRecent(list, 'B.md', 'Dossier/B2.md')).toEqual(['A.md', 'Dossier/B2.md', 'C.md'])
  expect(renameRecent(list, 'B.md', 'C.md')).toEqual(['A.md', 'C.md'])
  expect(renameRecent(list, 'Z.md', 'Y.md')).toEqual(list)
  expect(forgetRecent(list, 'A.md')).toEqual(['B.md', 'C.md'])
})

test('only existing notes are shown, as many as asked', () => {
  const list = ['A.md', 'Gone.md', 'B.md', 'C.md']
  expect(recentNotes(list, ['A.md', 'B.md', 'C.md'], 2)).toEqual(['A.md', 'B.md'])
  expect(recentNotes(list, ['A.md'], 20)).toEqual(['A.md'])
  expect(recentNotes(list, ['A.md'], 0)).toEqual([])
  expect(recentNotes(undefined, ['A.md'], 20)).toEqual([])
})

test('a stored list that is not a list of paths counts as empty', () => {
  expect(recordRecent({}, 'A.md')).toEqual(['A.md'])
  expect(forgetRecent(['A.md', 3, null], 'B.md')).toEqual(['A.md'])
  expect(recentNotes('A.md', ['A.md'], 20)).toEqual([])
})
