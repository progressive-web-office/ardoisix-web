import {expect, test} from '@playwright/test'

test('choose a daily note template in the shared calendar settings', async ({page}) => {
  await page.goto('./')
  await page.evaluate(async () => {
    const {createSettingsWindow} = await import('/ardoisix-shell/ardoisix-shared-settings.js')
    const {defaultValue} = await import('/ardoisix-shell/ardoisix-settings-core.mjs')
    const values = new Map()
    window.calendarHost = {lists: 0, writes: []}
    window.ardoisixShell = {notes() {
      window.calendarHost.lists++
      return ['Templates/Daily.md', 'Notes/Other.md']
    }}
    const settings = createSettingsWindow({
      context: {},
      read: row => row.type === 'module' ? true : values.get(row.id) ?? defaultValue(row),
      write(row, value) {
        values.set(row.id, value)
        window.calendarHost.writes.push({id: row.id, scope: row.scope, value})
        return true
      }
    })
    settings.open('module:calendar')
  })
  const picker = page.getByRole('button', {name: 'Modèle des notes du jour', exact: true})
  await expect(picker).toHaveText('Modèle intégré')
  expect(await page.evaluate(() => window.calendarHost.lists)).toBe(0)
  await picker.click()
  await page.getByRole('combobox', {name: 'Rechercher une note'}).fill('Daily')
  await page.getByRole('option', {name: /Daily/}).click()
  await expect(picker).toHaveAttribute('title', 'Templates/Daily.md')
  await expect(page.locator('.ardoisix-settings-status')).toHaveText('Enregistré.')
  expect(await page.evaluate(() => window.calendarHost)).toEqual({
    lists: 1, writes: [{id: 'dailyTemplate', scope: 'vault', value: 'Templates/Daily.md'}]
  })
})
