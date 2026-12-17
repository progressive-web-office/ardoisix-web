// SPDX-FileCopyrightText: 2026 Progressive Web Office contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import modules from './modules.js'
import {mountTableControls} from './table-controls.js'
import {bindTypedWikilinks} from './wiki-targets.js'
import {bindWikiPreview,createPreviewContent} from './wiki-preview.js'
import {mountWikiPanel,wikiRanges,changeWikiMark} from './wiki-panel.js'

const {t}=await import(modules.locale)
const tableLabels={
  addRow:'Ajouter une ligne après', addColumn:'Ajouter une colonne après',
  moveRow:'Déplacer la ligne', moveColumn:'Déplacer la colonne',
  rowDestination:'Ligne de destination', columnDestination:'Colonne de destination',
  apply:'Déplacer', cancel:'Annuler',
  unsupported:'Cette opération nécessite un tableau rectangulaire sans cellules fusionnées.',
  headerLocked:'Ce déplacement changerait la position d’une ligne d’en-tête.',
  changed:'Le tableau a changé. Sélectionnez de nouveau la cellule.',
  failed:'La commande de tableau est indisponible.',
}
function attachTableControls(editor) {
  // A distribution with native table edge controls owns them throughout its lifetime.
  if (editor.tableEdgeControls || editor.element.querySelector('[data-pwo-table-controls]')) return
  return mountTableControls({view:editor.view,root:editor.element,labels:tableLabels,
    // prosemirror-history's closeHistory plugin key in the pinned PWO bundle.
    closeHistory:tr=>tr.setMeta('closeHistory$',true),
    addAfter(axis) {
      const label=t(axis==='row'?'table.rowBelow':'table.colRight')
      const command=editor.commands().find(item=>item.label===label)
      if (!command) return false
      command.run()
      return true
    },
  })
}

