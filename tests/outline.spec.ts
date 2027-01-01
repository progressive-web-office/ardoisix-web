// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// WEB-022: the outline of the open note docked in the browser notebook.
import {expect, test, type Page} from '@playwright/test'
import {routePwoDist} from './pwo-dist.js'

const dist = process.env.PWO_EMBED_DIST
test.skip(!dist, 'Set PWO_EMBED_DIST to the extracted PWO distribution')

const filler = (word: string) => Array.from({length: 40}, (_, i) => `${word} ${i + 1}.`).join('\n\n')
const NOTES: [string, string][] = [
  ['Plan.md', `---\ntype: cours\n---\n## Premiers pas\n\nTexte.\n\n### Détail\n\n${filler('Ligne')}\n\n\`\`\`md\n# Pas un titre\n\`\`\`\n\n## Fin\n\n${filler('Après')}\n`],
  ['Vide.md', 'Aucun titre ici.\n'],
]

async function mount(page: Page) {
  await routePwoDist(page, dist!)
  await page.goto('/ardoisix-shell/index.html')
  await page.evaluate(async ({entries}) => {
    const {mountSharedNotebook} = await import('/ardoisix-shell/ardoisix-shared-shell.mjs')
    const notes = new Map(entries.map(([path, source]) => [path, {source, revision: 1}]))
    const opened = (path: string) => ({kind: 'opened', noteId: path, path, revision: `r${notes.get(path)!.revision}`, source: notes.get(path)!.source})
    const host = {
      documentKinds: ['md'],
      list: () => [...notes.keys()].map(path => ({path, noteId: path})), listIndexable: () => [...notes.keys()],
      read: (path: string) => notes.has(path) ? opened(path) : {kind: 'refused'},
      create: () => ({kind: 'refused'}),
      write: () => ({kind: 'refused'}),
    }
    await mountSharedNotebook({host, name: 'Essai'})
  }, {entries: NOTES})
}

const open = (page: Page, path: string) =>
  page.evaluate(path => (globalThis as unknown as {ardoisixShell: {open(path: string): Promise<unknown>}}).ardoisixShell.open(path), path)

async function showOutline(page: Page) {
  await page.locator('summary[aria-label="Panneaux"]').click()
  await page.locator('.browser-panel-picker button', {hasText: 'Plan de la note'}).click()
  const panel = page.locator('#ardoisix-outline')
  await expect(panel).toBeVisible()
  return panel
}

test('WEB-022 the outline is docked behind the incoming links and lists the headings of the open note by level', async ({page}) => {
  await mount(page)
  const tablist = page.getByRole('tablist').filter({has: page.getByRole('tab', {name: 'Liens entrants'})})
  await expect(tablist.getByRole('tab', {name: 'Plan de la note'})).toHaveCount(1)
  const panel = await showOutline(page)
  await expect(tablist.getByRole('tab', {name: 'Plan de la note'})).toHaveAttribute('aria-selected', 'true')
  // The notebook opens its first note.
  await open(page, 'Plan.md')
  const headings = panel.getByRole('button')
  await expect(headings).toHaveText(['Premiers pas', 'Détail', 'Fin'])
  expect(await panel.locator('li').evaluateAll(items => items.map(item => (item as HTMLElement).dataset.level))).toEqual(['2', '3', '2'])
  expect(await headings.evaluateAll(buttons => buttons.map(button => (button as HTMLElement).style.paddingInlineStart)))
    .toEqual(['0.5rem', '1.4rem', '0.5rem'])
  await expect(panel.locator('.ardoisix-panel-empty')).toBeHidden()
  await open(page, 'Vide.md')
  await expect(headings).toHaveCount(0)
  await expect(panel.locator('.ardoisix-panel-empty')).toHaveText('Aucun titre dans cette note.')
  // Once every tab is closed no note is shown.
  for (const path of ['Vide.md', 'Plan.md']) await page.getByRole('button', {name: `Fermer ${path}`, exact: true}).click()
  await expect(page.locator('#view .note-pane')).toHaveCount(0)
  await expect(panel.locator('.ardoisix-panel-empty')).toHaveText('Aucune note ouverte.')
})

test('WEB-022 selecting a heading scrolls the note to it, in visual and reading modes', async ({page}) => {
  await mount(page)
  await open(page, 'Plan.md')
  const panel = await showOutline(page)
  const end = page.locator('#view .ProseMirror h2', {hasText: 'Fin'})
  await expect(end).not.toBeInViewport()
  await panel.getByRole('button', {name: 'Fin'}).click()
  await expect(end).toBeInViewport()
  await page.locator('#note-modes [data-mode=reading]').click()
  const reading = page.locator('#view .note-reading')
  await expect(reading.locator('h2', {hasText: 'Fin'})).toBeVisible()
  await expect(panel.getByRole('button')).toHaveText(['Premiers pas', 'Détail', 'Fin'])
  await reading.evaluate(node => node.closest('.note-pane')!.scrollTo(0, 0))
  await expect(reading.locator('h2', {hasText: 'Fin'})).not.toBeInViewport()
  await panel.getByRole('button', {name: 'Fin'}).click()
  await expect(reading.locator('h2', {hasText: 'Fin'})).toBeInViewport()
})

test('WEB-022 in Markdown mode the outline follows the typing and a heading puts the caret on its line', async ({page}) => {
  await mount(page)
  await open(page, 'Plan.md')
  const panel = await showOutline(page)
  await page.locator('#note-modes [data-mode=code]').click()
  const source = page.locator('#view textarea.note-source')
  await expect(source).toBeVisible()
  await expect(panel.getByRole('button')).toHaveText(['Premiers pas', 'Détail', 'Fin'])
  await source.press('ControlOrMeta+End')
  await source.pressSequentially('\n#### Ajouté ##')
  await expect(panel.getByRole('button')).toHaveText(['Premiers pas', 'Détail', 'Fin', 'Ajouté'])
  await panel.getByRole('button', {name: 'Fin'}).click()
  await expect(source).toBeFocused()
  const caret = await source.evaluate(node => {
    const area = node as HTMLTextAreaElement
    return {start: area.selectionStart, end: area.selectionEnd, line: area.value.slice(area.selectionStart).split('\n')[0], top: area.scrollTop}
  })
  expect(caret.line).toBe('## Fin')
  expect(caret.end).toBe(caret.start)
  expect(caret.top).toBeGreaterThan(0)
})

test('WEB-022 the outline follows an edit in the visual editor and keeps the focus of a heading', async ({page}) => {
  await mount(page)
  await open(page, 'Plan.md')
  const panel = await showOutline(page)
  await expect(panel.getByRole('button')).toHaveText(['Premiers pas', 'Détail', 'Fin'])
  const detail = page.locator('#view .ProseMirror h3', {hasText: 'Détail'})
  await detail.click()
  await page.keyboard.press('End')
  await page.keyboard.type(' précis')
  await expect(panel.getByRole('button')).toHaveText(['Premiers pas', 'Détail précis', 'Fin'])
  await panel.getByRole('button', {name: 'Premiers pas'}).focus()
  await page.waitForTimeout(400)
  await expect(panel.getByRole('button', {name: 'Premiers pas'})).toBeFocused()
})
