// SPDX-License-Identifier: AGPL-3.0-or-later
export function downloadVault(work,name,bytes) {
  const url=URL.createObjectURL(new Blob([bytes],{type:'application/octet-stream'}))
  const link=document.createElement('a')
  link.href=url
  link.download=name.replace(/[/\\:*?"<>|]/g,'_')+'.kdbx'
  work.append(link); link.click(); link.remove()
  setTimeout(()=>URL.revokeObjectURL(url),60_000)
}
