// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// WEB-020: the notes of the vault edited last, kept in the vault settings, offered by the
// start page and a new tab, and set in the settings.
import {expect, test, type Frame, type Page} from '@playwright/test'
import {routePwoDist} from './pwo-dist.js'

const dist = process.env.PWO_EMBED_DIST
const PASSWORD = 'synthetic-password-R020'

for (const kind of ['clear', 'encrypted'] as const) {
  test(`WEB-020 ${kind === 'clear' ? 'a clear' : 'an encrypted'} vault keeps the notes edited last in its settings, across sessions`, async ({page}) => {
    test.setTimeout(120_000)
    await page.goto('./')
    const result = await page.evaluate(async ({kind, password}) => {
      const {connect} = await import('/src/storage.js')
      const raw = async (id: string) => {
        const db = await new Promise<IDBDatabase>(resolve => {
          const request = indexedDB.open('ardoisix-web-v1')
          request.onsuccess = () => resolve(request.result)
        })
        const table = db.transaction('notebook').objectStore('notebook')
        const all = await new Promise<{keys: IDBValidKey[], values: unknown[]}>(resolve => {
          const keys = table.getAllKeys(), values = table.getAll()
          values.onsuccess = () => resolve({keys: keys.result, values: values.result})
        })
        db.close()
        const index = all.keys.indexOf(id)
        const row = all.values[index] as Record<string, unknown> & {bytes?: Uint8Array}
        const others = all.values.filter((_, i) => i !== index)
        return {keys: Object.keys(row).sort(), row: row.bytes ? new TextDecoder().decode(row.bytes) : JSON.stringify(row),
          metadata: JSON.stringify([others, all.keys, {...localStorage}, {...sessionStorage}])}
      }
      let store = await connect()
      const vault = await store.createVault(`Récents ${kind}`, kind, password)
      const a = await vault.createDocument('Projets/Secret-A7.md', 'Un')
      const b = await vault.create('Secret-B8')
      await vault.write({noteId: a.noteId, baseRevision: a.revision, source: 'Deux'})
      const edited = vault.settings().recentNotes
      await vault.renameNote({noteId: b.noteId, baseRevision: b.revision, name: 'Archives/Secret-C9'})
      const renamed = vault.settings().recentNotes
      const counted = (await vault.saveSettings({recentCount: 10})).kind
      const refused = (await vault.saveSettings({recentCount: 'toutes'})).kind
      store.close()
      store = await connect()
      const reopened = await store.unlock(vault.descriptor.id, password)
      const kept = reopened.settings()
      const stored = await raw(vault.descriptor.id)
      let travelled = null
      if (kind === 'encrypted') {
        const bytes = await reopened.exportEncrypted()
        const copy = await store.importEncrypted(new File([bytes], 'copie.kdbx'), password, 'Copie')
        travelled = copy.settings()
      }
      const cleared = (await reopened.saveSettings({recentNotes: []})).kind
      return {edited, renamed, counted, refused, kept, stored, travelled, cleared, after: reopened.settings()}
    }, {kind, password: PASSWORD})
    expect(result.edited).toEqual(['Projets/Secret-A7.md', 'Secret-B8.md'])
    expect(result.renamed).toEqual(['Projets/Secret-A7.md', 'Archives/Secret-C9.md'])
    expect([result.counted, result.refused]).toEqual(['saved', 'invalid'])
    expect(result.kept).toEqual({recentCount: 10, recentNotes: ['Projets/Secret-A7.md', 'Archives/Secret-C9.md']})
    if (kind === 'encrypted') {
      // WEB-002: the names of the notes stay inside the KDBX file.
      expect(result.stored.keys).toEqual(['bytes', 'generation'])
      expect(result.stored.row).not.toContain('Secret-')
      expect(result.travelled).toEqual(result.kept)
    } else {
      expect(result.stored.keys).toEqual(['generation', 'records', 'settings'])
      expect(result.stored.row).toContain('"recentNotes":["Projets/Secret-A7.md","Archives/Secret-C9.md"]')
    }
    expect(result.stored.metadata).not.toContain('Secret-')
    expect(result.cleared).toBe('saved')
    expect(result.after).toEqual({recentCount: 10, recentNotes: []})
  })
}

