import {expect,test} from '@playwright/test'

test('WEB-011 the launcher catalogue exposes metadata only and includes pre-catalogue vaults', async ({page})=>{
  await page.goto('./')
  const result=await page.evaluate(async()=>{
    const {listBrowserVaults}=await import('/src/catalogue.js')
    const {openDatabase}=await import('/src/vault-database.js')
    const db=await openDatabase()
    async function put(key,value) {
      const tx=db.transaction('notebook','readwrite')
      tx.objectStore('notebook').put(value,key)
      await new Promise((ok,fail)=>{tx.oncomplete=ok;tx.onabort=fail})
    }
    const empty=await listBrowserVaults()
    await put('current',{bytes:new Uint8Array([0])})
    const legacy=await listBrowserVaults()
    await put('catalogue',[{id:'current',name:'Ciel',kind:'encrypted',credentialId:'private-id'}])
    try {return [empty,legacy,await listBrowserVaults()]} finally {db.close()}
  })
  expect(result).toEqual([[],[{id:'current',name:'Mon carnet',kind:'encrypted'}],[{id:'current',name:'Ciel',kind:'encrypted'}]])
})
