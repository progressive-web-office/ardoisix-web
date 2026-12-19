// SPDX-License-Identifier: AGPL-3.0-or-later
import {expect, test} from '@playwright/test'

test('in-note backlinks are drawn again after a result discarded during a note switch', async ({page}) => {
  await page.goto('./')
  await page.evaluate(async () => {
    const {mountNoteBacklinks} = await import('/ardoisix-shell/ardoisix-note-backlinks.js')
    const view = document.createElement('div')
    view.id = 'race-view'
    view.append(Object.assign(document.createElement('div'), {className: 'doc-scroll'}))
    document.body.append(view)
    let shown = 'A.md', release
    window.race = {
      backlinks: mountNoteBacklinks({
        // The first answer for A arrives while another note is shown for a moment.
        load: path => path === 'A.md' && !release
          ? new Promise(done => { release = () => done([{path: 'B.md', contexts: ['vers [[A]]']}]) })
          : Promise.resolve([{path: 'B.md', contexts: ['vers [[A]]']}]),
        open: () => {}, current: () => shown, enabled: () => true, viewFor: () => view,
      }),
      flicker: async () => {
        shown = 'C.md'
        release()
        await new Promise(done => setTimeout(done, 0))
        shown = 'A.md'
      },
    }
    window.race.backlinks.start()
  })
  await page.evaluate(() => window.race.flicker())
  // The 700 ms poll draws the note again: its incoming link is listed.
  await expect(page.locator('#race-view .ardoisix-note-backlinks button[data-path="B.md"]')).toHaveCount(1, {timeout: 3000})
  await page.evaluate(() => window.race.backlinks.dispose())
})

test('the calendar keeps its buttons when a watched change shows nothing new, and redraws when it does', async ({page}) => {
  await page.goto('./')
  await page.evaluate(async () => {
    const {mountCalendar} = await import('/ardoisix-shell/ardoisix-calendar.js')
    for (const id of ['tree', 'note-tabs']) if (!document.getElementById(id)) document.body.append(Object.assign(document.createElement('div'), {id}))
    const notes = []
    const calendar = mountCalendar({shell: {host: {list: () => []}, open: async () => {}, notes: () => notes, current: () => undefined, sync() {}}})
    document.body.append(calendar.element)
    const pad = n => String(n).padStart(2, '0')
    const now = new Date()
    const day = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
    window.race = {
      calendar, day,
      events: () => calendar.element.querySelector('.ardoisix-calendar-events'),
      addNote: () => notes.push(`Daily notes/${now.getFullYear()}/${pad(now.getMonth() + 1)}/${day}.md`),
      touchTabs: () => document.getElementById('note-tabs').append(document.createElement('span')),
      frames: () => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))),
    }
    window.race.first = window.race.events()
  })
  // A note tab losing its unsaved mark: same days, same notes, the button stays the same.
  await page.evaluate(async () => { window.race.touchTabs(); await window.race.frames() })
  expect(await page.evaluate(() => window.race.events() === window.race.first)).toBe(true)
  // A new daily note is shown at the next change.
  await page.evaluate(async () => { window.race.addNote(); window.race.touchTabs(); await window.race.frames() })
  await expect(page.locator(`.ardoisix-calendar .daily-day.has-note[data-day="${await page.evaluate(() => window.race.day)}"]`)).toHaveCount(1)
  await page.evaluate(() => window.race.calendar.destroy())
})
