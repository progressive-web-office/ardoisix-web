// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// WEB-016: the incoming links panel drawn by ManyUI, with the existing panel as its fallback.
import {expect, test, type Page} from '@playwright/test'

const FOUND = [
  {path: 'Journal/Lundi.md', contexts: ['Vu [[B]] ce matin', 'Encore [[B]]']},
  {path: 'Plan.md', contexts: ['‏مرحبا [[B]] <b>gras</b>']},
]

async function mount(page: Page, {base}: {base?: string} = {}) {
  await page.goto('./')
  const drawn = await page.evaluate(async ({found, base}) => {
    const {createManyUIBacklinks} = await import('/ardoisix-shell/ardoisix-manyui-backlinks.mjs')
    const {loadManyUITags} = await import('/ardoisix-shell/ardoisix-manyui-tags.mjs')
    const {createManyUIPanel} = await import('/ardoisix-shell/ardoisix-manyui-panel.mjs')
    const w = window as unknown as {opened: string[], warnings: string[]}
    w.opened = []
    w.warnings = []
    const slot = Object.assign(document.createElement('div'), {id: 'slot'})
    document.body.append(slot)
    const view = createManyUIBacklinks({
      panel: createManyUIPanel,
      load: () => loadManyUITags(base ? new URL(base, location.href) : undefined),
      open: (path: string) => { w.opened.push(path) },
      host: Object.assign(document.createElement('div'), {className: 'ardoisix-manyui-backlinks'}),
      warn: (message: string) => { w.warnings.push(message) },
    })
    return view.draw(slot, 'B.md', found)
  }, {found: FOUND, base})
  return {drawn, panel: page.locator('#slot')}
}

const firstCells = '.manyui tbody tr td:first-child'

test('WEB-016 the ManyUI panel lists the citing notes with their folder and count, unfolding to their lines', async ({page}) => {
  const {drawn, panel} = await mount(page)
  expect(drawn).toBe(true)
  await expect(panel.locator(firstCells)).toHaveText([/Lundi — Journal$/, /Vu \[\[B\]\] ce matin$/, /Encore \[\[B\]\]$/, /Plan$/, /مرحبا \[\[B\]\] <b>gras<\/b>$/])
  await expect(panel.locator('.manyui tbody tr td:nth-child(2)')).toHaveText(['2', '', '', '1', ''])
  // A line is plain text: its markup is not read as HTML.
  await expect(panel.locator('.manyui tbody b')).toHaveCount(0)
})

test('WEB-016 a click on a note or one of its lines opens the note; the expander folds it', async ({page}) => {
  const {panel} = await mount(page)
  const grid = panel.getByRole('treegrid')
  await grid.locator('tbody tr', {hasText: 'Encore'}).locator('td').first().click()
  await expect.poll(() => page.evaluate(() => (window as unknown as {opened: string[]}).opened)).toEqual(['Journal/Lundi.md'])
  await grid.locator('tbody tr', {hasText: 'Plan'}).first().locator('td').first().click()
  await expect.poll(() => page.evaluate(() => (window as unknown as {opened: string[]}).opened)).toEqual(['Journal/Lundi.md', 'Plan.md'])
  await grid.locator('tbody tr', {hasText: 'Lundi — Journal'}).locator('.manyui-expander').click()
  await expect(grid.locator('tbody tr td:first-child')).toHaveText([/Lundi — Journal$/, /Plan$/, /مرحبا/])
  expect(await page.evaluate(() => (window as unknown as {opened: string[]}).opened)).toEqual(['Journal/Lundi.md', 'Plan.md'])
})

test('WEB-016 a missing package gives the existing panel back and says why once', async ({page}) => {
  const {drawn, panel} = await mount(page, {base: '/ardoisix-shell/vendor/absent/'})
  expect(drawn).toBe(false)
  await expect(panel.locator('.manyui')).toHaveCount(0)
  expect(await page.evaluate(() => (window as unknown as {warnings: string[]}).warnings.filter(w => w.includes('ManyUI incoming links')).length)).toBe(1)
})

test.describe('in the notebook', () => {
  const dist = process.env.PWO_EMBED_DIST
  test.skip(!dist, 'Set PWO_EMBED_DIST to the extracted PWO distribution')

  test('WEB-016 with the option on, the side panel draws the incoming links with ManyUI, and without it the existing list', async ({page}) => {
    const {basename, join} = await import('node:path')
    await page.route(url => url.pathname === '/embed.js', route => route.fulfill({path: join(dist!, 'embed.js')}))
    await page.route('**/assets/*', route => route.fulfill({path: join(dist!, 'assets', basename(new URL(route.request().url()).pathname))})
      .catch(() => route.abort()))
    await page.goto('/ardoisix-shell/index.html')
    await page.evaluate(async () => {
      const {mountSharedNotebook} = await import('/ardoisix-shell/ardoisix-shared-shell.mjs')
      const notes = new Map([['B.md', 'La note citée.\n'], ['Journal/Lundi.md', 'Vu [[B]] ce matin.\n'], ['Plan.md', 'Voir [[B]].\n']])
      const host = {
        documentKinds: ['md'], list: () => [...notes.keys()].map(path => ({path, noteId: path})), listIndexable: () => [...notes.keys()],
        read: (path: string) => notes.has(path) ? {kind: 'opened', noteId: path, path, revision: 'r1', source: notes.get(path)} : {kind: 'refused'},
        create: () => ({kind: 'refused'}), write: () => ({kind: 'refused'}),
      }
      await mountSharedNotebook({host, name: 'Essai'})
      await (globalThis as unknown as {ardoisixShell: {open(path: string): Promise<unknown>}}).ardoisixShell.open('B.md')
    })
    await page.locator('summary[aria-label="Panneaux"]').click()
    await page.locator('.browser-panel-picker button', {hasText: 'Liens entrants'}).click()
    const incoming = page.locator('section[aria-label="Liens entrants"]').first()
    await expect(incoming.locator('.ardoisix-shared-backlink strong')).toHaveText(['Journal/Lundi', 'Plan'], {timeout: 10000})
    await page.keyboard.press('ControlOrMeta+,')
    const settings = page.locator('#ardoisix-settings')
    await settings.locator('nav').getByText('Mots-clés', {exact: true}).click()
    await settings.getByRole('switch', {name: 'Panneaux ManyUI (expérimental)'}).check()
    await page.keyboard.press('Escape')
    const grid = incoming.getByRole('treegrid')
    await expect(grid.locator('tbody tr td:first-child')).toHaveText([/Lundi — Journal$/, /Vu \[\[B\]\] ce matin/, /Plan$/, /Voir \[\[B\]\]/], {timeout: 10000})
    await expect(incoming.locator('.ardoisix-shared-backlink')).toHaveCount(0)
    await grid.locator('tbody tr', {hasText: 'Plan'}).first().locator('td').first().click()
    await expect.poll(() => page.evaluate(() => (globalThis as unknown as {ardoisixShell: {current(): string}}).ardoisixShell.current())).toBe('Plan.md')
  })
})
