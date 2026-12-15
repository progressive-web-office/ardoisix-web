// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {createGitHubBackup, GITHUB_BACKUP_LIMIT} from '../src/github-backup.js'

const oid = n => n.repeat(40)
const digest = bytes => createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex')
const data = text => new TextEncoder().encode(text)
function fixture(initial = null) {
  let bytes = initial, head = oid('a'), calls = [], race = false, lost = false
  const json = (body, status=200) => new Response(JSON.stringify(body), {status, headers:{'content-type':'application/json'}})
  const fetch = async (url, init) => {
    assert.equal(new URL(url).origin, 'https://api.github.com')
    assert.equal(init.redirect, 'error')
    assert.equal(init.credentials, 'omit')
    assert.equal(init.headers.Authorization, 'Bearer synthetic-token')
    calls.push({url, init})
    if (url.endsWith('/git/ref/heads/main')) return json({object:{type:'commit',sha:head}})
    if (url.includes('/git/commits/')) return json({tree:{sha:oid('b')}})
    if (url.includes('/git/trees/')) return json({truncated:false,tree:bytes === null ? [] : [{path:'backup.kdbx', type:'blob', mode:'100644', sha:digest(bytes)}]})
    if (url.includes('/git/blobs/')) return json({sha:digest(bytes),size:bytes.length,encoding:'base64',content:Buffer.from(bytes).toString('base64')})
    if (url.endsWith('/graphql')) {
      const {variables:{input}} = JSON.parse(init.body)
      assert.equal(input.branch.repositoryNameWithOwner, 'test/repo')
      assert.equal(input.branch.branchName, 'main')
      assert.equal(input.expectedHeadOid, head)
      if (race) return json({data:{createCommitOnBranch:null},errors:[{type:'STALE_DATA'}]})
      bytes = new Uint8Array(Buffer.from(input.fileChanges.additions[0].contents,'base64'))
      head = oid('c')
      if (lost) throw Error('connection lost after server committed')
      return json({data:{createCommitOnBranch:{commit:{oid:head}}}})
    }
    throw Error('Unexpected request')
  }
  return {fetch, calls, race:()=>{race=true}, lost:()=>{lost=true}, current:()=>bytes}
}
const open = mock => createGitHubBackup({owner:'test',repo:'repo',branch:'main',path:'backup.kdbx',token:'synthetic-token',fetch:mock.fetch})
const rejects = (promise, code) => assert.rejects(promise, error => error.code === code)

test('create, read and update opaque bytes, with expected blob SHA', async () => {
  const m=fixture(), s=open(m), first=new Uint8Array([0,255,1,13,10])
  assert.deepEqual(await s.read(),{kind:'missing'})
  assert.deepEqual(await s.write(first,null),{kind:'saved',revision:digest(first)})
  assert.deepEqual(await s.read(),{kind:'found',revision:digest(first),bytes:first})
  const next=data('nouveau')
  assert.deepEqual(await s.write(next,digest(first)),{kind:'saved',revision:digest(next)})
  assert.deepEqual(await s.write(next,digest(next)),{kind:'unchanged',revision:digest(next)})
})
test('refuse existing creation and stale blob before mutation', async () => {
  const m=fixture(data('existing')), s=open(m)
  await rejects(s.write(data('new'),null),'conflict')
  await rejects(s.write(data('new'),oid('f')),'conflict')
  assert.equal(m.calls.some(call=>call.url.endsWith('/graphql')),false)
})
test('atomic head conflict is refused without retry', async () => {
  const m=fixture(data('old')), s=open(m); m.race()
  await rejects(s.write(data('new'),digest(data('old'))),'conflict')
  assert.deepEqual(m.current(),data('old'))
  assert.equal(m.calls.filter(call=>call.url.endsWith('/graphql')).length,1)
})
test('a lost mutation response has unknown outcome, no retry', async () => {
  const m=fixture(), s=open(m); m.lost()
  await rejects(s.write(data('new'),null),'outcome-unknown')
  assert.deepEqual(m.current(),data('new'))
  assert.equal(m.calls.filter(call=>call.url.endsWith('/graphql')).length,1)
})
test('revocation while mutation is in flight leaves its outcome unknown', async () => {
  const m=fixture(); let release, reached
  const started=new Promise(resolve=>{reached=resolve})
  const fetch=async (url,init)=>{
    if(url.endsWith('/graphql')) { reached(); await new Promise(resolve=>{release=resolve}) }
    return m.fetch(url,init)
  }
  const s=open({...m,fetch}), writing=s.write(data('new'),null)
  await started; s.dispose(); release()
  await rejects(writing,'outcome-unknown')
  await rejects(s.read(),'disposed')
})
test('reject invalid input, oversized data and use after disposal', async () => {
  const m=fixture(), s=open(m)
  await rejects(s.write(new Uint8Array(GITHUB_BACKUP_LIMIT+1),null),'invalid-input')
  assert.throws(()=>createGitHubBackup({owner:'test',repo:'repo',branch:'main',path:'../x.kdbx',token:'x'}),{code:'invalid-input'})
  s.dispose(); await rejects(s.read(),'disposed')
  assert.equal(m.calls.length,0)
})
test('reject misleading blob data and non-regular file', async () => {
  const m=fixture(data('old'))
  const fetch=async (url,init)=>{
    const r=await m.fetch(url,init), body=await r.json()
    if(url.includes('/git/blobs/')) body.content=Buffer.from('bad').toString('base64')
    return new Response(JSON.stringify(body),{status:200})
  }
  const s=open({...m,fetch}); await rejects(s.read(),'invalid-response')
  const m2=fixture(data('old'))
  const fetch2=async (url,init)=>{
    const r=await m2.fetch(url,init), body=await r.json()
    if(url.includes('/git/trees/')) body.tree[0].mode='120000'
    return new Response(JSON.stringify(body),{status:200})
  }
  await rejects(open({...m2,fetch:fetch2}).read(),'unsupported-entry')
})
