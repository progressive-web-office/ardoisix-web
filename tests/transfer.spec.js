import {test, expect} from '@playwright/test'

async function setup(page) {
  await page.goto('./')
  return page.evaluate(async () => {
    const {connect} = await import('/src/storage.js')
    const db = await connect()
    const source = await db.importFolder('Atelier', [
      {path:'Cours.md',file:new Blob(['![Lune](images/Lune.png)'])},
      {path:'images/Lune.png',file:new Blob([Uint8Array.of(0,255,1)])},
      {path:'Autre.md',file:new Blob(['reste ici'])}
    ])
    const target = await db.createVault('Archives','clear')
    Object.assign(window,{db,source,target})
    return [source.descriptor.id,target.descriptor.id]
  })
}

test('copy the selected note and binary through the vault catalogue',async ({page})=>{
  const [from,to] = await setup(page)
  await page.reload()
  await page.getByText('Copier des fichiers entre coffres',{exact:true}).click()
  await page.getByLabel('Coffre source').selectOption(from)
  await page.getByLabel('Coffre de destination').selectOption(to)
  await page.getByRole('button',{name:'Choisir les fichiers'}).click()
  await page.getByLabel('Cours.md',{exact:true}).check()
  await page.getByLabel('images/Lune.png',{exact:true}).check()
  await page.getByRole('button',{name:'Vérifier la sélection'}).click()
  await page.getByRole('button',{name:'Confirmer la copie'}).click()
  await expect(page.getByText('2 fichiers copiés dans Archives.')).toBeVisible()
  const backups = await page.evaluate(async ([from,to])=>{
    const db=await (await import('/src/storage.js')).connect()
    return Promise.all([from,to].map(async id=>JSON.parse(await (await db.backupVault(id)).blob.text())))
  },[from,to])
  expect(backups[1].files).toEqual(backups[0].files.filter(file=>file.path!=='Autre.md'))
  expect(backups[0].files).toHaveLength(3)
})

test('generation, collisions, encryption and retention of the source',async ({page})=>{
  const [from,to]=await setup(page)
  const outcomes=await page.evaluate(async ([from,to])=>{
    async function prepare(mode='copy') {
      const inventory=await db.transferInventory(from)
      return db.prepareTransfer({from,to,paths:['Cours.md'],sourceGeneration:inventory.generation,mode})
    }
    const first=await prepare()
    await target.create('Ajout')
    const conflict=await first.apply()
    const second=await prepare()
    await source.create('Modification')
    const stale=await second.apply()
    const move=await prepare('move')
    const retained=await move.apply()
    const collision=await prepare()
    const encrypted=await db.createVault('Secret','encrypted','synthétique-12345')
    const wrong=await db.prepareTransfer({from,to:encrypted.descriptor.id,paths:['Cours.md'],sourceGeneration:(await db.transferInventory(from)).generation,mode:'copy'})
    return [conflict.kind,stale.kind,retained.kind,collision.kind,wrong.kind,(await move.apply()).kind, (await source.list()).some(n=>n.path==='Cours.md')]
  },[from,to])
  expect(outcomes).toEqual(['conflict','conflict','copied-source-retained','collision','unsupported','refused',true])
})

test('cancelling the selection and a failed storage commit leave both copies intact',async ({page})=>{
  const [from,to]=await setup(page)
  const result=await page.evaluate(async ([from,to])=>{
    async function prepare() {
      return db.prepareTransfer({from,to,sourceGeneration:(await db.transferInventory(from)).generation,paths:['Cours.md','images/Lune.png'],mode:'copy'})
    }
    await prepare() // No apply: cancelling the confirmation writes nothing.
    const empty=(await db.transferInventory(to)).paths
    const plan=await prepare()
    const original=IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put=function(value,key) {
      const request=original.call(this,value,key)
      if (key===to) this.transaction.abort()
      return request
    }
    let aborted=false
    try {await plan.apply()} catch {aborted=true}
    finally {IDBObjectStore.prototype.put=original}
    return [empty,aborted,(await db.transferInventory(to)).paths,(await db.transferInventory(from)).paths.length]
  },[from,to])
  expect(result).toEqual([[],true,[],3])
})
