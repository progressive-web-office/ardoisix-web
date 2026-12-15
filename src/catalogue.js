// SPDX-License-Identifier: AGPL-3.0-or-later
import {catalogue,openDatabase} from './vault-database.js'

/** Public launcher metadata. No note records or credentials are read. */
export async function listBrowserVaults() {
  const db=await openDatabase()
  try {
    const store=db.transaction('notebook','readonly').objectStore('notebook')
    const vaults=await catalogue(store)
    return vaults.map(({id,name,kind})=>({id,name,kind}))
  } finally {db.close()}
}

/** One connection per open management dialog. The caller closes it on dismissal. */
export async function openVaultManager() {
  const {connect}=await import('./storage.js')
  const store=await connect()
  const {syncVault}=await import('./vault-sync.js')
  return {
    sync:(id,target,remote,options)=>syncVault(store,id,target,remote,options),
    replace:async(id,generation,blob,password)=>Boolean(await store.replaceFromBackup(id,generation,blob,password)),
    prepare:store.prepareVaultRemoval,backup:store.backupVault,close:store.close,
    async restore(file,name,password) {
      const session=file.name.toLowerCase().endsWith('.kdbx')
        ? await store.importEncrypted(file,password,name) : await store.restoreClear(file,name)
      return session.descriptor
    }}
}
export {createGitHubBackup} from './github-backup.js'
