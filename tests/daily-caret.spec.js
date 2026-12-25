import {expect, test} from '@playwright/test'
import {routePwoDist} from './pwo-dist.js'

const dist = process.env.PWO_EMBED_DIST
test.skip(!dist, 'Set PWO_EMBED_DIST to the extracted PWO distribution to exercise its visual editor')

async function mountNotebook(page, mount = 'web') {
  await routePwoDist(page, dist)
  await page.goto('/ardoisix-shell/index.html')
  await page.evaluate(async mount => {
    const {mountSharedNotebook} = await import('/ardoisix-shell/ardoisix-shared-shell.mjs')
    const notes = new Map()
    const host = {
      documentKinds: ['md'],
      list: () => [...notes.keys()].map(path => ({path, noteId: path})),
      read: path => notes.has(path)
        ? {kind: 'opened', noteId: path, revision: 'r1', source: notes.get(path)}
        : {kind: 'refused'},
      createDocument(path, source) {
        if (notes.has(path)) return {kind: 'exists'}
        notes.set(path, source)
        return {kind: 'created', noteId: path, path, revision: 'r1'}
      },
      create: () => ({kind: 'refused'}),
      write: () => ({kind: 'refused'})
    }
    if (mount === 'native') {
      const {enhanceEditor} = await import('/ardoisix-shell/ardoisix-code.js')
      const {mountCalendar} = await import('/ardoisix-shell/ardoisix-calendar.js')
      const {mountNotebook} = await import('/ardoisix-shell/shell.js')
      window.ardoisixVault = {name: 'Caret fixture', editorMounted: enhanceEditor}
      await mountNotebook(host)
      document.body.append(mountCalendar({shell: window.ardoisixShell}).element)
    } else {
      await mountSharedNotebook({host, name: 'Caret fixture'})
    }
  }, mount)
}

test('the calendar of the notebook has the styles of the pinned PWO distribution', async ({page}) => {
  await mountNotebook(page)
  // The PWO assembler links its own stylesheets in place of the page's ../assets links.
  await expect(page.locator('.ardoisix-calendar .daily-grid').first()).toHaveCSS('display', 'grid')
})

for (const mount of ['web', 'native']) {
  test(`type below the newly created heading with the ${mount} editor mount hook`, async ({page}) => {
    await mountNotebook(page, mount)
    await page.locator('.daily-calendar .daily-day.today').evaluate(button => button.click())
    const editor = page.locator('#view .ProseMirror')
    await expect(editor.locator('h1')).toBeVisible()
    await expect(editor).toBeFocused()
    await page.keyboard.type('First item')
    await expect(editor.locator('h1 + p')).toHaveText('First item')
    await expect(editor.locator('h1')).not.toContainText('First item')
  })
}

test('opening a concurrently created daily note preserves its content', async ({page}) => {
  await mountNotebook(page)
  const path = await page.evaluate(async () => {
    const {openStartDocument} = await import('/ardoisix-shell/ardoisix-start-documents.mjs')
    const shell = window.ardoisixShell
    const original = shell.host.createDocument
    shell.host.createDocument = path => {
      original(path, '# Existing heading')
      return {kind: 'exists'}
    }
    return openStartDocument(shell, 'dailyNote')
  })
  const editor = page.locator('#view .ProseMirror')
  await expect(editor.locator('h1')).toHaveText('Existing heading')
  await expect(editor.locator('p')).toHaveCount(0)
  expect(await page.evaluate(() => window.ardoisixShell.current())).toBe(path)
})

test('a refused open cannot move the caret on a later visit to the same note', async ({page}) => {
  await mountNotebook(page)
  await page.evaluate(async () => {
    const {openStartDocument} = await import('/ardoisix-shell/ardoisix-start-documents.mjs')
    const shell = window.ardoisixShell
    const refused = {...shell, open: async () => false}
    try {
      await openStartDocument(refused, 'dailyNote', {template: '# Saved heading'})
      throw new Error('Expected the open to be refused')
    } catch (error) {
      if (error.message !== 'Document opening refused') throw error
    }
    await shell.open(shell.notes()[0])
  })
  const editor = page.locator('#view .ProseMirror')
  await expect(editor.locator('h1')).toHaveText('Saved heading')
  await expect(editor.locator('p')).toHaveCount(0)
})

test('typing after a filled daily template preserves the last block', async ({page}) => {
  await mountNotebook(page)
  await page.evaluate(async () => {
    const {openStartDocument} = await import('/ardoisix-shell/ardoisix-start-documents.mjs')
    await openStartDocument(window.ardoisixShell, 'dailyNote', {template: '# Plan\n\nScheduled item'})
  })
  const editor = page.locator('#view .ProseMirror')
  await expect(editor).toBeFocused()
  await page.keyboard.type('Next item')
  await expect(editor.locator('h1 + p')).toHaveText('Scheduled item')
  await expect(editor.locator('h1 + p + p')).toHaveText('Next item')
})
