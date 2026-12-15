// SPDX-License-Identifier: AGPL-3.0-or-later

/** Plain-text mentions in saved Markdown. Skip properties, fenced blocks, links and inline code. */
export function unlinkedContexts(source,names) {
  const keys=[...new Set(names.map(name=>name.trim()).filter(name=>[...name].length>=2))]
  if (!keys.length) return []
  const escape=name=>name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')
  const word=new RegExp('(?<![\\p{L}\\p{N}_])(?:'+keys.map(escape).join('|')+')(?![\\p{L}\\p{N}_])','iu')
  const lines=source.split(/\r?\n/)
  let properties=lines[0]?.trim()==='---', fence
  const contexts=[]
  for (const [index,line] of lines.entries()) {
    if (properties) {
      if (index && /^(---|\.\.\.)$/.test(line.trim())) properties=false
      continue
    }
    const delimiter=/^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line)
    if (fence) {
      if (delimiter && delimiter[1][0]===fence[0] && delimiter[1].length>=fence.length && !delimiter[2].trim()) fence=null
      continue
    }
    if (delimiter) {fence=delimiter[1];continue}
    const plain=line.replace(/`+([^`]*?)`+|!?\[\[[^\]]*\]\]|!?\[[^\]]*\]\([^)]*\)/g,' ')
    if (word.test(plain)) contexts.push(line.trim().slice(0,300))
    if (contexts.length===5) break
  }
  return contexts
}
