// SPDX-License-Identifier: AGPL-3.0-or-later
export interface BrowserVault {id:string; name:string; kind:'clear'|'encrypted'}
export function listBrowserVaults(): Promise<BrowserVault[]>
