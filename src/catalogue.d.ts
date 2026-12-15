// SPDX-License-Identifier: AGPL-3.0-or-later
export interface BrowserVault {id:string; name:string; kind:'clear'|'encrypted'}
export function listBrowserVaults(): Promise<BrowserVault[]>
export interface VaultTicket {name:string;confirm(name:string):Promise<boolean>;rename(name:string):Promise<boolean>}
export interface VaultBackup {filename:string;blob:Blob;generation:string}
export interface BrowserVaultManager {
  replace(id:string,generation:string,blob:Blob,password:string):Promise<boolean>
  sync(id:string,target:string,remote:BackupRemote,options:SyncOptions):Promise<SyncOutcome>
  prepare(id:string):Promise<VaultTicket|null>
  backup(id:string):Promise<VaultBackup>
  restore(file:File,name:string,password:string):Promise<BrowserVault>
  close():void
}
export function openVaultManager():Promise<BrowserVaultManager>

export type SyncOutcome='sent'|'received'|'unchanged'|'cancelled'
export interface BackupRemote {
  read():Promise<{kind:'missing'}|{kind:'found';bytes:Uint8Array<ArrayBuffer>;revision:string}>
  write(bytes:Uint8Array<ArrayBuffer>,expected:string|null):Promise<{kind:'saved'|'unchanged';revision:string}>
}
export interface SyncOptions {
  confirm(direction:'send'|'receive'):Promise<boolean>
  password():Promise<string|null>
  handle?:FileSystemFileHandle
}
export function createGitHubBackup(options:{owner:string;repo:string;branch:string;path:string;token:string}):BackupRemote & {dispose():void}
