// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// WEB-014: the browser notebook lists the tags of its notes, from the vault's link graph,
// with the rules of the Ardoisix vault summary (src/vault_summary.rs).
import {expect, test} from '@playwright/test'
import {basename, join} from 'node:path'
import {MAX_SUMMARY_ITEMS, summaryFromGraph} from '../ardoisix-shell/ardoisix-vault-panels-model.mjs'

const dist = process.env.PWO_EMBED_DIST
const note = (path, tags) => ({path, kind: 'note', tags})

test('WEB-014 counts each tag once per note, ignoring case, named as first written', () => {
  const graph = {
    nodes: [
      note('b.md', ['Projet', 'projet', 'été']),
      note('a.md', ['projet/pwo', 'PROJET']),
      note('c.md', ['Été']),
      {path: 'image.png', kind: 'attachment', tags: ['projet']},
      {path: 'Absente', kind: 'missing'},
      note('d.canvas', ['projet']),
      note('e.md'),
    ],
    edges: [],
    skipped: 3,
  }
  expect(summaryFromGraph(graph)).toEqual({
    // The first note by path writes the name; most notes first, then by name ignoring case,
    // by code point as the Rust summary compares (so `projet` comes before `été`).
    tags: [{name: 'PROJET', count: 2}, {name: 'été', count: 2}, {name: 'projet/pwo', count: 1}],
    properties: null,
    notes: 4,
    skipped: 3,
  })
  expect(summaryFromGraph(null)).toBe(null)
})

test('WEB-014 takes notes in the order of the Ardoisix hosts: NFC lower-case path, then the path', () => {
  // In code points "B.md" comes before "a.md"; the hosts sort "a.md" first.
  const named = summaryFromGraph({nodes: [note('B.md', ['Mot']), note('a.md', ['mot'])], edges: []})
  expect(named.tags).toEqual([{name: 'mot', count: 2}])
  // NFD and NFC paths sort together; the tag keys themselves are not normalised.
  const nfd = 'e\u0301t\u00e9.md'
  const split = summaryFromGraph({nodes: [note(nfd, ['e\u0301te\u0301']), note('\u00e9t\u00e9.md', ['\u00e9t\u00e9'])], edges: []})
  expect(split.tags.map(tag => tag.name)).toEqual(['e\u0301te\u0301', '\u00e9t\u00e9'])
  // Code points, not UTF-16 units: U+FF5E sorts before U+1F600.
  const astral = summaryFromGraph({nodes: [note('a.md', ['\u{1F600}', '\uFF5E'])], edges: []})
  expect(astral.tags.map(tag => tag.name)).toEqual(['\uFF5E', '\u{1F600}'])
})

test('WEB-014 ranks equal counts by name ignoring case, then as written, and keeps 10,000 tags', () => {
  const ranked = summaryFromGraph({nodes: [note('a.md', ['b', 'B2', 'a', 'Zed']), note('b.md', ['zed'])], edges: []})
  expect(ranked.tags.map(tag => tag.name)).toEqual(['Zed', 'a', 'b', 'B2'])
  const many = Array.from({length: MAX_SUMMARY_ITEMS + 5}, (_, i) => `t${String(i).padStart(5, '0')}`)
  const capped = summaryFromGraph({nodes: [note('a.md', many)], edges: []})
  expect(capped.tags).toHaveLength(MAX_SUMMARY_ITEMS)
  expect(capped.tags.at(-1).name).toBe('t09999')
  expect(capped.skipped).toBe(0)
})

test('WEB-014 the panels say when properties are unknown and when notes were left out', async ({page}) => {
  await page.goto('./')
  await page.evaluate(async () => {
    const {mountVaultPanels} = await import('/ardoisix-shell/ardoisix-vault-panels.js')
    const summary = {tags: [{name: 'projet', count: 2}], properties: null, notes: 12, skipped: 5}
    const panels = mountVaultPanels({summary: {get: async () => summary}, graph: {get: async () => ({nodes: [], edges: []})},
      values: async () => [], open: () => {}, current: () => undefined})
    document.body.append(panels.tags, panels.properties)
    panels.start()
  })
  await expect(page.locator('section[aria-label="Mots-clés"] [role="status"]')).toHaveText('1 mot-clé dans 12 notes, 5 notes non lues')
  await expect(page.locator('section[aria-label="Mots-clés"] .ardoisix-vault-name')).toHaveText(['#projet'])
  await expect(page.locator('section[aria-label="Toutes les propriétés"] [role="status"]')).toHaveText('Propriétés indisponibles.')
})

test('WEB-014 with no tags in the notes read, the status line says so and how many notes were left out', async ({page}) => {
  await page.goto('./')
  const status = async summary => page.evaluate(async summary => {
    const {mountVaultPanels} = await import('/ardoisix-shell/ardoisix-vault-panels.js')
    const panels = mountVaultPanels({summary: {get: async () => summary}, graph: {get: async () => ({nodes: [], edges: []})},
      values: async () => [], open: () => {}, current: () => undefined})
    document.body.replaceChildren(panels.tags)
    panels.start()
  }, summary)
  await status({tags: [], properties: null, notes: 9, skipped: 3})
  await expect(page.locator('section[aria-label="Mots-clés"] [role="status"]')).toHaveText('Aucun mot-clé dans les notes lues, 3 notes non lues')
  await status({tags: [], properties: null, notes: 9, skipped: 0})
  await expect(page.locator('section[aria-label="Mots-clés"] [role="status"]')).toHaveText('Aucun mot-clé dans les notes.')
})

test.describe('in the notebook', () => {
  test.skip(!dist, 'Set PWO_EMBED_DIST to the extracted PWO distribution')

  test('WEB-014 the tags panel lists the tags of the notes of the vault', async ({page}) => {
    await page.route(url => url.pathname === '/embed.js', route => route.fulfill({path: join(dist, 'embed.js')}))
    await page.route('**/assets/*', route => route.fulfill({path: join(dist, 'assets', basename(new URL(route.request().url()).pathname))})
      .catch(() => route.abort()))
    await page.goto('/ardoisix-shell/index.html')
    await page.evaluate(async () => {
      const {mountSharedNotebook} = await import('/ardoisix-shell/ardoisix-shared-shell.mjs')
      const notes = new Map([
        ['A.md', '---\ntags: [projet]\n---\nUne note #été.\n'],
        ['B.md', 'Autre note #projet/pwo et #Été.\n'],
        ['C.md', 'Sans mot-clé.\n'],
      ])
      const host = {
        documentKinds: ['md'], list: () => [...notes.keys()].map(path => ({path, noteId: path})),
        listIndexable: () => [...notes.keys()],
        read: path => notes.has(path) ? {kind: 'opened', noteId: path, path, revision: 'r1', source: notes.get(path)} : {kind: 'refused'},
        create: () => ({kind: 'refused'}),
        write: () => ({kind: 'refused'}),
      }
      await mountSharedNotebook({host, name: 'Essai'})
    })
    await page.getByRole('button', {name: 'Panneaux'}).or(page.locator('summary[aria-label="Panneaux"]')).first().click()
    await page.locator('.browser-panel-picker button', {hasText: 'Mots-clés'}).click()
    const tags = page.locator('section[aria-label="Mots-clés"]')
    await expect(tags.locator('[role="status"]')).toHaveText('3 mots-clés dans 3 notes', {timeout: 10000})
    await expect(tags.locator('.ardoisix-vault-name')).toHaveText(['#été', '#projet'])
    await expect(tags.locator('.ardoisix-vault-count')).toHaveText(['2', '2'])
  })
})
