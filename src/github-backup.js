// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later

// Whole-file transport. The caller owns authorization, format validation and drafts.
export const GITHUB_BACKUP_LIMIT = 16 * 1024 * 1024
export class GitHubBackupError extends Error {
  constructor(code) { super(code); this.code = code }
}
const fail = code => { throw new GitHubBackupError(code) }
const sha = value => typeof value === 'string' && /^[0-9a-f]{40}$/.test(value)
const segment = s => typeof s === 'string' && s.length > 0 && s !== '.' && s !== '..' && !/[\x00-\x1f\x7f\\/]/.test(s)
const encode = bytes => {
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}
const decode = text => {
  if (typeof text !== 'string') fail('invalid-response')
  const clean = text.replace(/[\r\n]/g, '')
  if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(clean) || clean.length > Math.ceil(GITHUB_BACKUP_LIMIT / 3) * 4) fail('invalid-response')
  let s
  try { s = atob(clean) } catch { fail('invalid-response') }
  return Uint8Array.from(s, c => c.charCodeAt(0))
}
async function blobHash(bytes) {
  const header = new TextEncoder().encode(`blob ${bytes.length}\0`)
  const data = new Uint8Array(header.length + bytes.length)
  data.set(header); data.set(bytes, header.length)
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-1', data)), n => n.toString(16).padStart(2, '0')).join('')
}

// A session represents exactly one explicitly selected branch and backup path.
// token is retained only in this closure; dispose() makes the session unusable.
export function createGitHubBackup({owner, repo, branch, path, token, fetch: request = globalThis.fetch}) {
  const parts = typeof path === 'string' ? path.split('/') : []
  if (!segment(owner) || !segment(repo) || typeof branch !== 'string' || !branch.split('/').every(segment) || !parts.length || !parts.every(segment) || !/\.(?:kdbx|ardoisix\.json)$/i.test(path) || typeof token !== 'string' || !token || typeof request !== 'function') fail('invalid-input')
  const root = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`
  const branchUrl = branch.split('/').map(encodeURIComponent).join('/')
  let secret = token, busy = false, disposed = false
  token = ''
  async function api(endpoint, method = 'GET', body, updating = false) {
    if (disposed) fail('disposed')
    let response
    try {
      response = await request(root + endpoint, {method, redirect:'error', cache:'no-store', credentials:'omit', headers:{Accept:'application/vnd.github+json', Authorization:`Bearer ${secret}`, 'X-GitHub-Api-Version':'2022-11-28', ...(body ? {'Content-Type':'application/json'} : {})}, ...(body ? {body:JSON.stringify(body)} : {})})
    } catch { fail(updating ? 'outcome-unknown' : 'network') }
    if (disposed) fail(updating ? 'outcome-unknown' : 'disposed')
    if (!response.ok) {
      if (updating && (response.status === 409 || response.status === 422)) fail('conflict')
      if (updating && response.status >= 500) fail('outcome-unknown')
      fail(response.status === 401 || response.status === 403 ? 'access-denied' : 'remote-error')
    }
    try { return await response.json() } catch { fail(updating ? 'outcome-unknown' : 'invalid-response') }
  }
  async function head() {
    const ref = await api(`/git/ref/heads/${branchUrl}`)
    if (!sha(ref?.object?.sha) || ref.object.type !== 'commit') fail('invalid-response')
    const commit = await api(`/git/commits/${ref.object.sha}`)
    if (!sha(commit?.tree?.sha)) fail('invalid-response')
    return {commit:ref.object.sha, tree:commit.tree.sha}
  }
  async function entry(tree) {
    for (let i = 0; i < parts.length; i++) {
      const listing = await api(`/git/trees/${tree}`)
      if (!Array.isArray(listing?.tree) || listing.truncated) fail('invalid-response')
      const matches = listing.tree.filter(item => item.path === parts[i])
      if (matches.length > 1) fail('invalid-response')
      if (!matches.length) return null
      const item = matches[0]
      if (!sha(item.sha)) fail('invalid-response')
      if (i === parts.length - 1) {
        if (item.type !== 'blob' || !['100644','100755'].includes(item.mode)) fail('unsupported-entry')
        return item
      }
      if (item.type !== 'tree' || item.mode !== '040000') fail('unsupported-entry')
      tree = item.sha
    }
  }
  async function commit(base, bytes, message) {
    if (disposed) fail('disposed')
    const body = {query:'mutation Backup($input: CreateCommitOnBranchInput!) { createCommitOnBranch(input: $input) { commit { oid } } }', variables:{input:{branch:{repositoryNameWithOwner:`${owner}/${repo}`, branchName:branch}, expectedHeadOid:base.commit, message:{headline:message}, fileChanges:{additions:[{path, contents:encode(bytes)}]}}}}
    let response, result
    try { response = await request('https://api.github.com/graphql', {method:'POST', redirect:'error', cache:'no-store', credentials:'omit', headers:{Accept:'application/vnd.github+json', Authorization:`Bearer ${secret}`, 'Content-Type':'application/json'}, body:JSON.stringify(body)}) }
    catch { fail('outcome-unknown') }
    if (disposed) fail('outcome-unknown')
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) fail('access-denied')
      fail('outcome-unknown')
    }
    try { result = await response.json() } catch { fail('outcome-unknown') }
    if (disposed) fail('outcome-unknown')
    if (result?.errors?.length) {
      if (!result.data?.createCommitOnBranch && result.errors.every(error => error.type === 'STALE_DATA')) fail('conflict')
      fail('outcome-unknown')
    }
    if (!sha(result?.data?.createCommitOnBranch?.commit?.oid)) fail('outcome-unknown')
  }
  async function exclusive(operation) {
    if (disposed) fail('disposed')
    if (busy) fail('busy')
    busy = true
    try { return await operation() } finally { busy = false }
  }
  return {
    dispose() { disposed = true; secret = '' },
    read() { return exclusive(async () => {
      const base = await head(), item = await entry(base.tree)
      if (!item) return {kind:'missing'}
      const blob = await api(`/git/blobs/${item.sha}`)
      if (blob?.encoding !== 'base64' || blob.sha !== item.sha || !Number.isSafeInteger(blob.size) || blob.size < 0 || blob.size > GITHUB_BACKUP_LIMIT) fail('invalid-response')
      const bytes = decode(blob.content)
      if (bytes.length !== blob.size || await blobHash(bytes) !== item.sha) fail('invalid-response')
      if (disposed) fail('disposed')
      return {kind:'found', revision:item.sha, bytes}
    }) },
    write(bytes, expectedRevision, message = 'Update Ardoisix backup') { return exclusive(async () => {
      if (!(bytes instanceof Uint8Array) || bytes.length > GITHUB_BACKUP_LIMIT || !(expectedRevision === null || sha(expectedRevision)) || typeof message !== 'string' || !message.trim() || message.length > 200) fail('invalid-input')
      const stable = bytes.slice(), base = await head(), item = await entry(base.tree)
      if ((item?.sha ?? null) !== expectedRevision) fail('conflict')
      const revision = await blobHash(stable)
      if (disposed) fail('disposed')
      if (item?.sha === revision) return {kind:'unchanged', revision}
      await commit(base, stable, message)
      return {kind:'saved', revision}
    }) }
  }
}
