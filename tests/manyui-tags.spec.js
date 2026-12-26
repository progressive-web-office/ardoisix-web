// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// WEB-013: the experimental ManyUI tags panel, drawn by the pinned manyui-web package from
// the document of the Rust panel builder, with the existing panel as its fallback.
import {expect, test} from '@playwright/test'
import {createHash} from 'node:crypto'
import {readFileSync, readdirSync} from 'node:fs'
import {MANYUI_WEB, PANEL_VIEW_SHA256} from '../ardoisix-shell/ardoisix-manyui-tags.mjs'
import {CORE_MODULES, DEVICE_DEFAULTS, ROWS} from '../ardoisix-shell/ardoisix-settings-core.mjs'

const vendor = new URL('../ardoisix-shell/vendor/manyui-web/', import.meta.url)
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')

test('WEB-013 the vendored package is the pinned one, file by file', () => {
  const manifest = readFileSync(new URL('MANIFEST.md', vendor))
  expect(sha256(manifest)).toBe(MANYUI_WEB.manifest)
  expect(manifest.toString()).toContain(`# manyui-web-${MANYUI_WEB.revision}`)
  const listed = Object.fromEntries([...manifest.toString().matchAll(/\| `([^`]+)` \| `([0-9a-f]{64})` \|/g)].map(m => [m[1], m[2]]))
  for (const file of readdirSync(vendor).filter(name => name !== 'MANIFEST.md')) {
    expect(sha256(readFileSync(new URL(file, vendor))), file).toBe(listed[file])
  }
  for (const [file, digest] of Object.entries(MANYUI_WEB.files)) expect(listed[file], file).toBe(digest)
  expect(sha256(readFileSync(new URL('../ardoisix-shell/panel-view.wasm', import.meta.url)))).toBe(PANEL_VIEW_SHA256)
})

test('WEB-013 the Ardoisix hosts take the loader source and the files it loads from the shared manifest', () => {
  const shared = readFileSync(new URL('../ardoisix-shell/SHARED-UI-SHA256SUMS', import.meta.url), 'utf8')
  const listed = new Map(shared.trim().split('\n').map(line => line.split('  ').reverse()))
  expect(listed.has('ardoisix-manyui-tags.mts')).toBe(true)
  expect(listed.has('ardoisix-manyui-tags.mjs')).toBe(false)
  expect(listed.get('panel-view.wasm')).toBe(PANEL_VIEW_SHA256)
  expect(listed.get('vendor/manyui-web/MANIFEST.md')).toBe(MANYUI_WEB.manifest)
  for (const [file, digest] of Object.entries(MANYUI_WEB.files)) expect(listed.get(`vendor/manyui-web/${file}`), file).toBe(digest)
})

test('WEB-013 the experimental panel is a device setting of the tags module, off by default', () => {
  expect(DEVICE_DEFAULTS.manyuiTags).toBe(false)
  const row = ROWS.find(r => r.id === 'manyuiTags')
  expect(row).toMatchObject({scope: 'device', type: 'toggle', tab: 'core', section: CORE_MODULES.find(m => m.id === 'tags').label})
})

const SUMMARY = {tags: [{name: 'projet', count: 1}, {name: 'projet/pwo', count: 1}, {name: 'été', count: 2}], properties: null, notes: 3, skipped: 0}
const GRAPH = {nodes: [
  {path: 'A.md', kind: 'note', tags: ['projet', 'été']},
  {path: 'Dossier/B.md', kind: 'note', tags: ['projet/pwo', 'Été']},
], edges: [], skipped: 0}

// The component activates a row once its selection is drawn (MUI-029): wait two frames.
const frames = page => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))))

async function mount(page, {enabled = true, summary = SUMMARY, base} = {}) {
  await page.goto('./')
  await page.evaluate(async ({enabled, summary, graph, base}) => {
    const {mountVaultPanels} = await import('/ardoisix-shell/ardoisix-vault-panels.js')
    const {loadManyUITags} = await import('/ardoisix-shell/ardoisix-manyui-tags.mjs')
    window.opened = []
    window.warnings = []
    const warn = console.warn
    console.warn = (...args) => { window.warnings.push(args.join(' ')); warn(...args) }
    const panels = mountVaultPanels({summary: {get: async () => summary}, graph: {get: async () => graph},
      values: async () => [], open: path => window.opened.push(path), current: () => undefined,
      manyui: {enabled: () => enabled, load: () => loadManyUITags(base && new URL(base, location.href))}})
    document.body.append(panels.tags)
    panels.start()
  }, {enabled, summary, graph: GRAPH, base})
  return page.locator('section[aria-label="Mots-clés"]')
}

test('WEB-013 while the option is off, the existing tags panel is shown unchanged', async ({page}) => {
  const tags = await mount(page, {enabled: false})
  await expect(tags.locator('.ardoisix-vault-name')).toHaveText(['#été', '#projet'])
  await expect(tags.locator('.manyui')).toHaveCount(0)
})

test('WEB-013 the ManyUI panel draws the nested tags as a tree with a count column', async ({page}) => {
  const tags = await mount(page)
  const grid = tags.getByRole('treegrid')
  await expect(grid.locator('th')).toHaveText(['Mot-clé', 'Notes'])
  await expect(grid.locator('tbody tr')).toHaveCount(2)
  await expect(grid.locator('tbody tr td:first-child')).toHaveText([/#été$/, /#projet$/])
  await expect(grid.locator('tbody tr td:nth-child(2)')).toHaveText(['2', '2'])
  await expect(tags.locator('.ardoisix-vault-name')).toHaveCount(0)
  // A narrow side panel: ManyUI's compact density, the selected row tinted rather than outlined.
  await expect(tags.locator('.manyui')).toHaveAttribute('data-density', 'compact')
  await grid.locator('tbody tr', {hasText: '#projet'}).locator('td').first().click()
  await expect(grid.locator('tbody tr.manyui-focused')).toHaveCSS('outline-style', 'none')
  // The toolbar's filter lists matching tags by whole name.
  await tags.getByRole('searchbox', {name: 'Filtrer les mots-clés'}).fill('pwo')
  await expect(grid.locator('tbody tr td:first-child')).toHaveText([/#projet\/pwo$/])
})

test('WEB-013 a click on an expander shows nested tags; a click on a tag its notes, a click on a note opens it', async ({page}) => {
  const tags = await mount(page)
  const grid = tags.getByRole('treegrid')
  await grid.locator('tbody tr', {hasText: '#projet'}).locator('.manyui-expander').click()
  await expect(grid.locator('tbody tr td:first-child')).toHaveText([/#été$/, /#projet$/, /#pwo$/])
  await grid.locator('tbody tr', {hasText: '#été'}).locator('td').first().click()
  await expect(grid.locator('tbody tr td:first-child')).toHaveText([/#été$/, /A$/, /B — Dossier$/, /#projet$/, /#pwo$/])
  await grid.locator('tbody tr', {hasText: 'B — Dossier'}).locator('td').first().click()
  await expect.poll(() => page.evaluate(() => window.opened)).toEqual(['Dossier/B.md'])
  // Enter on the focused row activates it too: the shown tag hides its notes again.
  await grid.locator('tbody tr', {hasText: '#été'}).locator('td').first().click()
  await expect(grid.locator('tbody tr td:first-child')).toHaveText([/#été$/, /#projet$/, /#pwo$/])
  // From the keyboard: Enter on the focused row, and focus stays in the tree for the next key.
  await tags.locator('.manyui-list[data-widget="tags"]').focus()
  await frames(page)
  await page.keyboard.press('Enter')
  await expect(grid.locator('tbody tr td:first-child')).toHaveText([/#été$/, /A$/, /B — Dossier$/, /#projet$/, /#pwo$/])
  await expect.poll(() => page.evaluate(() => Boolean(document.activeElement?.closest('.manyui-list[data-widget="tags"]')))).toBe(true)
  // Enter right after a move waits for the new selection to be drawn, and is not lost.
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect.poll(() => page.evaluate(() => window.opened)).toEqual(['Dossier/B.md', 'A.md'])
})

test('WEB-013 tags in any script and direction stay in the ManyUI panel, each in its own isolate', async ({page}) => {
  const summary = {...SUMMARY, tags: [...SUMMARY.tags, {name: 'مشروع', count: 1}, {name: 'mot\u200fclé', count: 1}]}
  const tags = await mount(page, {summary})
  const grid = tags.getByRole('treegrid')
  await expect(grid.locator('tbody tr')).toHaveCount(4)
  await expect(grid.locator('tbody tr td:first-child bdi[dir="auto"]', {hasText: 'مشروع'})).toHaveCount(1)
  await expect(grid.locator('tbody tr td:first-child', {hasText: /^\s*▸?\s*#mot.*clé$/})).toHaveCount(1)
  expect(await page.evaluate(() => window.warnings.filter(w => w.includes('ManyUI')).length)).toBe(0)
  // Each field is its own isolate: the mark and the Arabic name do not reorder the row.
  const layout = name => grid.locator('tbody tr', {hasText: name}).evaluate(row => {
    const [tag, count] = [...row.querySelectorAll('td')].map(cell => cell.querySelector('bdi'))
    const [a, b] = [tag, count].map(node => node.getBoundingClientRect())
    return {tag: tag.textContent, count: count.textContent, rtl: tag.matches(':dir(rtl)'), before: a.right <= b.left}
  })
  expect(await layout('مشروع')).toEqual({tag: '#مشروع', count: '1', rtl: true, before: true})
  expect(await layout('clé')).toEqual({tag: '#mot\u200fclé', count: '1', rtl: false, before: true})
})

test('WEB-013 a tag the panel builder cannot hold shows the existing panel and says why once', async ({page}) => {
  const summary = {...SUMMARY, tags: [...SUMMARY.tags, {name: 'x'.repeat(9000), count: 1}]}
  const tags = await mount(page, {summary})
  await expect(tags.locator('.ardoisix-vault-name').first()).toBeVisible()
  await expect(tags.locator('.manyui')).toHaveCount(0)
  await expect.poll(() => page.evaluate(() => window.warnings.filter(w => w.includes('ManyUI')).length)).toBe(1)
  expect(await page.evaluate(() => window.warnings.find(w => w.includes('ManyUI')))).toContain('cannot hold')
})

test('WEB-013 a package that does not match its digest shows the existing panel', async ({page}) => {
  await page.route('**/ardoisix-shell/vendor/manyui-web/component.js', route => route.fulfill({contentType: 'text/javascript', body: 'export function mount() {}\n'}))
  const tags = await mount(page)
  await expect(tags.locator('.ardoisix-vault-name')).toHaveText(['#été', '#projet'])
  await expect(tags.locator('.manyui')).toHaveCount(0)
  await expect.poll(() => page.evaluate(() => window.warnings.some(w => w.includes('ManyUI') && w.includes('digest')))).toBe(true)
})

test('WEB-013 a missing package shows the existing panel', async ({page}) => {
  const tags = await mount(page, {base: '/ardoisix-shell/vendor/absent/'})
  await expect(tags.locator('.ardoisix-vault-name')).toHaveText(['#été', '#projet'])
  await expect(tags.locator('.manyui')).toHaveCount(0)
})

test.describe('in the notebook', () => {
  const dist = process.env.PWO_EMBED_DIST
  test.skip(!dist, 'Set PWO_EMBED_DIST to the extracted PWO distribution')

  test('WEB-013 turning the option on in the settings draws the tags panel with ManyUI', async ({page}) => {
    const {basename, join} = await import('node:path')
    await page.route(url => url.pathname === '/embed.js', route => route.fulfill({path: join(dist, 'embed.js')}))
    await page.route('**/assets/*', route => route.fulfill({path: join(dist, 'assets', basename(new URL(route.request().url()).pathname))})
      .catch(() => route.abort()))
    await page.goto('/ardoisix-shell/index.html')
    await page.evaluate(async () => {
      const {mountSharedNotebook} = await import('/ardoisix-shell/ardoisix-shared-shell.mjs')
      const notes = new Map([['A.md', 'Une note #été et #projet.\n'], ['B.md', 'Autre #projet/pwo.\n']])
      const host = {
        documentKinds: ['md'], list: () => [...notes.keys()].map(path => ({path, noteId: path})), listIndexable: () => [...notes.keys()],
        read: path => notes.has(path) ? {kind: 'opened', noteId: path, path, revision: 'r1', source: notes.get(path)} : {kind: 'refused'},
        create: () => ({kind: 'refused'}), write: () => ({kind: 'refused'}),
      }
      await mountSharedNotebook({host, name: 'Essai'})
    })
    await page.locator('summary[aria-label="Panneaux"]').click()
    await page.locator('.browser-panel-picker button', {hasText: 'Mots-clés'}).click()
    const tags = page.locator('section[aria-label="Mots-clés"]')
    await expect(tags.locator('.ardoisix-vault-name')).toHaveText(['#projet', '#été'], {timeout: 10000})
    await page.keyboard.press('ControlOrMeta+,')
    const settings = page.locator('#ardoisix-settings')
    // The tags module has its own page under the core modules, with its settings.
    await settings.locator('nav').getByText('Mots-clés', {exact: true}).click()
    await settings.getByRole('switch', {name: 'Panneaux ManyUI (expérimental)'}).check()
    await page.keyboard.press('Escape')
    await expect(tags.getByRole('treegrid').locator('tbody tr td:first-child')).toHaveText([/#projet$/, /#été$/], {timeout: 10000})
    // The panel keeps its toolbar and status; the document title would repeat the panel's name.
    const panel = page.locator('section.ardoisix-vault-panel[aria-label="Mots-clés"]')
    await expect(panel.locator('.ardoisix-vault-status')).toHaveText('3 mots-clés dans 2 notes')
    await expect(panel.getByRole('searchbox', {name: 'Filtrer les mots-clés'})).toBeVisible()
    // Hidden from view, still read by screen readers.
    expect((await panel.locator('.manyui-title').boundingBox())?.width ?? 0).toBeLessThanOrEqual(1)
    await tags.getByRole('treegrid').locator('tbody tr', {hasText: '#été'}).locator('td').first().click()
    await expect(tags.getByRole('treegrid').locator('tbody tr td:first-child')).toHaveText([/#projet$/, /#été$/, /^\s*A$/])
  })
})
