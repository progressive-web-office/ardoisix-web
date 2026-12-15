// SPDX-License-Identifier: AGPL-3.0-or-later
export function sameOrigin(a,b) {
  return a?.type==='folder' && b?.type==='folder' ? a.name===b.name :
    a?.type==='git' && b?.type==='git' && a.url===b.url && a.branch===b.branch
}
export function compareTrees(previous,next) {
  const prior=new Map([...previous.records,...previous.assets].map(file=>[file.path,file]))
  const counts={added:0,modified:0,removed:0}
  for(const file of [...next.records,...next.assets]) {
    const old=prior.get(file.path)
    if (!old) {counts.added++;continue}
    prior.delete(file.path)
    if (typeof file.source==='string') {
      file.noteId=old.noteId
      if (file.source===old.source) file.revision=old.revision
      else counts.modified++
    } else if (file.bytes.length!==old.bytes.length || file.bytes.some((b,i)=>b!==old.bytes[i])) counts.modified++
  }
  counts.removed=prior.size
  return counts
}
