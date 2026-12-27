// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// WEB-018: inserting a template into the open note, and the template of new notes.
import {expect, test, type Page} from '@playwright/test'
import {routePwoDist} from './pwo-dist.js'

const dist = process.env.PWO_EMBED_DIST
test.skip(!dist, 'Set PWO_EMBED_DIST to the extracted PWO distribution')

const MEETING = '---\ntype: réunion\n---\n## {{title}}\n\n- Ordre du jour\n'

async function mount(page: Page) {
  await routePwoDist(page, dist!)
  await page.goto('/ardoisix-shell/index.html')
  await page.evaluate(async ({meeting}) => {
    const {mountSharedNotebook} = await import('/ardoisix-shell/ardoisix-shared-shell.mjs')
    const notes = new Map([['Modèles/Réunion.md', {source: meeting, revision: 1}], ['Plan.md', {source: 'Texte.\n', revision: 1}]])
    ;(window as unknown as {notes: typeof notes}).notes = notes
    const opened = (path: string) => ({kind: 'opened', noteId: path, path, revision: `r${notes.get(path)!.revision}`, source: notes.get(path)!.source})
    const host = {
      documentKinds: ['md'],
      list: () => [...notes.keys()].map(path => ({path, noteId: path})), listIndexable: () => [...notes.keys()],
      read: (path: string) => notes.has(path) ? opened(path) : {kind: 'refused'},
      create: (title: string) => {
        const path = `${title}.md`
        if (notes.has(path)) return {kind: 'exists', path}
        notes.set(path, {source: '', revision: 1})
        return {kind: 'created', noteId: path, path, revision: 'r1'}
      },
      write: ({noteId, baseRevision, source}: {noteId: string, baseRevision: string, source: string}) => {
        const note = notes.get(noteId)
        if (!note || `r${note.revision}` !== baseRevision) return {kind: 'conflict'}
        note.source = source
        note.revision++
        return {kind: 'saved', noteId, revision: `r${note.revision}`}
      },
    }
    await mountSharedNotebook({host, name: 'Essai'})
    await (globalThis as unknown as {ardoisixShell: {open(path: string): Promise<unknown>}}).ardoisixShell.open('Plan.md')
  }, {meeting: MEETING})
}

const sourceOf = (page: Page, path: string) =>
  page.evaluate(path => (window as unknown as {notes: Map<string, {source: string}>}).notes.get(path)?.source, path)

async function chooseTemplate(page: Page, name: RegExp) {
  const dialog = page.getByRole('dialog', {name: 'Insérer un modèle'})
  await expect(dialog).toBeVisible()
  await dialog.getByRole('combobox', {name: 'Rechercher une note'}).fill('Réunion')
  await dialog.getByRole('option', {name}).click()
  await expect(dialog).toBeHidden()
}

test('WEB-018 the note menu inserts a template at the caret, its fields filled and its properties added', async ({page}) => {
  await mount(page)
  const editor = page.locator('#view .doc-editor .ProseMirror')
  await expect(editor).toContainText('Texte.')
  await editor.click()
  await page.keyboard.press('ControlOrMeta+End')
  await page.locator('.ardoisix-note-more').click()
  await page.getByRole('menuitem', {name: 'Insérer un modèle…'}).click()
  await chooseTemplate(page, /Réunion/)
  await expect(editor.locator('h2')).toHaveText('Plan')
  await expect(editor).toContainText('Ordre du jour')
  await expect(page.getByRole('combobox', {name: 'type', exact: true})).toHaveValue('réunion')
  await page.keyboard.press('ControlOrMeta+s')
  await expect.poll(() => sourceOf(page, 'Plan.md')).toMatch(/^---\ntype: réunion\n---\n[\s\S]*Texte\.[\s\S]*## Plan\n\n- Ordre du jour/)
  expect(await sourceOf(page, 'Modèles/Réunion.md')).toBe(MEETING)
})

test('WEB-018 the ribbon and the palette offer the template; cancelling leaves the note unchanged', async ({page}) => {
  await mount(page)
  await expect(page.locator('#view .doc-editor .ProseMirror')).toContainText('Texte.')
  await page.getByRole('button', {name: 'Insérer un modèle dans la note'}).click()
  const dialog = page.getByRole('dialog', {name: 'Insérer un modèle'})
  await expect(dialog).toBeVisible()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(page.locator('#view .doc-editor .ProseMirror')).toHaveText('Texte.')
  await page.keyboard.press('ControlOrMeta+p')
  await page.getByRole('combobox').last().fill('modèle')
  await page.getByRole('option', {name: /Insérer un modèle/}).click()
  await expect(dialog).toBeVisible()
})

test('WEB-018 with a template of new notes chosen in the settings, a new note starts from it', async ({page}) => {
  await mount(page)
  await expect(page.locator('#view .doc-editor .ProseMirror')).toContainText('Texte.')
  await page.keyboard.press('ControlOrMeta+,')
  const settings = page.locator('#ardoisix-settings')
  await settings.locator('nav').getByText('Fichiers et liens', {exact: true}).click()
  await settings.getByRole('button', {name: 'Modèle des nouvelles notes', exact: true}).click()
  await settings.getByRole('combobox', {name: 'Rechercher une note'}).fill('Réunion')
  await settings.getByRole('option', {name: /Réunion/}).click()
  await expect(settings.locator('.ardoisix-settings-status')).toHaveText('Enregistré.')
  await page.keyboard.press('Escape')
  await page.locator('#new').click()
  await page.locator('#new-title').fill('Idée')
  await page.locator('#create-note').click()
  await expect.poll(() => sourceOf(page, 'Idée.md')).toBe('---\ntype: réunion\n---\n## Idée\n\n- Ordre du jour\n')
})
