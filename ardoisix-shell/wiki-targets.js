// SPDX-FileCopyrightText: 2026 Progressive Web Office contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** A bare target is created beside its source. Explicit paths start at the notebook root. */
export function proposedPath(target, from) {
  const name = target.replace(/\.(md|markdown)$/i,'')
  if (!name || name.length>240 || /[\\\u0000-\u001f:#|\[\]]/.test(name) ||
      name.split('/').some(part=>!part.trim() || /^\.{1,2}$/.test(part))) return
  const dir = from.slice(0,from.lastIndexOf('/')+1)
  return (name.includes('/') ? name : dir+name)+'.md'
}

export function wikiTarget(href) {
  const ref = href.slice(5).replace(/^!/,'')
  const hash = ref.indexOf('#')
  return hash<0 ? {name:ref,anchor:''} : {name:ref.slice(0,hash),anchor:ref.slice(hash+1)}
}

/** Index one authorised snapshot per batch, without adding presentation to Markdown. */
export function watchWikiLinks(root, snapshot) {
  if (!snapshot) return Object.assign(()=>{},{destroy(){}})
  let version = 0, timer, destroyed=false
  function schedule() {
    if (destroyed) return
    const mine = ++version
    clearTimeout(timer)
    timer = setTimeout(async()=>{
      const links = [...root.querySelectorAll('a[href^="wiki:"]')].map(link=>({
        link, from:link.closest('[data-note-path]')?.dataset.notePath,
        name:wikiTarget(link.getAttribute('href')).name,
      })).filter(item=>item.from && item.name)
      if (!links.length) return
      try {
        const notes = await snapshot()
        for (const {link,from,name} of links) {
          const id = await notes.resolve(name,from)
          if (mine!==version) return
          if (!link.isConnected) continue
          link.classList.toggle('wiki-missing',!id)
          if (id) {
            link.removeAttribute('aria-description')
            if (link.title==='Note à créer') link.removeAttribute('title')
          } else {
            link.title = 'Note à créer'
            link.setAttribute('aria-description','Note à créer')
          }
        }
      } catch { /* An unavailable index cannot establish a missing target. */ }
    },60)
  }
  const containsWiki = node => node.nodeType===1 &&
    (node.matches('a[href^="wiki:"]') || node.querySelector('a[href^="wiki:"]'))
  const observer=new MutationObserver(records=>{
    if (records.some(r=>r.type==='attributes' || [...r.addedNodes].some(containsWiki))) schedule()
  })
  observer.observe(root,{childList:true,subtree:true,attributes:true,attributeFilter:['href']})
  schedule.destroy=()=>{destroyed=true;++version;clearTimeout(timer);observer.disconnect()}
  return schedule
}

/** Complete a freshly typed closing bracket with one ProseMirror transaction. */
export function bindTypedWikilinks(editor) {
  // DocumentEditor in the pinned PWO build owns this ProseMirror EditorView.
  const view = editor.view
  const finish = () => queueMicrotask(()=>{
    if (view.isDestroyed || view.composing) return
    const {state} = view
    const {$from,empty} = state.selection
    if (!empty || !$from.parent.isTextblock || $from.parent.attrs.style==='code') return
    const before = $from.nodeBefore
    if (!before?.isText || before.marks.some(mark=>['code','link','rawHtml'].includes(mark.type.name))) return
    const match = /(?<![!\\])\[\[([^#[\]|\n]+)(#[^\[\]|\n]+)?(?:\|([^\[\]|\n]+))?\]\]$/.exec(before.text)
    if (!match) return
    const name = match[1].trim()
    if (!name) return
    const ref = name+(match[2]||'')
    const label = match[3]?.trim() || (match[2] ? name+' > '+match[2].slice(1) : name)
    const mark = state.schema.marks.link.create({href:'wiki:'+ref})
    const link = state.schema.text(label,mark.addToSet(before.marks))
    view.dispatch(state.tr.replaceWith($from.pos-match[0].length,$from.pos,link).removeStoredMark(mark.type))
  })
  view.dom.addEventListener('input',e=>{ if (!e.isComposing && e.data?.endsWith(']')) finish() })
  view.dom.addEventListener('compositionend',finish)
}
