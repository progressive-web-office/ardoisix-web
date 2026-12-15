import {expect,test} from '@playwright/test'

test('export the current theme with the selected accent from shared settings',async ({page})=>{
  await page.goto('./')
  await page.evaluate(async ()=>{
    const {createSettingsWindow}=await import('/ardoisix-shell/ardoisix-shared-settings.js')
    const {generateTheme}=await import('/ardoisix-shell/ardoisix-custom-themes-model.mjs')
    const theme=generateTheme({name:'Mer',base:'#0277bd',accent:'#00897b'})
    const settings=createSettingsWindow({
      context:{},includeRow:row=>row.type==='themeTools',
      read:row=>row.id==='style'?theme.id:[theme],accent:()=>'#2f7d32',
      exportTheme:async (name,text)=>{window.exportedTheme={name,text};return 'saved'}
    })
    settings.open('appearance')
  })
  await page.getByRole('button',{name:'Exporter le thème…'}).click()
  await expect(page.locator('.ardoisix-settings-status')).toHaveText('Thème « Mer » exporté.')
  const actual=await page.evaluate(()=>window.exportedTheme)
  expect(actual.name).toBe('Mer')
  expect(JSON.parse(actual.text)).toMatchObject({format:'ardoisix-theme',version:1,name:'Mer',base:'#0277bd',accent:'#2f7d32'})
})