test.describe('in the notebook', () => {
  test.skip(!dist, 'Set PWO_EMBED_DIST to the extracted PWO distribution')

  async function mount(page: Page, kind: 'clear' | 'encrypted'): Promise<Frame> {
    await routePwoDist(page, dist!)
    await page.goto('./')
    await page.evaluate(async ({kind, password}) => {
      const {connect} = await import('/src/storage.js')
      const {openSharedWorkspace} = await import('/src/shared-workspace.js')
      const store = await connect()
      const vault = await store.createVault('Récents', kind, password)
      const created = []
      for (const [path, source] of [['Projets/Alpha.md', 'Alpha'], ['Beta.md', 'Beta'], ['Gamma.md', 'Gamma']])
        created.push(await vault.createDocument(path, source))
      // Alpha, saved last, comes first, then Gamma and Beta in the order they were created.
      await vault.write({noteId: created[0].noteId, baseRevision: created[0].revision, source: 'Alpha revu'})
      ;(window as unknown as {recentVault: unknown}).recentVault = vault
      const work = document.createElement('main')
      document.body.replaceChildren(work)
      // As the PWO frame does, the protection of the vault comes with the capabilities.
      await openSharedWorkspace(work, vault, () => {}, async (container: HTMLElement, {host, name, protection}: {host: unknown, name: string, protection: string}) => {
        const frame = document.createElement('iframe')
        frame.style.width = '1100px'
        frame.style.height = '720px'
        const loaded = new Promise(resolve => { frame.onload = resolve })
        frame.src = '/ardoisix-shell/index.html'
        container.append(frame)
        await loaded
        const child = frame.contentWindow as Window & typeof globalThis
        const {mountSharedNotebook} = await child.Function('return import("/ardoisix-shell/ardoisix-shared-shell.mjs")')()
        return mountSharedNotebook({host, name, capabilities: {protection}})
      })
    }, {kind, password: PASSWORD})
    const child = page.frames().find(frame => frame.parentFrame())!
    // The notebook opens the first note; closing it shows the start page.
    await child.getByRole('button', {name: 'Fermer Projets/Alpha.md'}).click()
    await expect(child.locator('.ardoisix-start')).toBeVisible()
    return child
  }

  const stored = (page: Page) => page.evaluate(() => (window as unknown as {recentVault: {settings(): unknown}}).recentVault.settings())
  const startNotes = (child: Frame) => child.locator('.ardoisix-start-recent .ardoisix-start-note')
  const tabNotes = (child: Frame) => child.locator('.note-tabs-options > button')

  async function openSettings(child: Frame, tab: string) {
    await child.evaluate(() => (window as unknown as {ardoisixVault: {openSettings(): void}}).ardoisixVault.openSettings())
    await child.locator('#ardoisix-settings nav').getByText(tab, {exact: true}).click()
  }

  test('WEB-020 the start page and a new tab offer the notes edited last, the latest first', async ({page}) => {
    test.setTimeout(60_000)
    const child = await mount(page, 'clear')
    await expect(child.getByRole('heading', {name: 'Modifiées récemment'})).toBeVisible()
    await expect(startNotes(child)).toHaveText(['AlphaProjets', 'Gamma', 'Beta'])
    await startNotes(child).filter({hasText: 'Beta'}).click()
    const editor = child.locator('#view .doc-editor .ProseMirror')
    await expect(editor).toContainText('Beta')
    await editor.click()
    await child.locator('body').press('End')
    await child.locator('body').pressSequentially(' modifiée')
    await child.locator('body').press('ControlOrMeta+s')
    await expect.poll(async () => ((await stored(page)) as {recentNotes: string[]}).recentNotes)
      .toEqual(['Beta.md', 'Projets/Alpha.md', 'Gamma.md'])
    await child.getByRole('button', {name: 'Ouvrir un onglet'}).click()
    await expect(child.locator('.ardoisix-recent-heading').first()).toHaveText('Modifiées récemment')
    await expect(tabNotes(child)).toHaveText(['Beta.md', 'Projets/Alpha.md', 'Gamma.md'])
    // A filter searches all the notes, without the recent ones first.
    await child.getByLabel('Filtrer les notes').fill('a')
    await expect(child.locator('.ardoisix-recent-heading')).toHaveCount(0)
  })

  test('WEB-020 the settings set how many notes are offered and clear the list, kept in the vault', async ({page}) => {
    test.setTimeout(60_000)
    const child = await mount(page, 'clear')
    await openSettings(child, 'Fichiers et liens')
    const settings = child.locator('#ardoisix-settings')
    const card = settings.locator('.ardoisix-settings-card').filter({has: child.getByRole('heading', {name: /Notes récentes/})})
    await expect(card.locator('h4 small')).toHaveText('Enregistré dans le coffre')
    const count = settings.locator('#ardoisix-setting-recentCount')
    await expect(count).toHaveValue('20')
    await count.selectOption('0')
    await expect(settings.locator('.ardoisix-settings-status')).toHaveText('Enregistré.')
    await expect.poll(() => stored(page)).toMatchObject({recentCount: 0})
    await child.locator('body').press('Escape')
    await child.getByRole('button', {name: 'Ouvrir un onglet'}).click()
    await expect(tabNotes(child)).toHaveCount(3)
    await expect(child.locator('.ardoisix-recent-heading')).toHaveCount(0)
    await child.locator('body').press('Escape')
    await openSettings(child, 'Fichiers et liens')
    await count.selectOption('10')
    await expect.poll(() => stored(page)).toMatchObject({recentCount: 10})
    await settings.getByRole('button', {name: 'Vider la liste des notes récentes'}).click()
    await expect(settings.locator('.ardoisix-settings-status')).toHaveText('La liste des notes récentes est vide.')
    await expect.poll(() => stored(page)).toEqual({recentCount: 10, recentNotes: []})
  })

  test('WEB-020 an encrypted vault offers its recent notes, kept encrypted; the start page hides and shows them', async ({page}) => {
    test.setTimeout(120_000)
    const child = await mount(page, 'encrypted')
    await expect(startNotes(child)).toHaveText(['AlphaProjets', 'Gamma', 'Beta'])
    await child.getByRole('button', {name: 'Masquer les notes modifiées récemment'}).click()
    await expect(child.locator('.ardoisix-start-recent-block')).toBeHidden()
    await expect(child.locator('#status')).toContainText('Paramètres › Interface › Page d’accueil')
    await openSettings(child, 'Interface')
    const show = child.locator('#ardoisix-setting-startRecent')
    await expect(show).not.toBeChecked()
    await show.check()
    await child.locator('nav').getByText('Fichiers et liens', {exact: true}).click()
    const card = child.locator('#ardoisix-settings .ardoisix-settings-card').filter({has: child.getByRole('heading', {name: /Notes récentes/})})
    await expect(card.locator('h4 small')).toHaveText('Enregistré chiffré dans le coffre')
    await child.locator('body').press('Escape')
    await expect(child.locator('.ardoisix-start-recent-block')).toBeVisible()
    await expect(startNotes(child)).toHaveCount(3)
  })
})
