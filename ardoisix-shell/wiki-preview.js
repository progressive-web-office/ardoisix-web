// SPDX-FileCopyrightText: 2026 Progressive Web Office contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

const el=(tag,text)=>{
  const node=document.createElement(tag)
  if (text!==undefined) node.textContent=text
  return node
}
const heading=p=>/^h[1-6]$/.test(p.style)
const normalized=text=>text.normalize('NFC').trim().toLocaleLowerCase().replace(/[\s-]+/g,' ')

/** Render bounded, noninteractive text runs. Linked images and HTML never enter the document. */
export function createPreviewContent({reader,model}) {
  return info=>{
    if (info?.kind!=='existing' || typeof info.source!=='string') return
    const doc=reader.readMarkdown(info.source), paragraphs=model.allParagraphs(doc.blocks)
    const title=doc.meta?.title || info.path.split('/').at(-1).replace(/\.(md|markdown)$/i,'')
    const result=el('section')
    result.className='wiki-preview-content'
    result.setAttribute('aria-label','Aperçu de la note')
    result.append(el('h3',title),el('small',info.path))
    let start=0, end=paragraphs.length
    if (info.anchor) {
      const match=paragraphs.findIndex(p=>heading(p) && normalized(model.paragraphText(p))===normalized(info.anchor))
      if (match>=0) {
        start=match
        const level=Number(paragraphs[start].style[1])
        for (let i=start+1;i<end;i++) if (heading(paragraphs[i]) && Number(paragraphs[i].style[1])<=level) {end=i;break}
      }
    }
    let remaining=320, count=0
    for (let i=start;i<end && count<3 && remaining>0;i++) {
      const p=paragraphs[i], text=model.paragraphText(p)
      if (!text.trim() || (i===0 && heading(p) && text===title)) continue
      const line=el('p')
      for (const run of p.runs) {
        if (typeof run.text!=='string' || !run.text) continue
        const chars=[]
        for (const ch of run.text) {if (chars.length===remaining) break;chars.push(ch)}
        const sliced=chars.join('')
        const rendered=run.link?.startsWith('wiki:') ? el('span',sliced) : document.createTextNode(sliced)
        if (rendered.nodeType===1) rendered.className='wiki-preview-label'
        line.append(rendered)
        remaining-=chars.length
        if (!remaining) {if (sliced.length<run.text.length || i+1<end) line.append('…');break}
      }
      result.append(line);count++
    }
    if (!count) result.append(el('p','Aucun extrait de texte.'))
    const words=model.wordCount(doc).words
    const details=[words+(words===1?' mot':' mots')]
    if (info.draft) details.push('Brouillon de cet onglet')
    const timestamp=info.modifiedAt ?? info.modified
    if (typeof timestamp==='number' || typeof timestamp==='string') {
      const date=new Date(timestamp)
      if (Number.isFinite(date.getTime())) details.push((info.draft?'Dernier enregistrement le ':'Modifiée le ')+date.toLocaleString('fr-FR',{dateStyle:'medium',timeStyle:'short'}))
    }
    result.append(el('small',details.join(' · ')))
    return result
  }
}

/** A mouse/focus preview is transient and never moves the caret on appearance. */
export function bindWikiPreview(pane,{previewWiki,activateWiki},content) {
  let anchor, surface, timer, leaveTimer, generation=0
  if (!previewWiki) return {clear(){},destroy(){}}
  const signalOwner=new AbortController(), {signal}=signalOwner
  const observer=new MutationObserver(()=>{if (anchor && !anchor.isConnected) clear()})
  function clear() {
    generation++
    clearTimeout(timer);clearTimeout(leaveTimer)
    observer.disconnect()
    surface?.remove()
    surface=anchor=undefined
  }
  function position() {
    if (!anchor || !surface) return
    const rect=anchor.getBoundingClientRect(), gap=6
    const width=document.documentElement.clientWidth,height=document.documentElement.clientHeight
    const x=Math.max(gap,Math.min(rect.left,width-surface.offsetWidth-gap))
    const y=rect.bottom+gap+surface.offsetHeight<=height ? rect.bottom+gap : rect.top-surface.offsetHeight-gap
    surface.style.left=x+'px'
    surface.style.top=Math.max(gap,y)+'px'
  }
  async function show(link,request) {
    if (request!==generation || !link.isConnected) return
    const href=link.getAttribute('href')
    const current=()=>request===generation && link.isConnected && link.getAttribute('href')===href && !document.querySelector('dialog[open]')
    try {
      const info=await previewWiki(href)
      if (!current()) return
      const body=content(info)
      if (!body) return
      surface=el('aside');surface.className='wiki-hover-preview'
      const open=el('button','Ouvrir la note')
      open.type='button'
      open.onclick=async()=>{
        if (!current()) {clear();return}
        clear()
        try {await activateWiki(href,'existing')} catch { /* The owning pane reports navigation failures. */ }
      }
      surface.append(body,open)
      pane.append(surface)
      position()
    } catch { if(request===generation) clear() }
  }
  function requestPreview(link,delay) {
    if (!link || document.querySelector('dialog[open]')) return
    clearTimeout(leaveTimer)
    if (link===anchor) return
    clear();anchor=link
    observer.observe(document.body,{childList:true,subtree:true})
    const request=generation
    timer=setTimeout(()=>void show(link,request),delay)
  }
  function enter(event) {
    if (event.pointerType==='touch' || (event.type==='pointerover' && !matchMedia('(hover:hover)').matches)) return
    if (surface?.contains(event.target)) {clearTimeout(leaveTimer);return}
    requestPreview(event.target.closest?.('a[href^="wiki:"]'),event.type==='focusin'?0:280)
  }
  function caretLink() {
    const selection=getSelection(), node=selection?.anchorNode
    if (!selection?.isCollapsed || !node || !pane.contains(node)) return
    return (node.nodeType===1 ? node : node.parentElement)?.closest('.ProseMirror a[href^="wiki:"]')
  }
  pane.addEventListener('keyup',event=>{
    if (event.isComposing || !event.target.closest?.('.ProseMirror') ||
        !['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(event.key)) return
    const link=caretLink()
    if (link) requestPreview(link,0)
    else clear()
  },{signal})
  for(const name of ['input','compositionstart']) pane.addEventListener(name,clear,{signal})
  function leave(event) {
    if (!anchor || anchor.contains(event.relatedTarget) || surface?.contains(event.relatedTarget)) return
    if (anchor.contains(event.target) || surface?.contains(event.target)) {
      clearTimeout(leaveTimer)
      leaveTimer=setTimeout(clear,150)
    }
  }
  function keyboard(event) {
    if (!anchor) return
    if (event.key==='Escape') {
      const restore=surface?.contains(document.activeElement) && anchor
      clear()
      if (restore) restore.focus()
    } else if (event.key==='Tab' && !event.shiftKey && (anchor===document.activeElement || anchor===caretLink()) && surface) {
      event.preventDefault();surface.querySelector('button').focus()
    }
  }
  for(const name of ['pointerover','focusin']) pane.addEventListener(name,enter,{signal})
  for(const name of ['pointerout','focusout']) pane.addEventListener(name,leave,{signal})
  document.addEventListener('keydown',keyboard,{signal})
  window.addEventListener('resize',position,{signal})
  pane.addEventListener('scroll',position,{signal,capture:true})
  return {clear,destroy(){clear();signalOwner.abort()}}
}
