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
