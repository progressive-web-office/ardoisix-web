import {expect, test} from '@playwright/test'

test('WEB-008 mounts the host against the unlocked vault and refuses to discard a draft', async ({page})=>{
  await page.goto('./')
  await page.evaluate(async ()=>{
    const {mountNotebook}=await import('/src/notebook.js')
    const root=document.createElement('main')
    document.body.replaceChildren(root)
    await mountNotebook(root,{mountWorkspace:async (container,{host,name})=>{
      const note=await host.create('Observation')
      const opened=await host.read(note.noteId)
      const ack=await host.write({noteId:note.noteId,baseRevision:opened.revision,source:'Nuit étoilée'})
      const view=document.createElement('p')
      view.id='mounted-note'
      view.textContent=[name,host.list().length,ack.kind,host.read(note.noteId).source].join(' · ')
      container.append(view)
      return {prepareLeave:async()=>({ok:false,message:'Conflit de révision'}),dispose:()=>view.remove()}
    }})
  })
  await page.getByLabel('Nom du coffre',{exact:true}).fill('Terrain')
  await page.getByRole('button',{name:'Créer le carnet'}).click()
  await expect(page.locator('#mounted-note')).toHaveText('Terrain · 1 · saved · Nuit étoilée')
  await page.getByText('Actions du coffre',{exact:true}).click()
  await page.getByRole('button',{name:'Changer de coffre'}).click()
  await expect(page.getByRole('status')).toContainText('Conflit de révision')
  await expect(page.locator('#mounted-note')).toBeVisible()
})

test('WEB-008 a shared workspace load failure allows recovery in the simple editor', async ({page})=>{
  await page.goto('./')
  await page.evaluate(async ()=>{
    const {mountNotebook}=await import('/src/notebook.js')
    const root=document.createElement('main')
    document.body.replaceChildren(root)
    await mountNotebook(root,{mountWorkspace:async()=>{throw new Error('module unavailable')}})
  })
  await page.getByLabel('Nom du coffre',{exact:true}).fill('Sauvetage')
  await page.getByRole('button',{name:'Créer le carnet'}).click()
  await expect(page.getByRole('status')).toContainText('chargement')
  await page.getByText('Actions du coffre',{exact:true}).click()
  await page.getByRole('button',{name:'Éditeur Markdown simple'}).click()
  await page.getByLabel('Nom de la nouvelle note').fill('Reprise')
  await page.getByRole('button',{name:'Créer la note'}).click()
  await expect(page.getByRole('textbox',{name:'Texte Markdown'})).toBeVisible()
})

test('MODULE-014 vault manager preserves clear notes, refuses stale renames and backs up locked ciphertext',async ({page})=>{
  await page.goto('./')
  const result=await page.evaluate(async()=>{
    const store=await (await import('/src/storage.js')).connect()
    const first=await store.createVault('Terrain','clear')
    const entry=await first.createDocument('Journal/Un.md','Lune 🌙')
    const ticket=await store.prepareVaultRemoval(first.descriptor.id)
    await first.write({noteId:entry.noteId,baseRevision:entry.revision,source:'Nuit étoilée'})
    const stale=await ticket.rename('Périmé')
    const fresh=await store.prepareVaultRemoval(first.descriptor.id)
    const renamed=await fresh.rename('Observations')
    const copy=await store.backupVault(first.descriptor.id)
    const restored=await store.restoreClear(copy.blob,'Copie')
    const note=restored.list()[0]
    const secret='Secret synthétique'
    const enc=await store.createVault('Astronomie','encrypted',secret)
    const locked=await store.backupVault(enc.descriptor.id)
    const bytes=await enc.exportEncrypted()
    let malformed=false
    try {await store.restoreClear(new Blob(['{}']),'Invalide')}catch{malformed=true}
    return {stale,renamed,path:note.path,text:restored.read(note.noteId).source,
      equal:await locked.blob.arrayBuffer().then(buffer=>new Uint8Array(buffer).every((b,i)=>bytes[i]===b)&&buffer.byteLength===bytes.length),
      malformed,names:(await store.listVaults()).map(x=>x.name)}
  })
  expect(result).toEqual({stale:false,renamed:true,path:'Journal/Un.md',text:'Nuit étoilée',equal:true,malformed:true,names:['Observations','Copie','Astronomie']})
})

test('MODULE-015 synchronises changes in each direction and preserves divergent copies', async ({page})=>{
  await page.goto('./')
  const result=await page.evaluate(async()=>{
    const {openVaultManager}=await import('/src/catalogue.js')
    const {connect}=await import('/src/storage.js')
    const manager=await openVaultManager()
    const store=await connect()
    const local=await store.createVault('Atlas','clear')
    const id=local.descriptor.id
    const note=await local.createDocument('Lune.md','A')
    let bytes=null,revision=0
    const remote={
      async read(){return bytes?{kind:'found',bytes,revision:String(revision)}:{kind:'missing'}},
      async write(data,expected){
        if(expected!==(bytes?String(revision):null))throw Error('conflict')
        bytes=data; return {kind:'saved',revision:String(++revision)}
      }}
    const run=()=>manager.sync(id,'test',remote,{confirm:async()=>true,password:async()=>''})
    const first=await run()
    const edited=await local.write({noteId:note.noteId,baseRevision:note.revision,source:'B'})
    const push=await run()
    const external=(s)=>{const copy=JSON.parse(new TextDecoder().decode(bytes));copy.files[0].source=s;bytes=new TextEncoder().encode(JSON.stringify(copy));revision++}
    external('C')
    const pull=await run()
    const reopened=await store.unlock(id,'')
    const current=reopened.read(note.noteId)
    await reopened.write({noteId:note.noteId,baseRevision:current.revision,source:'D'})
    external('E')
    let conflict=false
    try{await run()}catch(error){conflict=error.code==='conflict'}
    const text=(await store.unlock(id,'')).read(note.noteId).source
    return [first,push,edited.kind,pull,current.source,text,JSON.parse(new TextDecoder().decode(bytes)).files[0].source,conflict]
  })
  expect(result).toEqual(['sent','sent','saved','received','C','D','E',true])
})

