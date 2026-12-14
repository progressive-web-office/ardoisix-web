import {expect, test} from '@playwright/test'

const password = 'Synthetic notebook passphrase'
async function unlock(page, create = false, pass = password) {
  await page.goto('./')
  await page.getByLabel('Mot de passe', {exact:true}).fill(pass)
  if (create) await page.getByLabel('Confirmer le mot de passe').fill(pass)
  await page.getByRole('button', {name:create?'Créer le carnet':'Ouvrir le carnet',exact:true}).click()
}
async function pick(page, title) {
  await page.locator('#note-picker').click()
  await page.getByRole('combobox').fill('etoile')
  await page.getByRole('option', {name:title,exact:true}).click()
}
test('WEB-001 create, save, unlock and find; protect concurrent drafts and failed writes', async ({page,context}) => {
  const title='Étoile synthétique'
  const edit = p => p.getByRole('textbox',{name:'Texte Markdown'})
  const save = p => p.getByRole('button',{name:'Enregistrer',exact:true})
  await unlock(page,true)
  await page.getByLabel('Nom de la nouvelle note').fill(title)
  await page.getByRole('button',{name:'Créer la note'}).click()
  await edit(page).fill('Premier texte synthétique.')
  await save(page).click()
  await expect(page.getByRole('status')).toHaveText('Note enregistrée.')
  await unlock(page,false,'An incorrect passphrase')
  await expect(page.getByRole('status')).toContainText('Impossible')
  await expect(edit(page)).toHaveCount(0)
  await unlock(page)
  await pick(page,title)
  await expect(edit(page)).toHaveValue('Premier texte synthétique.')
  const other = await context.newPage()
  await unlock(other)
  await pick(other,title)
  await edit(other).fill('Brouillon concurrent.')
  await edit(page).fill('Version enregistrée.')
  await save(page).click()
  await expect(page.getByRole('status')).toHaveText('Note enregistrée.')
  await save(other).click()
  await expect(other.getByRole('status')).toContainText('Conflit')
  await expect(edit(other)).toHaveValue('Brouillon concurrent.')
  await edit(page).fill('Brouillon après erreur.')
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function(...args) {
      IDBObjectStore.prototype.put = put
      throw new DOMException('Injected storage failure','QuotaExceededError')
    }
  })
  await save(page).click()
  await expect(page.getByRole('status')).toContainText('Échec')
  await expect(edit(page)).toHaveValue('Brouillon après erreur.')
  const third=await context.newPage()
  await unlock(third)
  await pick(third,title)
  await expect(edit(third)).toHaveValue('Version enregistrée.')
})

test('WEB-002 persist a KDBX file and keep its password, title and text out of browser metadata', async ({page}) => {
  await unlock(page,true)
  const title='Synthetic-title-A573'
  const source='Synthetic-body-F627'
  await page.getByLabel('Nom de la nouvelle note').fill(title)
  await page.getByRole('button',{name:'Créer la note'}).click()
  await page.getByLabel('Texte Markdown').fill(source)
  await page.getByRole('button',{name:'Enregistrer',exact:true}).click()
  await expect(page.getByRole('status')).toHaveText('Note enregistrée.')
  const record=await page.evaluate(async () => {
    const db=await new Promise(resolve => {
      const req=indexedDB.open('ardoisix-web-v1')
      req.onsuccess=()=>resolve(req.result)
    })
    const row=await new Promise(resolve=>{
      const req=db.transaction('notebook').objectStore('notebook').get('current')
      req.onsuccess=()=>resolve(req.result)
    })
    db.close()
    return {keys:Object.keys(row).sort(), head:Array.from(row.bytes.slice(0,8)),
      text:new TextDecoder().decode(row.bytes), metadata:JSON.stringify([row.generation,localStorage,sessionStorage])}
  })
  expect(record.keys).toEqual(['bytes','generation'])
  expect(record.head).toEqual([3,217,162,154,103,251,75,181])
  for (const value of [password,title,source]) {
    expect(record.text).not.toContain(value)
    expect(record.metadata).not.toContain(value)
  }
})
