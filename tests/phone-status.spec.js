import {expect, test} from '@playwright/test'

test.use({viewport: {width: 390, height: 844}, hasTouch: true})

test('word counts update the phone menu without repeating a dismissed notice', async ({page}) => {
  await page.goto('/ardoisix-shell/index.html')
  await page.evaluate(async () => {
    const {mountPhone} = await import('/ardoisix-shell/ardoisix-phone.js')
    const ribbon = document.createElement('nav')
    ribbon.className = 'ardoisix-ribbon'
    document.getElementById('notebook').prepend(ribbon)
    mountPhone()
  })
  const status = page.locator('#status')
  const words = page.locator('#words')
  const notice = page.locator('.ardoisix-phone-toast')
  const menu = page.locator('.ardoisix-phone-menu-button')
  const info = page.locator('.ardoisix-phone-info')
  const failure = 'Échec de la sauvegarde'
  const setText = (locator, text) => locator.evaluate((node, value) => { node.textContent = value }, text)

  await setText(status, failure)
  await expect(notice).toHaveText(failure)
  await notice.tap()
  await expect(notice).toBeHidden()

  // Sample after the observer fires. A retrying visibility assertion could wait
  // for an erroneously reopened notice to expire and still pass.
  const reopened = () => notice.evaluate(node => node.classList.contains('ardoisix-phone-toast-shown'))
  await setText(words, '12 mots')
  expect(await reopened()).toBe(false)
  await menu.tap()
  await expect(info).toHaveText(failure + ' · 12 mots')
  await setText(words, '13 mots')
  await expect(info).toHaveText(failure + ' · 13 mots')
  expect(await reopened()).toBe(false)

  await page.keyboard.press('Escape')
  await setText(status, 'Enregistré dans le coffre')
  await expect(notice).toBeHidden()
  await setText(status, failure)
  await expect(notice).toBeVisible()
  await expect(notice).toHaveText(failure)
})
