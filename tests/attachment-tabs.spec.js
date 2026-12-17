import {test, expect} from '@playwright/test'

test('read a linked asset by its exact vault path and reject a stale snapshot', async ({page}) => {
  await page.goto('./')
  const result = await page.evaluate(async () => {
    const {connect} = await import('/src/storage.js')
    const db = await connect()
    const file = (path, text) => ({path, file: new Blob([text])})
    const path = 'Médias/x.mp4'.normalize('NFD')
    const vault = await db.importFolder('Media', [
      file('Notes/A.md', '[video](../Médias/x.mp4)'), file(path, 'video'), file('x.mp4', 'other'),
      file('.private/x.mp4', 'private'), file('x.html', 'html')
    ])
    const read = ref => vault.readAttachment('Notes/A.md', ref)
    const media = await read('../M%C3%A9dias/x.mp4')
    const denied = await Promise.all(['../../x.mp4', 'x.mp4', '../.private/x.mp4', '../x.html',
      'https://example.invalid/x.mp4', '../Médias%2fx.mp4'].map(read))
    const other = await db.unlock(vault.descriptor.id)
    await other.create('New note')
    const stale = await read('../Médias/x.mp4')
    db.close()
    return {path: media?.path, data: media && new TextDecoder().decode(media.bytes), denied, stale}
  })
  expect(result.path).toBe('Médias/x.mp4'.normalize('NFD'))
  expect(result.data).toBe('video')
  expect(result.denied.every(value => value === undefined)).toBe(true)
  expect(result.stale).toBeUndefined()
})

test('the files settings expose only the attachment destinations granted by the host', async ({page}) => {
  await page.goto('./')
  const options = await page.evaluate(async () => {
    const {pageRows, searchRows} = await import('/ardoisix-shell/ardoisix-settings-core.mjs')
    return [[], ['tab'], ['tab','download'], ['tab','system']].map(attachmentModes => {
      const row = pageRows('files', {attachmentModes}).find(r => r.id === 'attachmentOpen')
      const found = searchRows('fichiers du coffre', {attachmentModes}).some(r => r.id === 'attachmentOpen')
      return [row?.options.map(([id]) => id) ?? [], found]
    })
  })
  expect(options).toEqual([[[],false],[[],false],[['tab','download'],true],[['tab','system'],true]])
})

test('a refused save, a newer draft or revocation during save preserves the note', async ({page}) => {
  await page.goto('./')
  const rows = await page.evaluate(async () => {
    const {createAttachmentNavigation} = await import('/ardoisix-shell/ardoisix-attachment-tabs.mjs')
    const results = []
    for (const outcome of ['refused', 'edited', 'revoked', 'saved']) {
      const entries = new Map()
      let dirty = true, active = true, locked = false, finish
      const pane = {alive: () => active}
      const navigation = createAttachmentNavigation({
        entries, group: () => 'secondary', busy: () => locked, navigating: value => {locked=value},
        session: () => ({state: () => ({dirty})}),
        save: () => new Promise(resolve => {finish=resolve}),
        show: entry => { if (!locked || entry.group!=='secondary') throw Error('Invalid transition') }
      })
      const opening = navigation.open('a.wav', pane, () => active)
      const second = await navigation.open('b.wav', pane)
      dirty = outcome==='edited' || outcome==='refused'
      active = outcome!=='revoked'
      finish(outcome!=='refused')
      results.push([await opening, second, entries.size, locked, dirty])
    }
    return results
  })
  expect(rows).toEqual([
    [false,false,0,false,true], [false,false,0,false,true],
    [false,false,0,false,false], [true,false,1,false,false]
  ])
})

test('image and audio panes decode their bytes and release their URLs on teardown', async ({page}) => {
  await page.goto('./')
  const result = await page.evaluate(async () => {
    const {createAttachmentPane} = await import('/ardoisix-shell/ardoisix-attachment-media.mjs')
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 2
    const png = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'))
    // Mono 8-bit PCM, 8,000 samples at 8 kHz.
    const wav = new Uint8Array(44 + 8000)
    const header = new DataView(wav.buffer)
    const write = (offset, text) => wav.set(new TextEncoder().encode(text), offset)
    write(0, 'RIFF'); header.setUint32(4, wav.length - 8, true)
    write(8, 'WAVEfmt '); header.setUint32(16, 16, true)
    header.setUint16(20, 1, true); header.setUint16(22, 1, true)
    header.setUint32(24, 8000, true); header.setUint32(28, 8000, true)
    header.setUint16(32, 1, true); header.setUint16(34, 8, true)
    write(36, 'data'); header.setUint32(40, 8000, true); wav.fill(128, 44)

    const image = createAttachmentPane({path:'test.png', mediaType:'image/png', bytes:await png.arrayBuffer()}, () => true)
    const audio = createAttachmentPane({path:'test.wav', mediaType:'audio/wav', bytes:wav}, () => true)
    const img = image.element.querySelector('img')
    const player = audio.element.querySelector('audio')
    const metadata = new Promise((resolve,reject) => {
      player.addEventListener('loadedmetadata',resolve,{once:true})
      player.addEventListener('error',reject,{once:true})
    })
    document.body.append(image.element,audio.element)
    await Promise.all([img.decode(), metadata])
    const values = [img.naturalWidth, player.duration]
    const urls = [img.src, player.src]
    image.destroy()
    audio.destroy()
    const released = await Promise.all(urls.map(url => fetch(url).then(() => false, () => true)))
    return {values,released}
  })
  expect(result).toEqual({values:[2,1],released:[true,true]})
})
