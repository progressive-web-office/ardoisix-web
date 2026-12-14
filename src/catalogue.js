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
