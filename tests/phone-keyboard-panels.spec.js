// SPDX-License-Identifier: AGPL-3.0-or-later
// Phone editing: one bar above the on-screen keyboard and a formatting panel in its place
// (Ardoisix docs/requirements.md, "Experimental desktop notebook"). The keyboard is
// simulated as Android does it, by making the window shorter.
import {expect, test} from '@playwright/test'
import {routePwoDist} from './pwo-dist.js'
import {keyboardHeight, panelHeight} from '../ardoisix-shell/ardoisix-phone-model.mjs'
import {INSERT_TOOLS, KEYBOARD_BAR, PANEL_TOOLS, panelStyles} from '../ardoisix-shell/ardoisix-format-bar-model.mjs'

const dist = process.env.PWO_EMBED_DIST
const PHONE = {width: 390, height: 844}
const KEYBOARD = 344

test('the keyboard height is measured against the tallest window, and small moves are ignored', () => {
  // Android resizes the window: nothing is covered, the window is shorter.
  expect(keyboardHeight({tallest: 844, inner: 500, height: 500, top: 0})).toBe(344)
  // A system that pans the page: the window keeps its height, the visible part shrinks.
  expect(keyboardHeight({tallest: 844, inner: 844, height: 500, top: 0})).toBe(344)
  // The address bar showing or hiding is not a keyboard.
  expect(keyboardHeight({tallest: 781, inner: 754, height: 754, top: 0})).toBe(0)
  expect(panelHeight(344, 844)).toBe(344)
  // No keyboard seen yet: about 40% of the visible part.
  expect(panelHeight(0, 844)).toBe(338)
})

test('the bar holds the seven entries, the panel the formatting tools and the styles offered', () => {
  expect(KEYBOARD_BAR.map(entry => entry.id)).toEqual(['insert', 'commands', 'wikilink', 'undo', 'redo', 'format', 'close'])
  expect(KEYBOARD_BAR.map(entry => entry.label)).toEqual(['Insérer', 'Commandes', 'Lien vers une note', 'Annuler', 'Rétablir',
    'Mise en forme', 'Fermer le clavier'])
  expect(INSERT_TOOLS).toEqual(['image', 'drawing', 'table', 'equation', 'diagram', 'rule'])
  expect(PANEL_TOOLS).toEqual(['bold', 'italic', 'underline', 'strike', 'code', 'clear', 'bullets', 'numbering', 'outdent', 'indent'])
  expect(panelStyles(['normal', 'h1', 'h2', 'h3', 'h4', 'quote', 'code', 'named:x'])).toEqual(['normal', 'h1', 'h2', 'h3', 'h4'])
  expect(panelStyles(['normal', 'h1', 'h5', 'h6'])).toEqual(['normal', 'h1', 'h5'])
})