test('MODULE-015 rejects a different KDBX identity, a stale generation and a cancelled pull',async({page})=>{
  await page.goto('./')
  const result=await page.evaluate(async()=>{
    const store=await (await import('/src/storage.js')).connect()
    const manager=await (await import('/src/catalogue.js')).openVaultManager()
    const password='Synthetic data only', first=await store.createVault('A','encrypted',password)
    const second=await store.createVault('B','encrypted',password)
    const id=first.descriptor.id, backup=await manager.backup(id), foreign=await manager.backup(second.descriptor.id)
    let refused=false
    try{await manager.replace(id,backup.generation,foreign.blob,password)}catch{refused=true}
    await first.createDocument('Lune.md','Original')
    const stale=await manager.replace(id,backup.generation,backup.blob,password)
    const current=await manager.backup(id)
    const bytes=new Uint8Array(await foreign.blob.arrayBuffer())
    const cancelled=await manager.sync(id,'other',{read:async()=>({kind:'found',bytes,revision:'foreign'})},{confirm:async()=>false})
    return [refused,stale,cancelled,(await manager.backup(id)).generation===current.generation]
  })
  expect(result).toEqual([true,false,'cancelled',true])
})

test('MODULE-016 drawings are create-only files guarded by the originating note revision, covered by backup',async ({page})=>{
  await page.goto('./')
  const result=await page.evaluate(async()=>{
    const store=await (await import('/src/storage.js')).connect()
    const vault=await store.createVault('Atelier','clear')
    const note=await vault.create('Source')
    const original='<ink xmlns="http://www.w3.org/2003/InkML"/>'
    const path='Dessins/Trait.inkml'
    const guard={noteId:note.noteId,baseRevision:note.revision}
    const stale=await vault.createDrawingFile(path,original,{...guard,baseRevision:'obsolete'})
    const saved=await vault.createDrawingFile(path,original,guard)
    const exists=await vault.createDrawingFile(path,'changed',guard)
    const data=await store.backupVault(vault.descriptor.id)
    const {readClearBackup}=await import('/src/vault-backup.js')
    const restored=await readClearBackup(data.blob)
    return [stale.kind,saved.kind,exists.kind,restored.records.find(r=>r.path===path)?.source]
  })
  expect(result).toEqual(['conflict','created','exists','<ink xmlns="http://www.w3.org/2003/InkML"/>'])
})

for(const kind of ['clear','encrypted']) test('rename with revision in '+kind+' vault',async ({page})=>{
  await page.goto('./')
  const result=await page.evaluate(async kind=>{
    const db=await (await import('/src/storage.js')).connect()
    const secret='Synthetic passphrase'
    const vault=await db.createVault('Atelier',kind,secret)
    const a=await vault.createDocument('Notes/A.md','Original')
    await vault.createDocument('Notes/B.md','B')
    const rename=(name,baseRevision=a.revision)=>vault.renameNote({noteId:a.noteId,baseRevision,name})
    const duplicate=await rename('B'),escape=await rename('../C')
    const moved=await rename('Archives/C')
    const stale=await rename('D')
    const opened=(await db.unlock(vault.descriptor.id,secret)).read(a.noteId)
    db.close()
    return [duplicate.kind,escape.kind,moved.kind,stale.kind,opened.path,opened.source,opened.revision===moved.revision]
  },kind)
  expect(result).toEqual(['exists','invalid','renamed','conflict','Archives/C.md','Original',true])
})

test('MODULE-023 deleting a drawing rechecks its revision, type and vault lifetime',async ({page})=>{
  await page.goto('./')
  const result=await page.evaluate(async ()=>{
    const {connect}=await import('/src/storage.js')
    const db=await connect()
    try {
      const first=await db.createVault('Carnet','clear')
      const note=await first.create('Source')
      const origin={noteId:note.noteId,baseRevision:note.revision}
      const drawing=await first.createDrawingFile('Dessins/A.inkml','<ink/>',origin)
      const other=await db.unlock(first.descriptor.id)
      const saved=await other.write({noteId:drawing.noteId,baseRevision:drawing.revision,source:'<ink><!-- revision 2 --></ink>'})
      const old=await first.deleteDrawingFile({noteId:drawing.noteId,baseRevision:drawing.revision})
      const revoked=await first.deleteDrawingFile({noteId:drawing.noteId,baseRevision:saved.revision},()=>false)
      const wrongType=await first.deleteDrawingFile(origin)
      const reopened=await db.unlock(first.descriptor.id)
      return [old.kind,revoked.kind,wrongType.kind,reopened.read(drawing.noteId).source,reopened.list().length]
    } finally {db.close()}
  })
  expect(result).toEqual(['conflict','refused','refused','<ink><!-- revision 2 --></ink>',2])
})
