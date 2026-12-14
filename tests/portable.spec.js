import {test, expect} from '@playwright/test'
import {readFile} from 'node:fs/promises'

const password = 'Synthetic shared passphrase'
test('WEB-006 portable notes/1 exposes revisioned notes without storage and refuses unsupported inputs',async({page})=>{
  await page.goto('./')
  const result=await page.evaluate(async pass=>{
    const {createPortableVault,openPortableVault}=await import('/src/portable.js')
    const {openVault,saveVault}=await import('/src/kdbx.ts')
    const doc=await createPortableVault('Lune',pass)
    const created=doc.create('Observation.md','Lumière 🌙')
    const bytes=await doc.exportBytes()
    doc.lock()
    const code=async fn=>{try {await fn();return 'accepted'} catch(e){return e.code}}
    const wrong=await code(()=>openPortableVault(bytes,'Wrong password'))
    const cancelled=await code(()=>openPortableVault(bytes,pass,{signal:AbortSignal.abort()}))
    const locked=await code(()=>doc.read(created.noteId))
    const native=await openPortableVault(bytes,pass)
    const before=native.read(created.noteId)
    const changed=native.write({noteId:created.noteId,baseRevision:before.revision,source:'Édité sur bureau\r\n\t🌙\r\n'})
    const conflict=native.write({noteId:created.noteId,baseRevision:before.revision,source:'stale'})
    const db=await openVault(bytes,pass)
    db.createGroup(db.getDefaultGroup(),'Hidden folder')
    const unsupported=await code(()=>saveVault(db).then(b=>openPortableVault(b,pass)))
    const reopened=await openPortableVault(await native.exportBytes(),pass)
    return {wrong,cancelled,locked,unsupported,conflict:conflict.kind,changed:changed.kind,body:reopened.read(created.noteId).source,
      sameRevision:reopened.read(created.noteId).revision===changed.revision,name:reopened.name,original:before.source}
  },password)
  expect(result).toEqual({wrong:'wrong-password',cancelled:'cancelled',locked:'locked',unsupported:'unsupported-profile',
    conflict:'conflict',changed:'saved',body:'Édité sur bureau\r\n\t🌙\r\n',sameRevision:true,name:'Lune',original:'Lumière 🌙'})
})

test('WEB-006 exchange an encrypted file across independent profiles, reject the wrong password and retain the original',async({browser,page})=>{
  await page.goto('./')
  await page.getByLabel('Nom du coffre').fill('Terrain')
  await page.getByLabel('Chiffré',{exact:true}).check()
  await page.getByLabel('Mot de passe',{exact:true}).fill(password)
  await page.getByLabel('Confirmer le mot de passe').fill(password)
  await page.getByRole('button',{name:'Créer le carnet'}).click()
  await page.getByLabel('Nom de la nouvelle note').fill('Lune')
  await page.getByRole('button',{name:'Créer la note'}).click()
  await page.getByRole('textbox',{name:'Texte Markdown'}).fill('Essai confidentiel synthétique.')
  await page.getByRole('button',{name:'Exporter le coffre chiffré'}).click({timeout:4000})
  await expect(page.getByRole('status')).toContainText('brouillon')
  await page.getByRole('button',{name:'Enregistrer',exact:true}).click()
  await expect(page.getByRole('status')).toHaveText('Note enregistrée.')
  const download=page.waitForEvent('download')
  await page.getByRole('button',{name:'Exporter le coffre chiffré'}).click()
  const file=await download
  const buffer=await readFile(await file.path())
  expect(buffer.subarray(0,8).toString('hex')).toBe('03d9a29a67fb4bb5')
  expect(buffer.includes(Buffer.from('Essai confidentiel synthétique.'))).toBe(false)
  const target=await browser.newPage()
  await target.goto('./')
  await target.getByText('Importer un coffre chiffré (.kdbx)',{exact:true}).click()
  const form=target.getByRole('form',{name:'Importer un coffre chiffré'})
  await form.getByLabel('Fichier .kdbx').setInputFiles({name:file.suggestedFilename(),mimeType:'application/octet-stream',buffer})
  await form.getByLabel('Mot de passe du fichier').fill('incorrect')
  await form.getByRole('button',{name:'Importer une copie'}).click()
  await expect(target.getByRole('status')).toContainText('Mot de passe incorrect')
  await form.getByLabel('Mot de passe du fichier').fill(password)
  await form.getByRole('button',{name:'Importer une copie'}).click()
  await expect(target.locator('.aw-current-name')).toHaveText('Terrain')
  await target.getByRole('navigation').getByRole('button',{name:'Lune'}).click()
  await expect(target.getByRole('textbox',{name:'Texte Markdown'})).toHaveValue('Essai confidentiel synthétique.')
  const second=target.waitForEvent('download')
  await target.getByRole('button',{name:'Exporter le coffre chiffré'}).click()
  expect(await readFile(await (await second).path())).toEqual(buffer)
  await target.close()
})

test('WEB-006 preserves original bytes on read-only export and refuses a vault carrying an attachment',async({page})=>{
  await page.goto('./')
  const result=await page.evaluate(async pass=>{
    const {createPortableVault,openPortableVault}=await import('/src/portable.js')
    const {openVault,saveVault}=await import('/src/kdbx.ts')
    const original=await createPortableVault('Essai',pass)
    original.create('Lune.md','Essai')
    const bytes=await original.exportBytes()
    const opened=await openPortableVault(bytes,pass)
    const untouched=await opened.exportBytes()
    const copy=untouched.slice()
    untouched.fill(0)
    const another=await opened.exportBytes()
    const withFile=await openVault(bytes,pass)
    const binary=await withFile.createBinary(new Uint8Array([0x41,0x42]).buffer)
    withFile.getDefaultGroup().entries[0].binaries.set('demo.bin',binary)
    const enriched=await saveVault(withFile)
    let refused
    try { await openPortableVault(enriched,pass) } catch(e) { refused=e.code }
    const rev=opened.list()[0]
    opened.write({noteId:rev.noteId,baseRevision:rev.revision,source:'nouveau'})
    const pending=opened.exportBytes()
    opened.lock()
    let late
    try {await pending} catch(e) {late=e.code}
    return {readOnly:bytes.every((v,i)=>copy[i]===v && another[i]===v),refused,late}
  },password)
  expect(result).toEqual({readOnly:true,refused:'unsupported-profile',late:'locked'})
})

test('WEB-006 opens the encrypted file written through the native file port',async({page})=>{
  const buffer=await readFile(new URL('./fixtures/native-return.kdbx', import.meta.url))
  const {createHash}=await import('node:crypto')
  expect(createHash('sha256').update(buffer).digest('hex')).toBe('57f98fd4f130df4443a9c08ee434de78b7119bb0bb6a55b4675adcab367aa789')
  await page.goto('./')
  await page.getByText('Importer un coffre chiffré (.kdbx)',{exact:true}).click()
  const form=page.getByRole('form',{name:'Importer un coffre chiffré'})
  await form.getByLabel('Fichier .kdbx').setInputFiles({name:'retour.kdbx',mimeType:'application/octet-stream',buffer})
  await form.getByLabel('Mot de passe du fichier').fill('Ardoisix test 2026')
  await form.getByRole('button',{name:'Importer une copie'}).click()
  await expect(page.locator('.aw-current-name')).toHaveText('Ciel synthétique')
  await page.getByRole('navigation').getByRole('button',{name:'Lune',exact:true}).click()
  await expect(page.getByRole('textbox',{name:'Texte Markdown'})).toHaveValue(/Observation synthétique 🌙[\s\S]*Marqueur synthétique natif\./)
})
