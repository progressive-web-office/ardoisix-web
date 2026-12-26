// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// WEB-017: linked InkML drawings shown by the shared InkCommons preview.
import {expect, test, type Page} from '@playwright/test'

/** Mounts a reading view holding a link to a vault drawing, with a synthetic host and shell. */
async function mount(page: Page, source: string) {
  await page.goto('./')
  await page.evaluate(async source => {
    const w = window as unknown as {calls: unknown[][], said: string[], ardoisixShell: unknown}
    w.calls = []
    w.said = []
    w.ardoisixShell = {
      idOf: (path: string) => path === 'Dessins/Trait.inkml' ? 'drawing-1' : null,
      current: () => 'A.md',
      open: async (path: string) => { w.calls.push(['open', path]); return true },
      run: async (...args: unknown[]) => { w.calls.push(['run', ...args]); return {ok: true} },
    }
    const host = {read: async (id: string) => ({kind: 'opened', noteId: id, source, revision: 'r1'})}
    const embed = {drawingFormat: () => 'inkml', drawingSvg: async () => null}
    const {createBrowserNoteMedia} = await import('/ardoisix-shell/browser-note-media.mjs')
    const media = createBrowserNoteMedia(embed, host, () => true, (text: string) => w.said.push(text))
    const root = document.createElement('article')
    root.id = 'view'
    root.innerHTML = '<p><a href="Dessins/Trait.inkml">Croquis</a></p>'
    document.body.append(root)
    media.hooks.readerRendered(root, 'A.md')
  }, source)
}

test('WEB-017 a linked InkML drawing is shown by InkCommons with the replay bar and the drawing actions of the desktop application', async ({page}) => {
  const ink = '<ink xmlns="http://www.w3.org/2003/InkML"><trace>10 10, 40 40, 80 20</trace><trace>20 60, 60 70, 90 65</trace></ink>'
  await mount(page, ink)
  const widget = page.locator('#view .ardoisix-linked-drawing .inkcommons-widget.ardoisix-inkcommons')
  await expect(widget).toBeVisible()
  await expect(widget.locator('.inkcommons-picture svg path')).toHaveCount(2)
  await expect(page.getByRole('button', {name: 'Lire le tracé'})).toBeVisible()
  await expect(page.getByRole('slider', {name: 'Position du tracé'})).toBeVisible()
  await expect(widget.locator('.inkcommons-replay-time')).toHaveText(/^\d+\.\d \/ \d+\.\d s$/)
  await expect(page.locator('#view .ardoisix-linked-drawing')).toHaveAttribute('data-hide-label', '')
  // The reading view offers no removal; editing opens the drawing's own editor.
  await widget.locator('summary[aria-label="Actions du dessin"]').click()
  const menu = widget.locator('.ardoisix-inkcommons-menu')
  await expect(menu.getByRole('menuitem')).toHaveText(['Modifier le tracé', 'Ouvrir', 'Copier l’adresse'])
  await menu.getByRole('menuitem', {name: 'Ouvrir', exact: true}).click()
  await expect(menu).toBeHidden()
  expect(await page.evaluate(() => (window as unknown as {calls: unknown[][]}).calls)).toEqual([['open', 'Dessins/Trait.inkml']])
})

test('WEB-017 a drawing InkCommons cannot show keeps the previous preview', async ({page}) => {
  await mount(page, '<svg xmlns="http://www.w3.org/2000/svg"/>')
  await expect(page.locator('#view .ardoisix-linked-drawing')).toContainText('Aperçu indisponible.')
  await expect(page.locator('#view .inkcommons-widget')).toHaveCount(0)
})
