import { expect, test } from '@playwright/test'

const user = page => page.locator('form.aw-login input[autocomplete="username"]')
const key = page => page.getByLabel('Mot de passe', {exact:true})
const uuid = '[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}'

test('WEB-007 store two distinct vault credentials and unlock the autofilled vault', async ({page, browser}) => {
  await page.addInitScript(() => {
    window.offers = []
    Object.defineProperty(navigator.credentials, 'store', {value: async credential => {
      window.offers.push({id:credential.id, password:credential.password})
      throw new Error('Manager declined')
    }})
  })
  await page.goto('./')
  const identifiers = []
  for (const [index, title] of ['Terrain', 'Atelier'].entries()) {
    if (index) {
      await page.reload()
      await page.getByRole('button', {name:'Nouveau coffre'}).click()
    }
    await page.getByLabel('Nom du coffre', {exact:true}).fill(title)
    await expect(user(page)).toBeDisabled()
    await page.getByLabel('Chiffré', {exact:true}).check()
    await expect(user(page)).toHaveValue(new RegExp('^'+title+' \\('+uuid+'\\)$','i'))
    identifiers.push(await user(page).inputValue())
    await expect(key(page)).toHaveAttribute('autocomplete','new-password')
    await key(page).fill('Synthetic pass '+index)
    await page.getByLabel('Confirmer le mot de passe').fill('Synthetic pass '+index)
    await page.getByRole('button',{name:'Créer le carnet'}).click()
    await expect(page.locator('.aw-current-name')).toHaveText(title)
    expect(await page.evaluate(()=>window.offers)).toEqual([{id:identifiers[index],password:'Synthetic pass '+index}])
  }
  expect(identifiers[0].slice(-38)).not.toBe(identifiers[1].slice(-38))
  await page.reload()
  await expect(user(page)).toHaveValue(identifiers[1])
  await expect(key(page)).toHaveAttribute('autocomplete','current-password')
  // Some managers set both values without dispatching input/change.
  await user(page).evaluate((el,id)=>{el.value=id},identifiers[0])
  await key(page).fill('Synthetic pass 1')
  await page.getByRole('button',{name:'Ouvrir le carnet'}).click()
  await expect(page.getByRole('status')).toContainText('Impossible')
  expect(await page.evaluate(()=>window.offers)).toEqual([])
  await key(page).fill('Synthetic pass 0')
  await page.getByRole('button',{name:'Ouvrir le carnet'}).click()
  await expect(page.locator('.aw-current-name')).toHaveText('Terrain')
  const download=page.waitForEvent('download')
  await page.getByRole('button',{name:'Exporter le coffre chiffré'}).click()
  const file=await (await download).path()
  const other=await browser.newPage()
  await other.goto('http://127.0.0.1:4899')
  await other.getByText('Importer un coffre chiffré (.kdbx)',{exact:true}).click()
  const form=other.getByRole('form',{name:'Importer un coffre chiffré'})
  await form.getByLabel('Fichier .kdbx').setInputFiles(file)
  await form.getByLabel('Mot de passe du fichier').fill('Synthetic pass 0')
  await form.getByRole('button',{name:'Importer une copie'}).click()
  await expect(other.locator('.aw-current-name')).toHaveText('Terrain')
  await other.reload()
  await expect(user(other)).toHaveValue(identifiers[0])
  await other.close()
})
