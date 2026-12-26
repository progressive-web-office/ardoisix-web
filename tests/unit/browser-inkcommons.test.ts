// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// WEB-017: what the browser notebook gives the shared InkCommons preview, with a fake preview.
import {expect, test} from 'bun:test'
import {createBrowserInkCommons, type BrowserInkDeps, type DrawingLink} from '../../ardoisix-shell/browser-inkcommons.mts'
import type {InkPreviewSettings} from '../../ardoisix-shell/ardoisix-inkcommons.mts'

function fakes(overrides: Partial<BrowserInkDeps> = {}, {answer = true, deleted = true, revision = 'r1'} = {}) {
  const log: unknown[][] = []
  let given: InkPreviewSettings | undefined
  const deps: BrowserInkDeps = {
    format: () => 'inkml',
    vault: {read: async id => ({kind: 'opened', noteId: id, source: '<ink/>', revision}), deleteDrawingFile: () => null},
    shell: () => ({current: () => 'A.md', run: async (...args) => { log.push(['run', ...args]); return {ok: deleted} }}),
    active: () => true,
    say: text => { log.push(['say', text]) },
    translate: text => text,
    confirm: async name => { log.push(['confirm', name]); return answer },
    copy: async text => { log.push(['copy', text]) },
    deleted: path => { log.push(['deleted', path]) },
    mount: async settings => { given = settings; return {widget: {} as HTMLElement, dispose() {}} },
    ...overrides,
  }
  const link: DrawingLink = {holder: {} as HTMLElement, path: 'Dessins/Trait.inkml', href: '../Dessins/Trait.inkml', id: 'd1',
    read: {kind: 'opened', noteId: 'd1', source: '<ink/>', revision: 'r1'}, remove: () => ({ok: true}),
    valid: () => true, open: () => { log.push(['open']) }, edit: () => { log.push(['edit']) }}
  return {show: createBrowserInkCommons(deps), link, log, given: () => given as InkPreviewSettings}
}

test('the preview never saves over the drawing: its edit opens the drawing editor of the notebook', async () => {
  const {show, link, log, given} = fakes()
  expect(await show(link)).toBe(true)
  expect(given().canReplace).toBe(false)
  expect(given().loaded).toEqual({kind: 'ready', path: 'Dessins/Trait.inkml', source: '<ink/>', generation: 'r1'})
  expect([given().target, given().notePath]).toEqual(['../Dessins/Trait.inkml', 'A.md'])
  expect(given().actions?.map(action => action.label)).toEqual(['Ouvrir', 'Copier l’adresse'])
  await given().otherEdit?.run()
  await given().actions?.[0]?.run()
  await given().actions?.[1]?.run()
  expect(log).toEqual([['edit'], ['open'], ['copy', '../Dessins/Trait.inkml']])
  expect(await given().linked.replace('r1', '<ink/>')).toEqual({kind: 'refused'})
})

test('the drawing read stays current until the file or the document changes', async () => {
  let revision = 'r1', valid = true
  const {show, link, given} = fakes({vault: {read: async id => ({kind: 'opened', noteId: id, source: '<ink/>', revision})}})
  await show({...link, valid: () => valid})
  expect(await given().linked.isCurrent({generation: 'r1'})).toBe(true)
  revision = 'r2'
  expect(await given().linked.isCurrent({generation: 'r1'})).toBe(false)
  expect(await given().linked.load('x', 'A.md')).toMatchObject({kind: 'ready', generation: 'r2'})
  valid = false
  expect(await given().linked.load('x', 'A.md')).toEqual({kind: 'refused'})
})

test('deleting the file asks first, then deletes it against the revision read', async () => {
  const {show, link, log, given} = fakes()
  await show(link)
  expect(await given().deleteFile?.('x', 'A.md')).toBe('deleted')
  expect(log).toEqual([['confirm', 'Trait.inkml'], ['run', 'delete', 'Dessins/Trait.inkml', {noteId: 'd1', baseRevision: 'r1'}], ['deleted', 'Dessins/Trait.inkml']])
  const declined = fakes({}, {answer: false})
  await declined.show(declined.link)
  expect(await declined.given().deleteFile?.('x', 'A.md')).toBe('cancelled')
  expect(declined.log.some(entry => entry[0] === 'run')).toBe(false)
  const refused = fakes({}, {deleted: false})
  await refused.show(refused.link)
  expect(await refused.given().deleteFile?.('x', 'A.md')).toBe('failed')
  expect(refused.log.at(-1)).toEqual(['say', 'Impossible de supprimer le fichier.'])
})

test('no deletion without a vault that deletes drawings or outside the visual editor', async () => {
  const plain = fakes({vault: {read: async id => ({kind: 'opened', noteId: id, source: '<ink/>', revision: 'r1'})}})
  await plain.show(plain.link)
  expect(plain.given().deleteFile).toBeUndefined()
  const reading = fakes()
  await reading.show({...reading.link, remove: undefined})
  expect(reading.given().deleteFile).toBeUndefined()
})

test('a drawing the preview cannot show is left to the other preview; messages of a closed document are dropped', async () => {
  let active = true
  let given: InkPreviewSettings | undefined
  const {show, link, log} = fakes({mount: async settings => { given = settings; return null }, active: () => active})
  expect(await show(link)).toBe(false)
  active = false
  given?.say('Croquis enregistré.')
  expect(log).toEqual([])
})