/** All three views share one unsaved draft and the surrounding save session. */
export function createNotePane(initial, {reader,writer,rich,html,model}, context) {
  const element = document.createElement('div')
  element.className = 'note-pane'
  element.dataset.notePath = context.fileName()
  let source = initial, mode, editor, code, article, propertyView, richChanged = false

  const renderPreview=createPreviewContent({reader,model})
  const hover=bindWikiPreview(element,context,renderPreview)
  const wikiPanel=mountWikiPanel(context,renderPreview)
  let pointerLink, propertyTrigger, readerRequest=0
  let propertySignature, tableControls

  function locatorAt(container,anchor) {
    const href=anchor.getAttribute('href')
    const matching=[...container.querySelectorAll('a[href]')].filter(a=>a.getAttribute('href')===href)
    return {href,occurrence:matching.indexOf(anchor),label:anchor.textContent}
  }
  function visualWikiEditing(href,anchor) {
    if (!globalThis.ardoisixVault || !editor || mode!=='visual') return {}
    const view=editor.view, doc=view.state.doc
    const ranges=wikiRanges(view,href)
    let pos=view.state.selection.from
    if (anchor && view.dom.contains(anchor)) { try {pos=view.posAtDOM(anchor,0)} catch {return {}} }
    let occurrence=ranges.findIndex(r=>r.from<=pos && pos<r.to)
    if (occurrence<0) occurrence=ranges.findIndex(r=>r.from<pos && pos<=r.to)
    if (occurrence<0 && ranges.length===1) occurrence=0
    if (occurrence<0) return {}
    const locator={href,occurrence}
    const change=action=>view.isDestroyed || view.state.doc!==doc
      ? {ok:false,message:'Le lien a changé.'} : changeWikiMark(view,locator,action)
    return {edit:target=>change({kind:'edit',target}),unlink:()=>change({kind:'unlink'}),
      restoreFocus:()=>{if(!view.isDestroyed)view.focus()}}
  }
  function showVisualWiki(href,anchor) {
    hover.clear()
    if (!editor || mode!=='visual') return
    const view=editor.view, doc=view.state.doc
    const ranges=wikiRanges(view,href)
    let pos=view.state.selection.from
    if (anchor && view.dom.contains(anchor)) {
      try {pos=view.posAtDOM(anchor,0)} catch {return}
    }
    let occurrence=ranges.findIndex(r=>r.from<=pos && pos<r.to)
    if (occurrence<0) occurrence=ranges.findIndex(r=>r.from<pos && pos<=r.to)
    if (occurrence<0 && ranges.length===1) occurrence=0
    const locator={href,occurrence}
    if (!anchor && occurrence>=0) {
      const match=view.domAtPos(ranges[occurrence].from,1).node
      anchor=(match.nodeType===1 ? match : match.parentElement)?.closest('a[href]')
    }
    const change=action=>view.isDestroyed || view.state.doc!==doc
      ? {ok:false,message:'Le lien a changé.'} : changeWikiMark(view,locator,action)
    void wikiPanel.open({href,anchor,restoreFocus:()=>{if(!view.isDestroyed)view.focus()},
      ...(occurrence<0 ? {} : {edit:target=>change({kind:'edit',target}),unlink:()=>change({kind:'unlink'})})})
  }
  async function followOrShowWiki(href,anchor,editing={},panelRequested=false) {
    const mine=++readerRequest, originMode=mode
    const current=()=>mine===readerRequest && mode===originMode && (!anchor || anchor.isConnected)
    let inspection
    try { inspection=await context.inspectWiki(href) } catch { inspection={kind:'unavailable'} }
    if (!current()) return
    let initialMessage
    if (inspection.kind==='existing' && !panelRequested) {
      try {
        const result=await context.activateWiki(href,'existing')
        if (result?.ok || !current()) return
        initialMessage=result?.message
      } catch {initialMessage='Ouverture refusée.'}
      if (!current()) return
    }
    void wikiPanel.open({href,anchor,inspection,initialMessage,...editing})
  }
  function showReaderWiki(anchor,panelRequested=false) {
    hover.clear()
    const locator=locatorAt(article,anchor)
    const change=context.changeWikiFromReader
    return followOrShowWiki(locator.href,anchor,change ? {
      edit:target=>change(locator,{kind:'edit',target}),unlink:()=>change(locator,{kind:'unlink'}),
    } : {},panelRequested)
  }
  function propertyOpen(href) {
    if (!href.startsWith('wiki:')) return context.openLink?.(href) ?? false
    const anchor=propertyTrigger || document.activeElement?.closest?.('.note-properties button')
    void followOrShowWiki(href,anchor)
    return true
  }
  element.addEventListener('click',event=>{
    const button=event.target?.closest?.('.note-properties button')
    propertyTrigger=button
    if (button) setTimeout(()=>{if(propertyTrigger===button) propertyTrigger=null},0)
  },true)
  function visualAnchor(target) {
    const anchor=target?.closest?.('a[href^="wiki:"]')
    return mode==='visual' && editor?.view.dom.contains(anchor) ? anchor : null
  }
  element.addEventListener('pointerdown',event=>{pointerLink=visualAnchor(event.target)},true)
  element.addEventListener('pointercancel',()=>{pointerLink=null},true)
  function handleWiki(event) {
    const key=event.type==='keydown'
    if (key && (event.key!=='Enter' || event.isComposing || event.shiftKey)) return
    const selection=key && getSelection()
    const caret=selection?.isCollapsed && selection.anchorNode
    const caretLink=caret && (caret.nodeType===1 ? caret : caret.parentElement)?.closest('a[href^="wiki:"]')
    const a=event.target?.closest?.('a[href^="wiki:"]') ??
      (mode==='visual' && caretLink && editor?.view.dom.contains(caretLink) ? caretLink : null)
    if (mode==='reading' && article?.contains(a)) {
      event.preventDefault();event.stopImmediatePropagation()
      const wantsPreview=event.type==='contextmenu' || event.altKey ||
        event.type==='touchend' || event.pointerType==='touch' ||
        (event.type==='click' && matchMedia('(pointer:coarse)').matches)
      void showReaderWiki(a,wantsPreview)
      return
    }
    if (mode!=='visual' || !editor?.view.dom.contains(event.target)) return
    const view=editor.view
    const href=a?.getAttribute('href') || (key && view.state.selection.empty &&
      view.state.schema.marks.link.isInSet(view.state.selection.$from.marks())?.attrs.href)
    if (typeof href!=='string' || !href.startsWith('wiki:')) return
    event.preventDefault();event.stopImmediatePropagation()
    if (globalThis.ardoisixVault && event.type==='click' && !event.altKey) {
      pointerLink=null
      void followOrShowWiki(href,a?.isConnected ? a : null,visualWikiEditing(href,a?.isConnected ? a : null))
      return
    }
    showVisualWiki(href,a)
    pointerLink=null
  }
  // A mobile browser can retarget its compatibility click after the editor moves
  // the caret. Handle a completed tap on its original anchor, leaving scrolls alone.
  let touchStart
  element.addEventListener('touchstart',event=>{
    const point=event.touches[0]
    touchStart=event.touches.length===1 && visualAnchor(event.target)
      ? {anchor:visualAnchor(event.target),x:point.clientX,y:point.clientY} : null
    // This pane consumes the matching touchend. Keep the editor's generic
    // long-press timer from starting for the same gesture.
    if (touchStart) event.stopPropagation()
  },{capture:true,passive:true})
  element.addEventListener('touchcancel',()=>{touchStart=null},true)
  element.addEventListener('touchend',event=>{
    const start=touchStart,point=event.changedTouches[0]
    touchStart=null
    if (start && point && !event.touches.length && visualAnchor(event.target)===start.anchor &&
        Math.hypot(point.clientX-start.x,point.clientY-start.y)<10) handleWiki(event)
  },{capture:true,passive:false})
  for(const name of ['click','keydown','contextmenu']) element.addEventListener(name,handleWiki,true)


  function fileTitle() {
    const title = document.createElement('h1')
    title.className = 'note-file-title'
    title.textContent = context.fileName().split('/').at(-1).replace(/\.(md|markdown)$/i,'')
    return title
  }

  function noteModel() {
    const doc = reader.readMarkdown(source, globalThis.ardoisixVault?.markdownOptions?.(context.fileName()) ?? {})
    // The document reader infers meta.title from the first H1. For a note,
    // a title field belongs in the properties card only when present in YAML.
    const header = /^\uFEFF?---[ \t]*\r?\n[\s\S]*?\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/.exec(source)
    if (doc.meta.title && !(header && reader.readMarkdown(header[0]).meta.title)) delete doc.meta.title
    return doc
  }

  function snapshot() {
    if (editor && richChanged) {
      source = writer.writeMarkdown(editor.masterDocument())
      richChanged = false
    }
    return source
  }

  function renderReader() {
    const viewKind = globalThis.ardoisixVault?.viewFile?.(context.fileName())
    if (viewKind) {
      article = document.createElement('article')
      article.className = `note-reading doc-page ardoisix-${viewKind}-file`
      article.tabIndex = 0
      const column = document.createElement('div')
      column.className = 'note-reading-column'
      column.append(fileTitle(), article)
      element.replaceChildren(column)
      globalThis.ardoisixVault.showViewFile(article, source, context.fileName(), text => { source = text; context.changed() })
      return
    }
    const doc = noteModel()
    // The HTML renderer accepts fragment links. Restore only our own wiki
    // destinations on the detached fragment before it enters the live document.
    const runs = model.allParagraphs(doc.blocks).flatMap(paragraph => paragraph.runs)
    const written = new Set(runs.map(run => run.link))
    const wiki = new Map()
    let seq = 0
    for (const run of runs) {
      if (!run.link?.startsWith('wiki:') && !globalThis.ardoisixVault?.linkedDrawing?.(run.link,context.fileName())) continue
      let marker
      do { marker = '#note-reader-link-' + ++seq } while (written.has(marker))
      wiki.set(marker,run.link)
      run.link = marker
    }
    const fragment = html.blocksToDom(doc.blocks,document,globalThis.ardoisixVault?.readerImages?.(doc) ?? (()=>undefined),doc.references)
    globalThis.ardoisixVault?.codeRendered?.(fragment, model.allParagraphs(doc.blocks).filter(block => block.style === 'code').map(block => block.codeInfo ?? null))
    for (const a of fragment.querySelectorAll('a[href]')) {
      const dest = wiki.get(a.getAttribute('href'))
      if (dest) {
        a.setAttribute('href',dest)
        if (!dest.startsWith('wiki:')) a.addEventListener('click',event=>{
          event.preventDefault()
          context.openLink?.(dest)
        })
      }
    }
    for (const control of fragment.querySelectorAll('button,input,textarea,select')) control.disabled = true
    globalThis.ardoisixVault?.readerRendered?.(fragment,context.fileName())
    article = document.createElement('article')
    article.className = 'note-reading doc-page'
    article.setAttribute('aria-label','Lecture de la note')
    article.tabIndex = 0
    article.append(fragment)
    const column = document.createElement('div')
    column.className = 'note-reading-column'
    column.append(fileTitle())
    const signature = JSON.stringify([doc.meta,doc.extras?.frontMatter])
    if (signature !== propertySignature) {
      propertyView?.destroy()
      propertyView = undefined
      if (Object.keys(doc.meta).length || doc.extras?.frontMatter) {
        propertyView = new rich.DocumentEditor({...doc,blocks:[]},{...context,openLink:propertyOpen})
        propertyView.setReadOnly(true)
      }
      propertySignature = signature
    }
    const card = propertyView?.element.querySelector('.note-properties') || element.querySelector('.note-properties')
    if (card && propertyView && !card.hidden) column.append(card)
    column.append(article)
    element.replaceChildren(column)
  }

  function setMode(next) {
    if (globalThis.ardoisixVault?.readOnly || (next === 'visual' && globalThis.ardoisixVault?.viewFile?.(context.fileName()))) next = 'reading'
    if (next === mode) return
    snapshot()
    hover.clear()
    ++readerRequest
    pointerLink=null
    if (!wikiPanel.busy()) wikiPanel.close()
    tableControls?.destroy();tableControls=undefined
    editor?.destroy()
    propertyView?.destroy()
    editor = article = propertyView = propertySignature = undefined
    mode = next
    element.dataset.mode = mode
    if (mode === 'reading') return renderReader()
    if (mode === 'code') {
      code ??= document.createElement('textarea')
      code.className = 'note-source'
      code.spellcheck = false
      code.setAttribute('aria-label','Code Markdown de la note')
      if (code.value !== source) code.value = source
      code.oninput = () => {
        source = code.value
        context.changed()
      }
      element.replaceChildren(fileTitle(),code)
      code.focus()
      return
    }
    editor = new rich.DocumentEditor(noteModel(), {
      ...context, changed: () => { richChanged = true; context.changed() },
      openLink:href=>{
        if (!href.startsWith('wiki:')) return context.openLink?.(href) ?? false
        if (propertyTrigger || document.activeElement?.closest?.('.note-properties button')) return propertyOpen(href)
        const anchor=pointerLink?.getAttribute('href')===href ? pointerLink : null
        showVisualWiki(href,anchor)
        return true
      }
    })
    element.replaceChildren(editor.element)
    editor.mounted()
    globalThis.ardoisixVault?.editorMounted?.(editor, () => context.fileName(),context.mediaOrigin)
    tableControls=attachTableControls(editor)
    bindTypedWikilinks(editor)
    editor.element.querySelector('.doc-scroll').prepend(fileTitle())
    for (const field of editor.element.querySelectorAll('[contenteditable="true"]')) field.spellcheck = false
  }

  return {
    element, setMode, source:snapshot,
    renamed() {
      element.dataset.notePath=context.fileName()
      const title=element.querySelector('.note-file-title')
      if (title) title.replaceWith(fileTitle())
    },
    changeWiki(locator,change) {return changeWikiMark(editor?.view,locator,change)},
    updateReading(text) {
      if (mode !== 'reading' || text === source) return
      const top = element.scrollTop
      ++readerRequest
      hover.clear()
      if (!wikiPanel.busy()) wikiPanel.close()
      source = text
      renderReader()
      element.scrollTop = top
    },
    focus() { if (mode === 'visual') editor.focus(); else if (mode === 'code') code.focus(); else article.focus() },
    status() { return mode === 'visual' ? editor?.status() ?? '' : '' },
    find(text) {
      if (mode === 'visual') editor.find(text)
      else if (article) {
        const heading = [...article.querySelectorAll('h1,h2,h3,h4,h5,h6')].find(h=>h.textContent.trim()===text)
        heading?.scrollIntoView({block:'start'})
      }
    },
    destroy() { ++readerRequest; hover.destroy(); wikiPanel.destroy(); tableControls?.destroy(); editor?.destroy(); propertyView?.destroy(); element.remove() },
  }
}
