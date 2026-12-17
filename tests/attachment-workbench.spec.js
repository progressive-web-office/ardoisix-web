import {test, expect} from '@playwright/test'
import {basename, join} from 'node:path'

const dist = process.env.PWO_EMBED_DIST
test.skip(!dist, 'Set PWO_EMBED_DIST to the extracted PWO distribution')

test('open a linked video in the real notebook, close it and download it from the host', async ({page}) => {
  await page.route(url => url.pathname === '/embed.js', route => route.fulfill({path:join(dist,'embed.js')}))
  await page.route('**/assets/*', route => route.fulfill({path:join(dist,'assets',basename(new URL(route.request().url()).pathname))}).catch(() => route.abort()))
  await page.goto('./')
  await page.evaluate(async () => {
    const {connect} = await import('/src/storage.js')
    const {openSharedWorkspace} = await import('/src/shared-workspace.js')
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 32
    const stream = canvas.captureStream(10)
    const recorder = new MediaRecorder(stream,{mimeType:'video/mp4'})
    const clip = new Promise(resolve => {recorder.ondataavailable = event => resolve(event.data)})
    recorder.start()
    canvas.getContext('2d').fillRect(0,0,32,32)
    await new Promise(resolve => setTimeout(resolve,200))
    recorder.stop()
    const file = await clip
    stream.getTracks().forEach(track => track.stop())

    const db = await connect()
    const vault = await db.importFolder('Media', [
      {path:'Notes/A.md',file:new Blob(['[Watch](../Films/moon.mp4)'])},
      {path:'Films/moon.mp4',file}
    ])
    const work = document.createElement('main')
    document.body.replaceChildren(work)
    await openSharedWorkspace(work,vault,()=>{},async (container,{host,name})=>{
      const frame = document.createElement('iframe')
      frame.style.width='1100px';frame.style.height='720px'
      frame.sandbox.add('allow-scripts','allow-same-origin','allow-modals')
      const loaded = new Promise(resolve => {frame.onload=resolve})
      frame.src='/ardoisix-shell/index.html'
      container.append(frame)
      await loaded
      const child=frame.contentWindow
      const {mountSharedNotebook}=await child.Function('return import("/ardoisix-shell/ardoisix-shared-shell.mjs")')()
      const mounted=await mountSharedNotebook({host,name})
      window.mediaTest={host,mounted,child}
      return mounted
    },'Notes/A.md')
  })
  const frame = page.frameLocator('iframe')
  const link = frame.locator('#view a').filter({hasText:'Watch'}).first()
  await link.click()
  const video = frame.locator('#view video')
  await expect(video).toBeVisible()
  await expect.poll(() => video.evaluate(el => el.videoWidth)).toBe(32)
  const url = await video.getAttribute('src')
  await expect(frame.locator('#save')).toBeDisabled()
  await frame.getByRole('tab',{name:/A(\.md)?$/}).first().click()
  await link.click()
  await expect(video).toHaveAttribute('src',url)
  await expect(frame.getByRole('tab',{name:/moon\.mp4/})).toHaveCount(1)
  await frame.locator('#note-tabs .note-tab-group').filter({hasText:'moon.mp4'}).locator('button').last().click()
  await expect(link).toBeVisible()
  const child = page.frames().find(f=>f.parentFrame())
  expect(await child.evaluate(url=>fetch(url).then(()=>true,()=>false),url)).toBe(false)
  await child.evaluate(()=>window.ardoisixVault.openSettings())
  await frame.getByRole('button',{name:'Fichiers et liens',exact:true}).click()
  await frame.locator('#ardoisix-setting-attachmentOpen').selectOption('download')
  await frame.getByRole('button',{name:'Fermer les paramètres'}).click()
  const downloading = page.waitForEvent('download')
  await link.click()
  expect((await downloading).suggestedFilename()).toBe('moon.mp4')
  await expect(link).toBeVisible()
  expect(await page.evaluate(()=>localStorage.getItem('ardoisix.attachmentOpen'))).toBe('download')

  // Simulate a delayed host reply and lock the mounted notebook before releasing it.
  await page.evaluate(()=>{
    const {host,child}=window.mediaTest
    host.setAttachmentMode('tab')
    const read=host.readAttachment.bind(host)
    host.readAttachment=async (...args)=>{
      const result=await read(...args)
      return new Promise(resolve=>{window.finishRead=()=>resolve(result)})
    }
    const create=child.URL.createObjectURL.bind(child.URL)
    window.newUrls=0
    child.URL.createObjectURL=blob=>{++window.newUrls;return create(blob)}
  })
  await link.click()
  await page.waitForFunction(()=>typeof window.finishRead==='function')
  await page.evaluate(async ()=>{
    window.mediaTest.mounted.dispose()
    window.finishRead()
    await new Promise(resolve=>setTimeout(resolve,0))
  })
  expect(await page.evaluate(()=>window.newUrls)).toBe(0)
  await expect(video).toHaveCount(0)
})
