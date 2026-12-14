// SPDX-License-Identifier: AGPL-3.0-or-later
export const legacyVaultId='current'
const original = {id:legacyVaultId, name:'Mon carnet', kind:'encrypted'}
export const read = request => new Promise((resolve,reject) => {
  request.onsuccess = () => resolve(request.result)
  request.onerror = () => reject(request.error)
})

export async function catalogue(store) {
  const [saved, legacy] = await Promise.all([read(store.get('catalogue')), read(store.getKey('current'))])
  return saved ?? (legacy ? [original] : [])
}

export async function openDatabase() {
  const request=indexedDB.open('ardoisix-web-v1',1)
  request.onupgradeneeded=()=>request.result.createObjectStore('notebook')
  const db=await read(request)
  db.onversionchange=()=>db.close()
  return db
}
