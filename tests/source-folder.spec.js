import {test,expect} from '@playwright/test'
test('folder bytes, canonical Unicode resolution, backup/reopen and path conflicts',async ({page})=>{
  await page.goto('./')
  const result=await page.evaluate(async ()=>{
    const {connect}=await import('/src/storage.js')
    const db=await connect()
    const file=(path,content)=>({path,file:new Blob([content])})
    const picture='image/Découverte/Ciel.png'.normalize('NFD')
    const files=[file('Cours.md','![Ciel](image/Découverte/Ciel.png)'),file(picture,new Uint8Array([0,24,255])),file('PLC/B.STU',new Uint8Array([255,0,9]))]
    const vault=await db.importFolder('Terrain',files)
    const img=vault.image('Cours.md','image/D%C3%A9couverte/Ciel.png')
    const outside=vault.image('Cours.md','../image/Découverte/Ciel.png')
    vault.releaseImages()
    const backup=await db.backupVault(vault.descriptor.id)
    const restored=await db.restoreClear(backup.blob,'Terrain copie')
    const archive=JSON.parse(await (await db.backupVault(restored.descriptor.id)).blob.text())
    let refused=false
    try {await db.importFolder('Ambigu',[...files,file(picture.normalize('NFC'),'other')])} catch {refused=true}
    const titles=(await db.listVaults()).map(x=>x.name)
    db.close()
    return {image:[...img.data],outside:Boolean(outside),files:archive.files,refused,titles}
  })
  expect(result.image).toEqual([0,24,255])
  expect(result.outside).toBe(false)
  expect(result.files).toContainEqual({path:'PLC/B.STU',base64:'/wAJ'})
  expect(result.files).toContainEqual({path:'image/Découverte/Ciel.png'.normalize('NFD'),base64:'ABj/'})
  expect(result.refused).toBe(true)
  expect(result.titles).toEqual(['Terrain','Terrain copie'])
})
