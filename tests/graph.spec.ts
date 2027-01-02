// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// WEB-023: the graph of the notes, local and of the whole vault, in the browser notebook.
import {expect, test, type Page} from '@playwright/test'
import {routePwoDist} from './pwo-dist.js'

const dist = process.env.PWO_EMBED_DIST
test.skip(!dist, 'Set PWO_EMBED_DIST to the extracted PWO distribution')

// A → B and a missing note, B → C, C tagged, D alone in a folder.
const NOTES: [string, string][] = [
  ['A.md', 'Voir [[B]] et [[Absente]].\n'],
  ['B.md', 'Puis [[C]].\n'],
  ['C.md', 'Fin. #projet\n'],
  ['Dossier/D.md', 'Seule.\n'],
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
      read: (path: string) => notes.has(path) && !(unreadable && path === 'Dossier/D.md') ? opened(path) : {kind: 'refused'},
      create: () => ({kind: 'refused'}),
      write: () => ({kind: 'refused'}),
    }
    await mountSharedNotebook({host, name: 'Essai'})
  }, {entries: NOTES, unreadable})
}

const open = (page: Page, path: string) =>
  page.evaluate(path => (globalThis as unknown as {ardoisixShell: {open(path: string): Promise<unknown>}}).ardoisixShell.open(path), path)
const current = (page: Page) =>
  page.evaluate(() => (globalThis as unknown as {ardoisixShell: {current(): string | null}}).ardoisixShell.current())

async function command(page: Page, label: string) {
  await page.keyboard.press('ControlOrMeta+p')
  await page.getByRole('combobox').last().fill(label)
  await page.getByRole('option', {name: label}).click()
}

test('WEB-023 the ribbon and the palette open the graph of the vault in a window, and a note chosen in it opens', async ({page}) => {
  await mount(page)
  await open(page, 'A.md')
  await page.getByRole('button', {name: 'Ouvrir le graphe des notes'}).click()
  const dialog = page.getByRole('dialog', {name: 'Graphe des notes'})
  await expect(dialog).toBeVisible()
  await expect(dialog.locator('.ardoisix-graph-status')).toHaveText('5 notes · 3 liens sur 5 éléments', {timeout: 10000})
  // The canvas is drawn in the colours of the theme, and doubled by the list of the notes.
  await expect(dialog.locator('canvas.ardoisix-graph-canvas')).toHaveAttribute('aria-label', /^Graphe des notes : 5 notes · 3 liens\./)
  await dialog.locator('.ardoisix-graph-list summary').click()
  await expect(dialog.locator('.ardoisix-graph-items button')).toHaveText(['A — 2 liens', 'B — 2 liens', 'Absente — 1 lien', 'C — 1 lien', 'D — 0 liens'])
  await expect(dialog.locator('.ardoisix-graph-items button[data-path="Absente"]')).toBeDisabled()
  await dialog.locator('.ardoisix-graph-items button[data-path="C.md"]').click()
  await expect(dialog).toBeHidden()
  await expect.poll(() => current(page)).toBe('C.md')
  await command(page, 'Ouvrir le graphe des notes')
  await expect(dialog).toBeVisible()
  // On the canvas, N goes to the most linked note and Enter opens it.
  await dialog.locator('canvas.ardoisix-graph-canvas').focus()
  await page.keyboard.press('n')
  await expect(dialog.locator('.ardoisix-graph-status')).toHaveText('A : 2 liens — Entrée pour ouvrir')
  await page.keyboard.press('Enter')
  await expect(dialog).toBeHidden()
  await expect.poll(() => current(page)).toBe('A.md')
  await command(page, 'Ouvrir le graphe des notes')
  await dialog.getByRole('button', {name: 'Fermer le graphe'}).click()
  await expect(page.locator('dialog.ardoisix-graph-dialog')).toHaveCount(0)
})

