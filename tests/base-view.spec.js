import {test, expect} from '@playwright/test'

test('WEB-005 a local base file selects the saved notes of the open vault',async({page})=>{
  await page.goto('./')
  await page.getByLabel('Nom du coffre').fill('Terrain')
  await page.getByRole('button',{name:'Créer le carnet'}).click()
  for (const [title,tag] of [['Roche','terrain'],['Mer','archive']]) {
    await page.getByLabel('Nom de la nouvelle note').fill(title)
    await page.getByRole('button',{name:'Créer la note'}).click()
    await expect(page.getByRole('tab',{name:title,selected:true})).toBeVisible()
    await page.getByRole('textbox',{name:'Texte Markdown'}).fill('---\ntags: ['+tag+']\n---\n')
    await page.getByRole('button',{name:'Enregistrer',exact:true}).click()
    await expect(page.getByRole('status')).toHaveText('Note enregistrée.')
  }
  await page.getByRole('button',{name:'Ouvrir une vue .base'}).click({timeout:3000})
  const dialog=page.getByRole('dialog',{name:'Vue .base'})
  const file=dialog.getByLabel('Fichier .base')
  const load=(source)=>file.setInputFiles({name:'terrain.base',mimeType:'text/plain',buffer:Buffer.from(source)})
  const rows=tag=>'filters:\n  and:\n    - file.hasTag("'+tag+'")\nviews:\n  - type: table\n    name: Terrain\n    order: [file.name]\n'
  await load('views: [')
  await expect(dialog.getByRole('status')).toContainText('invalide')
  await load(rows('aucun'))
  await expect(dialog.getByRole('status')).toContainText('Aucune note')
  await load(rows('terrain'))
  await expect(dialog.getByRole('button',{name:'Roche.md'})).toBeVisible()
  await expect(dialog.getByRole('button',{name:'Mer.md'})).toHaveCount(0)
  await dialog.getByRole('button',{name:'Roche.md'}).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('tab',{name:'Roche',selected:true})).toBeVisible()
})