test.describe('in the notebook', () => {
  test.skip(!dist, 'Set PWO_EMBED_DIST to the extracted PWO distribution to exercise its visual editor')
  test.use({viewport: PHONE, hasTouch: true})

  async function open(page) {
    await routePwoDist(page, dist)
    await page.goto('/ardoisix-shell/index.html')
    await page.evaluate(async () => {
      const {mountSharedNotebook} = await import('/ardoisix-shell/ardoisix-shared-shell.mjs')
      const notes = new Map([['Essai.md', 'Un mot fort ici.\n\nSecond paragraphe.\n'], ['Autre.md', 'Autre note.\n']])
      const host = {
        documentKinds: ['md'], list: () => [...notes.keys()].map(path => ({path, noteId: path})),
        read: path => notes.has(path) ? {kind: 'opened', noteId: path, path, revision: 'r1', source: notes.get(path)} : {kind: 'refused'},
        create: () => ({kind: 'refused'}),
        write: ({noteId, source}) => { notes.set(noteId, source); return {kind: 'saved', revision: 'r2'} },
      }
      await mountSharedNotebook({host, name: 'Essai'})
      await window.ardoisixShell.open('Essai.md')
    })
    const editor = page.locator('#view .ProseMirror')
    await expect(editor.locator('p').first()).toHaveText('Un mot fort ici.')
    return editor
  }
  /** Select `text` in the first paragraph, as a long press would. */
  const select = (editor, from, to) => editor.evaluate((dom, [from, to]) => {
    const text = dom.querySelector('p').firstChild
    dom.focus()
    getSelection().setBaseAndExtent(text, from, text, to)
  }, [from, to])
  const caret = editor => editor.evaluate(dom => {
    const range = getSelection().getRangeAt(0)
    return {focused: document.activeElement === dom, text: range.toString(), offset: range.startOffset, inputMode: dom.getAttribute('inputmode')}
  })
  const showKeyboard = page => page.setViewportSize({width: PHONE.width, height: PHONE.height - KEYBOARD})
  const hideKeyboard = page => page.setViewportSize(PHONE)
  const bar = page => page.getByRole('toolbar', {name: 'Saisie sur téléphone'})
  const panel = page => page.getByRole('group', {name: 'Mise en forme'})

  test('one bar above the keyboard, with targets of at least 44 pixels and no sideways scrolling', async ({page}) => {
    const editor = await open(page)
    await editor.locator('p').first().tap()
    await showKeyboard(page)
    await expect(bar(page)).toBeVisible()
    await expect(page.locator('.ardoisix-format-bar')).toBeHidden()
    const names = ['Insérer', 'Commandes', 'Lien vers une note', 'Annuler', 'Rétablir', 'Mise en forme', 'Fermer le clavier']
    for (const name of names) {
      const box = await bar(page).getByRole('button', {name, exact: true}).boundingBox()
      expect(box.height, name).toBeGreaterThanOrEqual(44)
      expect(box.width, name).toBeGreaterThanOrEqual(44)
    }
    expect(await bar(page).evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true)
    // Just above the keyboard: at the bottom of the shorter window.
    const box = await bar(page).boundingBox()
    expect(Math.round(box.y + box.height)).toBe(PHONE.height - KEYBOARD)
    // No keyboard, no bar.
    await hideKeyboard(page)
    await expect(bar(page)).toBeHidden()
  })

  test('Mise en forme shows the panel in place of the keyboard, keeping the selection', async ({page}) => {
    const editor = await open(page)
    await editor.locator('p').first().tap()
    await showKeyboard(page)
    await select(editor, 3, 6)
    await bar(page).getByRole('button', {name: 'Mise en forme', exact: true}).tap()
    // The keyboard is hidden without leaving the note: the caret and selection stay.
    expect(await caret(editor)).toEqual({focused: true, text: 'mot', offset: 3, inputMode: 'none'})
    await hideKeyboard(page)
    await expect(panel(page)).toBeVisible()
    const box = await panel(page).boundingBox()
    expect(Math.round(box.height)).toBe(KEYBOARD)
    expect(Math.round(box.y + box.height)).toBe(PHONE.height)
    await expect(bar(page)).toBeVisible()
    expect(Math.round((await bar(page).boundingBox()).y + (await bar(page).boundingBox()).height)).toBe(PHONE.height - KEYBOARD)
    // The button now brings the keyboard back.
    await expect(bar(page).getByRole('button', {name: 'Clavier', exact: true})).toHaveAttribute('aria-pressed', 'true')
  })

  test('tools apply to the selection or at the caret, keep the panel open and show what is in force', async ({page}) => {
    const editor = await open(page)
    await editor.locator('p').first().tap()
    await showKeyboard(page)
    await select(editor, 3, 6)
    await bar(page).getByRole('button', {name: 'Mise en forme', exact: true}).tap()
    await hideKeyboard(page)
    const tool = name => panel(page).getByRole('button', {name, exact: true})
    await expect(tool('Gras')).toHaveAttribute('aria-pressed', 'false')
    await tool('Gras').tap()
    await expect(editor.locator('p').first().locator('strong')).toHaveText('mot')
    await expect(tool('Gras')).toHaveAttribute('aria-pressed', 'true')
    await expect(panel(page)).toBeVisible()
    expect(await caret(editor)).toMatchObject({focused: true, inputMode: 'none'})
    await expect(tool('Corps')).toHaveAttribute('aria-pressed', 'true')
    await tool('Titre 1').tap()
    await expect(editor.locator('h1')).toHaveText('Un mot fort ici.')
    await expect(tool('Titre 1')).toHaveAttribute('aria-pressed', 'true')
    await expect(tool('Corps')).toHaveAttribute('aria-pressed', 'false')
    for (const name of ['Italique', 'Souligné', 'Barré', 'Code en ligne', 'Effacer la mise en forme', 'Liste à puces',
      'Liste numérotée', 'Diminuer le retrait', 'Augmenter le retrait']) await expect(tool(name), name).toBeVisible()
    await expect(panel(page)).toBeVisible()
    // Clearing shows a struck T, not the keyboard's backspace, and removes the bold.
    await expect(tool('Effacer la mise en forme')).toHaveText('T\u0338')
    await tool('Effacer la mise en forme').tap()
    await expect(tool('Gras')).toHaveAttribute('aria-pressed', 'false')
  })

  test('Clavier, or touching the text, closes the panel and brings the keyboard back', async ({page}) => {
    const editor = await open(page)
    await editor.locator('p').first().tap()
    await showKeyboard(page)
    await select(editor, 3, 6)
    const format = page.locator('.ardoisix-key-format')
    await format.tap()
    await hideKeyboard(page)
    await expect(panel(page)).toBeVisible()
    await format.tap()
    await expect(panel(page)).toBeHidden()
    expect(await caret(editor)).toEqual({focused: true, text: 'mot', offset: 3, inputMode: 'text'})
    await expect(format).toHaveAttribute('aria-label', 'Mise en forme')
    await expect(format).toHaveAttribute('aria-pressed', 'false')
    // Touching the note text closes the panel too; the keyboard comes back where touched.
    await showKeyboard(page)
    await format.tap()
    await hideKeyboard(page)
    await expect(panel(page)).toBeVisible()
    await editor.locator('p').nth(1).tap()
    await expect(panel(page)).toBeHidden()
    expect(await caret(editor)).toMatchObject({focused: true, inputMode: 'text'})
  })

  test('Android back closes the panel first, keeping the keyboard hidden and the caret', async ({page}) => {
    const editor = await open(page)
    await editor.locator('p').first().tap()
    await showKeyboard(page)
    await select(editor, 3, 6)
    const before = await page.evaluate(() => history.length)
    await bar(page).getByRole('button', {name: 'Mise en forme', exact: true}).tap()
    await hideKeyboard(page)
    await page.evaluate(() => history.back())
    await expect(panel(page)).toBeHidden()
    expect(await caret(editor)).toEqual({focused: true, text: 'mot', offset: 3, inputMode: 'none'})
    await expect(editor.locator('p').first()).toHaveText('Un mot fort ici.')
    // Closing it another way leaves no step behind for the back button.
    await showKeyboard(page)
    await bar(page).getByRole('button', {name: 'Mise en forme', exact: true}).tap()
    await expect(panel(page)).toBeVisible()
    await bar(page).locator('.ardoisix-key-format').tap()
    await expect(panel(page)).toBeHidden()
    await expect.poll(() => page.evaluate(() => history.state?.ardoisixPanel ?? null)).toBe(null)
    expect(await page.evaluate(() => history.length)).toBeLessThanOrEqual(before + 1)
  })

  test('a host closes the panel for its own back button, keeping the keyboard hidden and the history balanced', async ({page}) => {
    const editor = await open(page)
    const close = () => page.evaluate(async () => (await import('/ardoisix-shell/ardoisix-format-bar.js')).closeFormatPanel())
    expect(await close()).toBe(false)
    await editor.locator('p').first().tap()
    await showKeyboard(page)
    await select(editor, 3, 6)
    await bar(page).getByRole('button', {name: 'Mise en forme', exact: true}).tap()
    await expect(panel(page)).toBeVisible()
    expect(await close()).toBe(true)
    await expect(panel(page)).toBeHidden()
    expect(await caret(editor)).toEqual({focused: true, text: 'mot', offset: 3, inputMode: 'none'})
    await expect.poll(() => page.evaluate(() => history.state?.ardoisixPanel ?? null)).toBe(null)
    expect(await close()).toBe(false)
  })

  test('Fermer le clavier hides the keyboard and the panel and keeps the caret', async ({page}) => {
    const editor = await open(page)
    await editor.locator('p').first().tap()
    await showKeyboard(page)
    await select(editor, 3, 6)
    await bar(page).getByRole('button', {name: 'Mise en forme', exact: true}).tap()
    await bar(page).getByRole('button', {name: 'Fermer le clavier', exact: true}).tap()
    await expect(panel(page)).toBeHidden()
    expect(await caret(editor)).toEqual({focused: true, text: 'mot', offset: 3, inputMode: 'none'})
    // Without the panel, the bar goes once the keyboard has gone.
    await hideKeyboard(page)
    await expect(bar(page)).toBeHidden()
    // Touching the text again lets the keyboard show.
    await editor.locator('p').nth(1).tap()
    expect(await caret(editor)).toMatchObject({focused: true, inputMode: 'text'})
  })

  test('if the keyboard stays, the panel shows above it', async ({page}) => {
    const editor = await open(page)
    await editor.locator('p').first().tap()
    await showKeyboard(page)
    await bar(page).getByRole('button', {name: 'Mise en forme', exact: true}).tap()
    // The window stays short: the keyboard did not hide.
    const box = await panel(page).boundingBox()
    expect(Math.round(box.y + box.height)).toBe(PHONE.height - KEYBOARD)
    expect(box.y).toBeGreaterThanOrEqual(0)
  })

  test('Insérer lists the insertion tools of the host, Lien vers une note links, Annuler and Rétablir undo', async ({page}) => {
    const editor = await open(page)
    await editor.locator('p').first().tap()
    await showKeyboard(page)
    await bar(page).getByRole('button', {name: 'Insérer', exact: true}).tap()
    const menu = page.getByRole('menu', {name: 'Insérer'})
    await expect(menu).toBeVisible()
    const items = await menu.getByRole('menuitem').allTextContents()
    expect(items).toEqual(expect.arrayContaining(['Insérer une image', 'Croquis à main levée', 'Tableau', 'Équation']))
    expect(await caret(editor)).toMatchObject({focused: true})
    await page.keyboard.press('Escape')
    await expect(menu).toBeHidden()
    // A link to a note from the selected text.
    await select(editor, 3, 6)
    await bar(page).getByRole('button', {name: 'Lien vers une note', exact: true}).tap()
    await expect(editor.locator('p').first().locator('a')).toHaveText('mot')
    await bar(page).getByRole('button', {name: 'Annuler', exact: true}).tap()
    await expect(editor.locator('p').first().locator('a')).toHaveCount(0)
    await bar(page).getByRole('button', {name: 'Rétablir', exact: true}).tap()
    await expect(editor.locator('p').first().locator('a')).toHaveText('mot')
    // Commandes opens the host's command palette.
    await bar(page).getByRole('button', {name: 'Commandes', exact: true}).tap()
    await expect(page.getByRole('listbox', {name: 'Palette de commandes'})).toBeVisible()
  })
})