test('WEB-023 the local graph is docked behind the incoming links and follows the open note within its depth', async ({page}) => {
  await mount(page)
  const tablist = page.getByRole('tablist').filter({has: page.getByRole('tab', {name: 'Liens entrants'})})
  await expect(tablist.getByRole('tab', {name: 'Graphe local'})).toHaveCount(1)
  await expect(tablist.getByRole('tab', {name: 'Graphe des notes'})).toHaveCount(1)
  await page.locator('summary[aria-label="Panneaux"]').click()
  await expect(page.locator('.browser-panel-picker button', {hasText: 'Graphe local'})).toHaveCount(1)
  await page.keyboard.press('Escape')
  await open(page, 'C.md')
  await command(page, 'Afficher le graphe local de la note')
  const local = page.locator('.ardoisix-graph[data-scope="local"]')
  await expect(local).toBeVisible()
  await expect(tablist.getByRole('tab', {name: 'Graphe local'})).toHaveAttribute('aria-selected', 'true')
  const status = local.locator('.ardoisix-graph-status')
  await expect(status).toHaveText('2 notes · 1 lien autour de la note', {timeout: 10000})
  await local.locator('.ardoisix-graph-list summary').click()
  const items = local.locator('.ardoisix-graph-items button')
  await expect(items).toHaveText(['B — 1 lien', 'C — 1 lien'])
  // Two links away, A comes in.
  await local.getByRole('button', {name: 'Réglages du graphe'}).click()
  await local.getByRole('slider', {name: 'Profondeur'}).fill('2')
  await expect(status).toHaveText('3 notes · 2 liens autour de la note')
  // The tags of the notes shown, as points of their own.
  await local.getByRole('checkbox', {name: 'Étiquettes'}).check()
  await expect(status).toHaveText('4 notes · 3 liens autour de la note')
  await expect(local.getByRole('checkbox', {name: 'Pièces jointes'})).toHaveCount(0)
  await expect(local.getByRole('checkbox', {name: 'Liens par le sens'})).toHaveCount(0)
  // Another note opened, the graph follows it; a note chosen in the list opens.
  await open(page, 'Dossier/D.md')
  await expect(status).toHaveText('1 note · 0 liens autour de la note')
  await expect(items).toHaveText(['D — 0 liens'])
  await open(page, 'A.md')
  await expect(status).toHaveText('5 notes · 4 liens autour de la note')
  await local.locator('.ardoisix-graph-items button[data-path="B.md"]').click()
  await expect.poll(() => current(page)).toBe('B.md')
  await expect(status).toHaveText(/autour de la note$/)
  // Closing every note empties the local graph.
  for (const path of ['B.md', 'A.md', 'Dossier/D.md', 'C.md']) {
    const close = page.getByRole('button', {name: `Fermer ${path}`, exact: true})
    if (await close.count()) await close.click()
  }
  await expect(status).toHaveText('Ouvrez une note pour voir son graphe local.')
})

test('WEB-023 the graph reads the vault again once a note is saved, and is unavailable when a note cannot be read', async ({page}) => {
  await mount(page)
  await page.locator('summary[aria-label="Panneaux"]').click()
  await page.locator('.browser-panel-picker button', {hasText: 'Graphe des notes'}).click()
  const whole = page.locator('.ardoisix-graph[data-scope="global"]').first()
  await expect(whole).toBeVisible()
  const status = whole.locator('.ardoisix-graph-status')
  await expect(status).toHaveText('5 notes · 3 liens sur 5 éléments', {timeout: 10000})
  await page.evaluate(() => {
    const notes = (window as unknown as {notes: Map<string, {source: string, revision: number}>}).notes
    const note = notes.get('Dossier/D.md')!
    note.source = 'Vers [[A]].\n'
    note.revision++
    ;(globalThis as unknown as {ardoisixVault: {panelChanged(): void}}).ardoisixVault.panelChanged()
  })
  await expect(status).toHaveText('5 notes · 4 liens sur 5 éléments', {timeout: 10000})

  const other = await page.context().newPage()
  await mount(other, {unreadable: true})
  await command(other, 'Ouvrir le graphe des notes')
  await expect(other.getByRole('dialog', {name: 'Graphe des notes'}).locator('.ardoisix-graph-status')).toHaveText('Graphe indisponible.', {timeout: 10000})
})

test('WEB-023 SHOULD-151 with reduced motion the same notes and links are drawn at rest in the same places', async ({page}) => {
  await page.emulateMedia({reducedMotion: 'reduce'})
  await mount(page)
  const dialog = page.getByRole('dialog', {name: 'Graphe des notes'})
  const drawing = async () => {
    await command(page, 'Ouvrir le graphe des notes')
    await expect(dialog.locator('.ardoisix-graph-status')).toHaveText(/^5 notes/, {timeout: 10000})
    // Two frames: the layout comes to rest in the first one and is drawn.
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    const image = await dialog.locator('canvas').evaluate(canvas => (canvas as HTMLCanvasElement).toDataURL())
    await dialog.getByRole('button', {name: 'Fermer le graphe'}).click()
    await expect(dialog).toBeHidden()
    return image
  }
  const first = await drawing()
  const blank = await page.evaluate(() => Object.assign(document.createElement('canvas'), {width: 10, height: 10}).toDataURL())
  expect(first).not.toBe(blank)
  expect(await drawing()).toBe(first)
})
