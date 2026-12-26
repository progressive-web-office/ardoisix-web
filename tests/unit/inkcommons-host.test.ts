// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// WEB-017: the host capabilities the InkCommons plugin calls, with a fake drawing controller.
import {test} from 'bun:test'
import assert from 'node:assert/strict'
import {createInkCommonsHost, inkCommonsLabel, type InkAttachment, type InkHostSettings, type InkResult} from '../../ardoisix-shell/ardoisix-inkcommons-host.mts'

// The attachment a reading gave.
const file = (result: InkResult): InkAttachment => result.attachment as InkAttachment
// A capability the host must offer here.
function offered<T>(capability: T | undefined): T {
  if (capability === undefined) throw new Error('capability missing')
  return capability
}

const call = {signal: new AbortController().signal}
const loaded = {kind: 'ready', path: 'Attachments/sketch.inkml', source: '<ink/>', generation: '7', originalBytes: new Uint8Array([1])}

function fixture(overrides: Partial<InkHostSettings> & Record<string, unknown> = {}) {
  const log: unknown[][] = []
  let generation = '7'
  const linked = {
    isCurrent: async (preview: {generation: unknown}) => preview?.generation === generation,
    load: async (target: string, note: string) => { log.push(['load', target, note]); return {...loaded} },
    replace: async (preview: unknown, text: unknown) => { log.push(['replace', (preview as {path?: string}).path, text]); return {kind: 'saved'} },
  }
  const made = createInkCommonsHost({
    linked, loaded, target: '../Attachments/sketch.inkml', notePath: 'Notes/A.md', format: () => 'inkml',
    remove: () => { log.push(['remove']); return {ok: true} },
    deleteFile: async (href: string, note: string) => { log.push(['delete', href, note]); return 'deleted' },
    reportResult: (result: InkResult) => { log.push(['report', result.status]) },
    container: () => 'body',
    ...overrides,
  } as InkHostSettings)
  return {...made, log, switchVault: () => { generation = '8' }}
}

test('the context names the note and the vault session of the drawing read', async () => {
  const {host, context, switchVault} = fixture()
  assert.deepEqual({...context}, {vaultId: 'ardoisix', epoch: '7', noteId: 'Notes/A.md', noteRevision: null, selectionToken: null})
  assert.equal((await host.validateContext(context, call)).status, 'valid')
  assert.equal((await host.validateContext({...context}, call)).status, 'conflict')
  const aborted = new AbortController(); aborted.abort()
  assert.equal((await host.validateContext(context, {signal: aborted.signal})).status, 'cancelled')
  switchVault()
  assert.equal((await host.validateContext(context, call)).status, 'conflict')
})

test('reading returns the drawing read again, its revision being that reading', async () => {
  const {host, context, log} = fixture()
  const read = await host.readAttachment(context, 'occurrence', call)
  assert.equal(read.status, 'read')
  assert.equal(read.content, '<ink/>')
  assert.deepEqual([file(read).id, file(read).path, file(read).format], ['Attachments/sketch.inkml', 'Attachments/sketch.inkml', 'inkml'])
  assert.equal((file(read).revision as {generation: string}).generation, '7')
  assert.deepEqual(log, [['load', '../Attachments/sketch.inkml', 'Notes/A.md']])
  for (const [kind, status] of [['refused', 'conflict'], ['missing', 'failed'], ['invalid', 'failed']] as const) {
    const other = fixture({linked: {isCurrent: async () => true, load: async () => ({kind}), replace: async () => null}})
    assert.equal((await other.host.readAttachment(other.context, 'occurrence', call)).status, status)
  }
})

