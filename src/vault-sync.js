// SPDX-License-Identifier: AGPL-3.0-or-later
function conflict() {
  return Object.assign(new Error('Vault versions diverged'),{code:'conflict'})
}

async function digest(bytes) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('')
}

export function syncVault(store,id,target,remote,options) {
  async function exchange() {
    const local=await store.backupVault(id)
    const bytes=new Uint8Array(await local.blob.arrayBuffer())
    const localHash=await digest(bytes)
    const other=await remote.read()
    const remoteHash=other.kind==='found' ? await digest(other.bytes) : null
    let base=await store.syncBase(id,target)
    if (options.handle && base && !(await base.handle?.isSameEntry(options.handle))) base=undefined

    let generation=local.generation
    let agreed=remoteHash ?? localHash
    let outcome='unchanged'
    if (localHash!==remoteHash && !(base && base.generation===generation && base.digest===remoteHash)) {
      if (base && (remoteHash===null || (base.digest!==remoteHash && base.generation!==generation))) throw conflict()
      // A previously unknown non-empty file is only adopted after explicit consent.
      const receive=other.kind==='found' && (!base || base.digest!==remoteHash)
      if (receive) {
        if (!await options.confirm('receive')) return 'cancelled'
        const password=local.filename.endsWith('.kdbx') ? await options.password() : ''
        if(password===null) return 'cancelled'
        const checked=await remote.read()
        if(checked.kind!=='found' || checked.revision!==other.revision) throw conflict()
        generation=await store.replaceFromBackup(id,generation,new Blob([other.bytes]),password)
        if (!generation) throw conflict()
        agreed=remoteHash
        outcome='received'
      } else {
        if (!await options.confirm('send')) return 'cancelled'
        const fresh=await store.backupVault(id)
        if (fresh.generation!==generation) throw conflict()
        await remote.write(bytes,other.kind==='found'?other.revision:null)
        agreed=localHash
        outcome='sent'
      }
    }
    await store.recordSync(id,target,generation,agreed,options.handle)
    return outcome
  }
  return navigator.locks.request('ardoisix-sync:'+id,{ifAvailable:true},lock=>{
    if (!lock) throw conflict()
    return exchange()
  })
}
