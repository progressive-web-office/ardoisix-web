// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// WEB-019: the properties panel docked in the browser notebook.
import {expect, test, type Page} from '@playwright/test'
import {routePwoDist} from './pwo-dist.js'

const dist = process.env.PWO_EMBED_DIST
test.skip(!dist, 'Set PWO_EMBED_DIST to the extracted PWO distribution')

const NOTES: [string, string][] = [
  ['Cours.md', '---\ntype: cours\ntags: [projet]\nnote: 3\n---\nUn cours.\n'],
  ['Réunions/Lundi.md', '---\ntype: réunion\ndate: 2026-12-21\nnote: "quatre"\n---\nLundi.\n'],
  ['Réunions/Mardi.md', '---\ntype: réunion\ndate: 2026-12-22\nnote: 5\n---\nMardi.\n'],
  ['Sans.md', 'Aucune propriété.\n'],
]

async function mount(page: Page, {unreadable = false} = {}) {
  await routePwoDist(page, dist!)
  await page.goto('/ardoisix-shell/index.html')
  await page.evaluate(async ({entries, unreadable}) => {
    const {mountSharedNotebook} = await import('/ardoisix-shell/ardoisix-shared-shell.mjs')
    const notes = new Map(entries.map(([path, source]) => [path, {source, revision: 1}]))
    ;(window as unknown as {notes: typeof notes}).notes = notes
    const opened = (path: string) => ({kind: 'opened', noteId: path, path, revision: `r${notes.get(path)!.revision}`, source: notes.get(path)!.source})
    const host = {
      documentKinds: ['md'],
      list: () => [...notes.keys()].map(path => ({path, noteId: path})), listIndexable: () => [...notes.keys()],
      // A note the host cannot read leaves the notebook without every note.
      read: (path: string) => notes.has(path) && !(unreadable && path === 'Sans.md') ? opened(path) : {kind: 'refused'},
      create: () => ({kind: 'refused'}),
      write: ({noteId, baseRevision, source}: {noteId: string, baseRevision: string, source: string}) => {
        const note = notes.get(noteId)
        if (!note || `r${note.revision}` !== baseRevision) return {kind: 'conflict'}
        note.source = source
        note.revision++
        return {kind: 'saved', noteId, revision: `r${note.revision}`}
      },
    }
    await mountSharedNotebook({host, name: 'Essai'})
  }, {entries: NOTES, unreadable})
}

async function showProperties(page: Page) {
  await page.locator('summary[aria-label="Panneaux"]').click()
  await page.locator('.browser-panel-picker button', {hasText: 'Toutes les propriétés'}).click()
  const panel = page.locator('section.ardoisix-vault-panel[aria-label="Toutes les propriétés"]')
  await expect(panel).toBeVisible()
  return panel
}

test('WEB-019 the properties panel is docked behind the tags and lists the typed properties of the notes', async ({page}) => {
  await mount(page)
  // It shares the group of the tags, as a tab.
  const tablist = page.getByRole('tablist').filter({has: page.getByRole('tab', {name: 'Mots-clés'})})
  await expect(tablist.getByRole('tab', {name: 'Toutes les propriétés'})).toHaveCount(1)
  const panel = await showProperties(page)
  await expect(tablist.getByRole('tab', {name: 'Toutes les propriétés'})).toHaveAttribute('aria-selected', 'true')
  await expect(panel.getByRole('status')).toHaveText('4 propriétés dans 4 notes', {timeout: 10000})
  const rows = panel.locator('.ardoisix-vault-item')
  await expect(rows.locator('.ardoisix-vault-name')).toHaveText(['note', 'type', 'date', 'tags'])
  await expect(rows.locator('.ardoisix-vault-count')).toHaveText(['3', '3', '2', '1'])
  expect(await rows.evaluateAll(nodes => nodes.map(node => node.getAttribute('title'))))
    .toEqual(['note (nombre)', 'type (texte)', 'date (date)', 'tags (liste)'])
})

test('WEB-019 a property unfolds to its values and a value to its notes, which open', async ({page}) => {
  await mount(page)
  const panel = await showProperties(page)
  await panel.getByRole('button', {name: /^type/}).click()
  const values = panel.locator('.ardoisix-vault-below').first()
  await expect(values.locator('.ardoisix-vault-item .ardoisix-vault-name')).toHaveText(['réunion', 'cours'])
  await expect(values.locator('.ardoisix-vault-item .ardoisix-vault-count')).toHaveText(['2', '1'])
  await values.getByRole('button', {name: /^réunion/}).click()
  const notes = values.locator('.ardoisix-vault-note')
  await expect(notes.locator('.ardoisix-vault-name')).toHaveText(['Lundi', 'Mardi'])
  await expect(notes.locator('.ardoisix-vault-folder')).toHaveText(['Réunions', 'Réunions'])
  await notes.filter({hasText: 'Mardi'}).click()
  await expect.poll(() => page.evaluate(() => (globalThis as unknown as {ardoisixShell: {current(): string | null}}).ardoisixShell.current()))
    .toBe('Réunions/Mardi.md')
})

test('WEB-019 a panel opened just after a save keeps its expanded values', async ({page}) => {
  await page.clock.install({time: new Date('2026-12-01T10:00:00Z')})
  await mount(page)
  await page.clock.pauseAt(new Date('2026-12-01T10:01:00Z'))
  await page.evaluate(() => {
    (globalThis as unknown as {ardoisixVault: {panelChanged(): void}}).ardoisixVault.panelChanged()
  })
  const panel = await showProperties(page)
  // The next visibility poll reads the changed vault before the delayed refresh.
  await page.clock.runFor(700)
  await panel.getByRole('button', {name: /^type/}).click()
  await panel.getByRole('button', {name: /^cours/}).click()
  const note = panel.getByRole('button', {name: /^Cours/})
  await expect(note).toBeVisible()
  await page.clock.runFor(1000)
  await expect(note).toBeVisible()
})

test('WEB-019 the panel reads the properties again once a note is saved', async ({page}) => {
  await mount(page)
  const panel = await showProperties(page)
  await expect(panel.getByRole('status')).toHaveText('4 propriétés dans 4 notes', {timeout: 10000})
  await page.evaluate(async () => {
    const notes = (window as unknown as {notes: Map<string, {source: string, revision: number}>}).notes
    const note = notes.get('Sans.md')!
    note.source = '---\nstatut: ouvert\n---\nAucune propriété.\n'
    note.revision++
    ;(globalThis as unknown as {ardoisixVault: {panelChanged(): void}}).ardoisixVault.panelChanged()
  })
  await expect(panel.getByRole('status')).toHaveText('5 propriétés dans 4 notes', {timeout: 10000})
  await expect(panel.locator('.ardoisix-vault-item .ardoisix-vault-name')).toContainText(['statut'])
})

test('WEB-019 the panel says that properties are unavailable when a note cannot be read', async ({page}) => {
  await mount(page, {unreadable: true})
  const panel = await showProperties(page)
  await expect(panel.getByRole('status')).toHaveText('Propriétés indisponibles.', {timeout: 10000})
})