test('saving writes through the revision-checked replacement and maps its outcome', async () => {
  const cases: [{kind: string, copy?: string}, string][] = [[{kind: 'saved'}, 'saved'], [{kind: 'saved', copy: 'Attachments/sketch.svg'}, 'unlinked'],
    [{kind: 'conflict'}, 'conflict'], [{kind: 'refused'}, 'conflict'], [{kind: 'cancelled'}, 'cancelled'],
    [{kind: 'invalid'}, 'failed'], [{kind: 'failed'}, 'unknown']]
  for (const [answer, status] of cases) {
    const {host, context} = fixture({linked: {isCurrent: async () => true, load: async () => ({...loaded}), replace: async () => answer}})
    const read = await host.readAttachment(context, 'occurrence', call)
    const result = await offered(host.replaceAttachmentConditionally)(context, {occurrenceToken: 'occurrence', attachment: file(read), content: '<ink>2</ink>', format: 'inkml'}, call)
    assert.equal(result.status, status, JSON.stringify(answer))
    if (status === 'unlinked') assert.equal(file(result).path, 'Attachments/sketch.svg')
  }
})

test('a read-only note offers neither saving nor removal', () => {
  const {host} = fixture({readOnly: true})
  assert.equal(host.replaceAttachmentConditionally, undefined)
  assert.equal(host.removeReferenceConditionally, undefined)
  assert.equal(host.trashAttachmentConditionally, undefined)
  const reading = fixture({remove: undefined}).host
  assert.equal(typeof reading.replaceAttachmentConditionally, 'function')
  assert.equal(reading.removeReferenceConditionally, undefined)
  // A drawing the engine would not keep without loss is never saved over, but its link can go.
  const lossy = fixture({canReplace: false}).host
  assert.equal(lossy.replaceAttachmentConditionally, undefined)
  assert.equal(typeof lossy.removeReferenceConditionally, 'function')
})

test('removing the link keeps the file; a changed link is a conflict', async () => {
  const {host, context, log} = fixture()
  const read = await host.readAttachment(context, 'occurrence', call)
  assert.equal((await offered(host.removeReferenceConditionally)(context, {occurrenceToken: 'occurrence', attachment: file(read)}, call)).status, 'removed')
  assert.ok(!log.some(entry => entry[0] === 'delete'))
  const changed = fixture({remove: () => ({ok: false})})
  const again = await changed.host.readAttachment(changed.context, 'occurrence', call)
  assert.equal((await offered(changed.host.removeReferenceConditionally)(changed.context, {occurrenceToken: 'occurrence', attachment: file(again)}, call)).status, 'conflict')
})

test('deleting the file asks the native dialog once, before the link is removed', async () => {
  const {host, context, log} = fixture()
  const read = await host.readAttachment(context, 'occurrence', call)
  assert.equal(await offered(host.confirm)(context, {kind: 'delete-attachment', attachment: file(read)}), true)
  assert.equal((await offered(host.removeReferenceConditionally)(context, {occurrenceToken: 'occurrence', attachment: file(read)}, call)).status, 'removed')
  assert.equal((await offered(host.trashAttachmentConditionally)(context, file(read))).status, 'trashed')
  assert.deepEqual(log.filter(entry => entry[0] !== 'load'), [['delete', '../Attachments/sketch.inkml', 'Notes/A.md'], ['remove']])
  // Declining the native dialog keeps both the file and the link.
  const declined = fixture({deleteFile: async () => 'cancelled'})
  const kept = await declined.host.readAttachment(declined.context, 'occurrence', call)
  await offered(declined.host.confirm)(declined.context, {kind: 'delete-attachment', attachment: file(kept)})
  assert.equal((await offered(declined.host.removeReferenceConditionally)(declined.context, {occurrenceToken: 'occurrence', attachment: file(kept)}, call)).status, 'cancelled')
  assert.ok(!declined.log.some(entry => entry[0] === 'remove'))
  // Without a confirmed deletion, nothing is ever trashed.
  const plain = fixture()
  const fileRead = await plain.host.readAttachment(plain.context, 'occurrence', call)
  assert.equal((await offered(plain.host.trashAttachmentConditionally)(plain.context, file(fileRead))).status, 'failed')
  assert.equal(await offered(plain.host.confirm)(plain.context, {kind: 'flatten-overwrite', attachment: file(fileRead)}), false)
})

