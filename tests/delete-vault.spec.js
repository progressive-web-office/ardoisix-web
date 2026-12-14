import {expect, test} from '@playwright/test'

const remove = page => page.getByRole('button',{name:'Supprimer ce coffre',exact:true})
const confirm = page => page.getByRole('button',{name:'Supprimer définitivement',exact:true})
const typedName = page => page.getByLabel('Retapez le nom du coffre')

async function seed(page,encrypted) {
  await page.goto('./')
  return page.evaluate(async encrypted=>{
    const {connect}=await import('/src/storage.js')
    const db=await connect()
    const vault=await db.createVault('Étoiles',encrypted?'encrypted':'clear',encrypted?'Synthetic secret':null)
    await vault.create('Mars')
    const other=await db.createVault('Lune','clear',null)
    await other.create('Phases')
    return vault.descriptor.id
  },encrypted)
}

for (const encrypted of [false,true]) test('WEB-009 exact confirmation removes only the selected '+(encrypted?'locked encrypted':'clear')+' vault',async({page})=>{
  const id=await seed(page,encrypted)
  await page.reload()
  await page.getByLabel('Coffre à ouvrir').selectOption(id)
  await remove(page).click({timeout:3000})
  await expect(confirm(page)).toBeDisabled()
  await typedName(page).fill('étoiles')
  await expect(confirm(page)).toBeDisabled()
  await typedName(page).fill('Étoiles')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).not.toBeVisible()
  await remove(page).click()
  await expect(typedName(page)).toBeEmpty()
  await page.getByRole('button',{name:'Annuler',exact:true}).click()
  await remove(page).click()
  await typedName(page).fill('Étoiles')
  await confirm(page).click()
  await expect(page.getByRole('status')).toContainText('supprimé')
  await page.reload()
  await expect(page.getByLabel('Coffre à ouvrir').locator('option')).toHaveCount(1)
  await expect(page.getByLabel('Coffre à ouvrir').locator('option')).toContainText('Lune')
  const keys=await page.evaluate(()=>new Promise(resolve=>{
    const req=indexedDB.open('ardoisix-web-v1')
    req.onsuccess=()=>{
      const db=req.result
      const keys=db.transaction('notebook').objectStore('notebook').getAllKeys()
      keys.onsuccess=()=>{db.close();resolve(keys.result)}
    }
  }))
  expect(keys).not.toContain(id)
  await remove(page).click()
  await typedName(page).fill('Lune')
  await confirm(page).click()
  await expect(page.getByRole('button',{name:'Créer le carnet'})).toBeVisible()
  await expect(remove(page)).not.toBeVisible()
})

test('WEB-009 an edit after the dialog opens requires fresh confirmation',async({page})=>{
  const id=await seed(page,false)
  await page.reload()
  await page.getByLabel('Coffre à ouvrir').selectOption(id)
  await remove(page).click({timeout:3000})
  await page.evaluate(async id=>{
    const {connect}=await import('/src/storage.js')
    const vault=await (await connect()).unlock(id,'')
    await vault.create('Nouvelle observation')
  },id)
  await typedName(page).fill('Étoiles')
  await confirm(page).click()
  await expect(page.getByRole('status')).toContainText('modifié')
  await remove(page).click()
  await expect(typedName(page)).toBeEmpty()
  await page.getByRole('button',{name:'Annuler',exact:true}).click()
  await page.getByRole('button',{name:'Ouvrir le carnet'}).click()
  await expect(page.locator('.aw-work')).toContainText('Nouvelle observation')
})

test('WEB-009 neither an old confirmation nor an old session can affect a replacement vault',async({page})=>{
  await page.goto('./')
  const result=await page.evaluate(async()=>{
    const {connect}=await import('/src/storage.js')
    const db=await connect()
    const old=await db.createVault('Journal','encrypted','Synthetic secret')
    const ticket=await db.prepareVaultRemoval(old.descriptor.id)
    if (!await ticket.confirm('Journal')) throw Error('Expected deletion')
    const replacement=await db.createVault('Journal','encrypted','Synthetic secret')
    const staleConfirm=await ticket.confirm('Journal')
    const staleWrite=await old.create('Depuis ancien onglet').catch(()=>({kind:'refused'}))
    return {newId:replacement.descriptor.id!==old.descriptor.id,staleConfirm,
      staleWrite:staleWrite.kind,count:(await db.unlock(replacement.descriptor.id,'Synthetic secret')).list().length}
  })
  expect(result).toEqual({newId:true,staleConfirm:false,staleWrite:'refused',count:0})
})
