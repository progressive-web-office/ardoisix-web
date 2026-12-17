// SPDX-License-Identifier: AGPL-3.0-or-later
export {sourceTree} from './source-folder.js'
export async function importSourceFolder(name,files,origin) {
  const {connect}=await import('./storage.js')
  const store=await connect()
  try {return (await store.importFolder(name,files,origin)).descriptor.id}
  finally {store.close()}
}

export async function importDroppedDirectory(name,entry) {
  const {collectDroppedDirectory}=await import('./source-picker.js')
  return importSourceFolder(name,await collectDroppedDirectory(entry),{type:'folder',name:entry.name})
}