test('a file deleted whose link could not be removed is reported as such', async () => {
  const {host, context} = fixture({remove: () => ({ok: false})})
  const read = await host.readAttachment(context, 'occurrence', call)
  await offered(host.confirm)(context, {kind: 'delete-attachment', attachment: file(read)})
  const result = await offered(host.removeReferenceConditionally)(context, {occurrenceToken: 'occurrence', attachment: file(read)}, call)
  assert.equal(result.status, 'failed')
  assert.equal(host.message(result), 'Fichier supprimé ; le lien n’a pas pu être retiré de la note.')
})

test('every outcome the user must know is said in words', async () => {
  const {host, context} = fixture()
  const read = await host.readAttachment(context, 'occurrence', call)
  await offered(host.replaceAttachmentConditionally)(context, {occurrenceToken: 'occurrence', attachment: file(read), content: '<ink>2</ink>', format: 'inkml'}, call)
  assert.equal(host.message({status: 'saved'}), 'Croquis enregistré.')
  assert.equal(host.message({status: 'conflict'}), 'Le croquis a changé : aucune modification n’a été écrasée.')
  assert.equal(host.message({status: 'failed'}), 'Impossible d’enregistrer le croquis.')
  assert.equal(host.message({status: 'unlinked'}), 'Copie du croquis enregistrée ; le lien de la note désigne toujours le fichier original.')
  assert.equal(host.message({status: 'emptied'}), 'Le dessin serait vide. Le fichier original a été conservé.')
  assert.equal(host.message({status: 'unsupported'}), 'Édition indisponible pour ce dessin. La source est conservée.')
  assert.equal(host.message({status: 'unknown'}), 'Résultat incertain : vérifiez le croquis et la note.')
  assert.equal(host.message({status: 'cancelled'}), null)
  await offered(host.removeReferenceConditionally)(context, {occurrenceToken: 'occurrence', attachment: file(read)}, call)
  assert.equal(host.message({status: 'conflict'}), 'Le lien a changé.')
  assert.equal(host.message({status: 'failed'}), 'Impossible de retirer ce croquis de la note.')
  assert.equal(host.message({status: 'removed', attachment: 'kept'}), null)
  assert.equal(host.message({status: 'removed', attachment: 'trashed'}), 'Lien retiré et fichier supprimé.')
  assert.equal(host.message({status: 'removed', attachment: 'kept', reason: 'failed'}), 'Lien retiré ; le fichier n’a pas pu être supprimé.')
})

test('the labels of the shared preview have names in the interface language', () => {
  assert.equal(inkCommonsLabel('Play'), 'Lire le tracé')
  assert.equal(inkCommonsLabel('Pause'), 'Mettre en pause')
  assert.equal(inkCommonsLabel('Reset'), 'Revenir au début')
  assert.equal(inkCommonsLabel('Edit drawing'), 'Modifier le tracé')
  assert.equal(inkCommonsLabel('More drawing actions'), 'Actions du dessin')
  assert.equal(inkCommonsLabel('Remove from note'), 'Retirer de la note')
  assert.equal(inkCommonsLabel('Remove from note and delete file'), 'Retirer de la note et supprimer le fichier')
  assert.equal(inkCommonsLabel('1.5 / 17.0 s, Recorded timing'), '1.5 / 17.0 s, Temps enregistré')
  assert.equal(inkCommonsLabel('Something else'), null)
  const english: Record<string, string> = {'Lire le tracé': 'Play drawing', 'Temps enregistré': 'Recorded timing'}
  assert.equal(inkCommonsLabel('Play', text => english[text] ?? text), 'Play drawing')
  assert.equal(inkCommonsLabel('0.6 / 0.6 s, Recorded timing', text => english[text] ?? text), '0.6 / 0.6 s, Recorded timing')
})
