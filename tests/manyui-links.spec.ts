// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// WEB-015: the outgoing links panel drawn by ManyUI, with the existing panel as its fallback.
import {expect, test, type Page} from '@playwright/test'

const GRAPH = {nodes: [
  {path: 'A.md', kind: 'note'}, {path: 'Dossier/B.md', kind: 'note'}, {path: 'C.md', kind: 'note'},
  {path: 'Images/plan.png', kind: 'attachment'}, {path: 'Absente', kind: 'missing'},
], edges: [[0, 2], [0, 1], [0, 3], [0, 4]], skipped: 0}

async function mount(page: Page, {enabled = true, base}: {enabled?: boolean, base?: string} = {}) {
  await page.goto('./')
  await page.evaluate(async ({enabled, graph, base}) => {
    const {mountVaultPanels} = await import('/ardoisix-shell/ardoisix-vault-panels.js')
    const {loadManyUITags} = await import('/ardoisix-shell/ardoisix-manyui-tags.mjs')
    const w = window as unknown as {opened: string[], warnings: string[]}
    w.opened = []
    w.warnings = []
    const warn = console.warn
    console.warn = (...args: unknown[]) => { w.warnings.push(args.join(' ')); warn(...args) }
    const panels = mountVaultPanels({summary: {get: async () => ({tags: [], properties: null, notes: 3, skipped: 0})},
      graph: {get: async () => graph}, values: async () => [], open: (path: string) => w.opened.push(path), current: () => 'A.md',
      manyui: {enabled: () => enabled, load: () => loadManyUITags(base ? new URL(base, location.href) : undefined)}})
    document.body.append(panels.outgoing)
    panels.start()
  }, {enabled, graph: GRAPH, base})
  return page.locator('section.ardoisix-vault-panel[aria-label="Liens sortants"]')
}

const firstCells = '.manyui tbody tr td:first-child'

test('WEB-015 the ManyUI panel lists the notes, then the files, then the links that lead nowhere', async ({page}) => {
  const links = await mount(page)
  await expect(links.locator(firstCells)).toHaveText([/Liens$/, /C$/, /B — Dossier$/, /Fichiers$/, /plan\.png — Images$/, /Non trouvés$/, /Absente$/])
  await expect(links.locator('.manyui tbody tr td:nth-child(2)')).toHaveText(['2', '', '', '1', '', '1', ''])
  await expect(links.locator('.ardoisix-vault-status')).toHaveText('4 liens sortants')
  await expect(links.locator('.ardoisix-vault-note')).toHaveCount(0)
})

test('WEB-015 a click on a note opens it; a click on a section folds it', async ({page}) => {
  const links = await mount(page)
  await links.locator('.manyui tbody tr', {hasText: 'B — Dossier'}).locator('td').first().click()
  await expect.poll(() => page.evaluate(() => (window as unknown as {opened: string[]}).opened)).toEqual(['Dossier/B.md'])
  await links.locator('.manyui tbody tr', {hasText: 'plan.png'}).locator('td').first().click()
  await links.locator('.manyui tbody tr', {hasText: 'Liens'}).locator('td').first().click()
  await expect(links.locator(firstCells)).toHaveText([/Liens$/, /Fichiers$/, /plan\.png — Images$/, /Non trouvés$/, /Absente$/])
  expect(await page.evaluate(() => (window as unknown as {opened: string[]}).opened)).toEqual(['Dossier/B.md'])
})

test('WEB-015 while the option is off, the existing panel is shown unchanged', async ({page}) => {
  const links = await mount(page, {enabled: false})
  await expect(links.locator('.ardoisix-vault-note .ardoisix-vault-name')).toHaveText(['C', 'B'])
  await expect(links.locator('.manyui')).toHaveCount(0)
})

test('WEB-015 a missing package shows the existing panel and says why once', async ({page}) => {
  const links = await mount(page, {base: '/ardoisix-shell/vendor/absent/'})
  await expect(links.locator('.ardoisix-vault-note .ardoisix-vault-name')).toHaveText(['C', 'B'])
  await expect(links.locator('.manyui')).toHaveCount(0)
  await expect.poll(() => page.evaluate(() => (window as unknown as {warnings: string[]}).warnings.filter(w => w.includes('ManyUI outgoing links')).length)).toBe(1)
})
