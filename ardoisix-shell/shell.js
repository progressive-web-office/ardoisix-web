// SPDX-FileCopyrightText: 2026 Progressive Web Office contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import modules from './modules.js'
import {createAttachmentNavigation, showAttachmentEntry} from './ardoisix-attachment-tabs.mjs'
import {createDockLayout} from './dock-layout.js'
import {mountNoteTabs} from './notes-tabs.js'
import {prepareTabClosure} from './tab-close.mjs'
import {mountTreeActions} from './tree-actions.js'
import {mountNotebookPlugins} from './notebook-plugins.js'
import {proposedPath,watchWikiLinks,wikiTarget} from './wiki-targets.js'
import {mountReadingSplit} from './reading-split.js'
import {createNotePane} from './note-pane.js'
import {mountDiscovery} from './discovery.js'
import {createSaveSession} from './host.mjs'

import {mountVaults,orderTree} from './vault-workspace.js'
import {mountLibraryControls} from './library-controls.js'

export async function mountNotebook(host) {
  // In this synthetic notebook, detached file inputs must not open a device picker.
  if (globalThis.ardoisixVault?.suppressFilePickers !== false) for(const method of ['click','showPicker']) {
    const original=HTMLInputElement.prototype[method]
    if(typeof original==='function') HTMLInputElement.prototype[method]=function(...args) {
      if(this.type!=='file') return original.apply(this,args)
    }
  }
  return mountVaults(host,mountWorkspace)
}

async function mountWorkspace(host,vaults,changeVault,restored) {
  const elements=new Map([...document.body.querySelectorAll('[id]')].map(el=>[el.id,el]))
  const $=id=>elements.get(id)
  const life=new AbortController()
  const capture={capture:true,signal:life.signal}
  const vaultName=vaults.listVaults().find(v=>v.id===vaults.currentVault()).name
  document.querySelector('.library h1').textContent=vaultName
  let library,selectedFolder=''

  const say = text => { $('status').textContent = text }
  const index = new Map((await host.list()).map(({path,noteId})=>[path,noteId]))
  if (/Mac|iPad|iPhone/.test(navigator.platform)) $('find').querySelector('kbd').textContent = '⌘ K'
  const discovery = mountDiscovery({host, catalog:index, openNote})
  const updateWikiLinks = watchWikiLinks(document.querySelector('.note-workspace'),discovery.linkSnapshot)
  const pluginRoot = $('notebook-plugins')
  const wide = matchMedia('(min-width:1320px)')
  const positionPlugins = () => {
    if (globalThis.ardoisixVault) return
    const parent = wide.matches ? $('notebook') : (document.querySelector('.library-scroll') ?? document.querySelector('.library'))
    if (parent !== pluginRoot.parentElement && !pluginRoot.querySelector('dialog[open]')) parent.append(pluginRoot)
  }
  positionPlugins()
  wide.addEventListener('change',positionPlugins)
  pluginRoot.addEventListener('close',positionPlugins,true)
  if (globalThis.ardoisixVault) pluginRoot.hidden = true
  const plugins = globalThis.ardoisixVault ? {select() {}, refresh() {}, destroy() {}} : mountNotebookPlugins(pluginRoot,{
    host:{
      list:()=>host.list(), listIndexable:async()=>Array.from(await host.listIndexable?.() ?? []),
      read:id=>host.read(id),
    },
    openNote:async noteId=>{
      for (const [path,id] of index) if (noteId === id) return openNote(path)
    },
  })
  const entries=new Map()
  let tabs,secondaryTabs,activeGroup='main',closingTabs=false,fileBusy=false
  let mode = globalThis.ardoisixVault?.readOnly ? 'reading' : 'visual'
  let pane, session, explorer, current, navigating = false, history = [], position = -1
  let selectionRevision=0
  const attachments=createAttachmentNavigation({entries,group:()=>activeGroup,
    busy:()=>life.signal.aborted || navigating || closingTabs || composing || fileBusy,
    navigating:value=>{navigating=value},session:()=>session,save,show:showEntry})
  const entryForPath=path=>entries.get(index.get(path)) ?? attachments.byPath(path)
  function openAttachmentLink(href, from) {
    if (from!==current) return false
    const revision=selectionRevision, entry=entries.get(index.get(from)), draft=entry?.generation
    const valid=()=>!life.signal.aborted && current===from && revision===selectionRevision && entry?.generation===draft
    return globalThis.ardoisixVault?.openAttachmentLink?.(href,from,valid) === true
  }
  const dock=createDockLayout($('note-tabs'),$('view'),path=>{
    const entry=entryForPath(path)
    if (entry && entry.session!==session && !navigating && !closingTabs && !composing) void showEntry(entry)
  })
  const [fs,reader,writer,rich,palette,locale,html,model] = await Promise.all(['fs','reader','writer','document','palette','locale','html','model'].map(key=>import(modules[key])))
  const paneModules = {reader,writer,rich,html,model}
  const split = mountReadingSplit({
    modules:paneModules, activePath:()=>current, draft:()=>pane.source(),
    tabDraft:path=>{
      const entry=entries.get(index.get(path))
      return entry?.session.state().dirty ? entry.pane.source() : undefined
    }, resolve:resolveLink, inspectWiki, previewWiki, changeWikiInEditor, say,
    read:async path=>{
      const id = index.get(path)
      if (!id) return
      const note = await host.read(id)
      if (note?.kind === 'opened' && note.noteId === id && typeof note.source === 'string') return note.source
    },
  })
  locale.setLocale('fr',{persist:false})
  const treeStore = new fs.MemoryProvider('demo','Carnet',Object.fromEntries([...index.keys()].map(path=>[path,''])))
  for (const dir of await host.listFolders?.() ?? []) await treeStore.mkdir(dir)
  const treeReader = {capabilities:{write:false,persistentAccess:false},label:'Carnet',list:path=>treeStore.list(path),read:path=>treeStore.read(path)}
  const nameOf = path => path.split('/').at(-1).replace(/\.md$/i,'')
  const labels = {saved:globalThis.ardoisixVault?'Enregistré dans le coffre':'Enregistré en mémoire',clean:globalThis.ardoisixVault?'Enregistré dans le coffre':'Enregistré en mémoire',failed:'Échec de la sauvegarde · brouillon conservé',refused:'Écriture refusée · brouillon conservé',conflict:'Version en conflit · brouillon conservé',busy:'Sauvegarde en cours', 'draft-unavailable':'Terminez la saisie avant d’enregistrer'}
  function showArea(area) {
    $('notebook').dataset.mobileArea=area
    for (const button of $('mobile-areas').children) button.setAttribute('aria-pressed',String(button.dataset.area===area))
  }
  for (const button of $('mobile-areas').children) button.onclick=()=>showArea(button.dataset.area)
  showArea('editor')
  function refresh() {
    globalThis.ardoisixVault?.refreshStart?.()
    const state=session?.state()
    $('save').disabled=!state?.dirty || state.pending
    $('back').disabled=position<=0; $('next').disabled=position>=history.length-1
    $('words').textContent=pane?.status() ?? ''
    const all=[...entries.values()]
    dock.refresh(all.some(e=>e.group==='secondary'),activeGroup)
    for (const [group,bar] of [['main',tabs],['secondary',secondaryTabs]]) {
      const shown=dock.visible(group)
      bar?.render(all.filter(e=>e.group===group).map(e=>({id:e.id,path:e.path,dirty:e.session?.state().dirty ?? false,pinned:e.pinned})),entryForPath(shown)?.id)
    }
    for (const button of $('note-modes').children) button.disabled=!pane || !!entryForPath(current)?.attachment
  }
  async function saveEntry(entry) {
    const result=await entry.session.save()
    if (entries.get(entry.id)!==entry) return false
    const dirty=entry.session.state().dirty
    say(result.kind==='saved' && dirty ? 'Autres modifications à enregistrer' : (labels[result.kind] ?? result.kind))
    if (result.kind==='saved') {
      globalThis.ardoisixVault?.panelChanged?.()
      if (current) void discovery.showBacklinks(current)
      updateWikiLinks()
      void plugins.refresh()
    }
    refresh()
    return !dirty && ['clean','saved'].includes(result.kind)
  }
  async function save() {
    return !session || saveEntry(entries.get(session.state().noteId))
  }
  function newEntry(path,opened,group=activeGroup) {
    const entry={id:opened.noteId,path,group,mode,pinned:false,generation:0}
    const isActive=()=>session===entry.session
    entry.pane=createNotePane(opened.source,paneModules,{
      changed:()=>{
        entry.session?.changed(++entry.generation)
        if (isActive()) {say('Modifications en cours');if (!composing) split.draftChanged()}
        refresh()
        globalThis.ardoisixVault?.autosave?.(entry.id,()=>entries.get(entry.id)===entry && !composing ? saveEntry(entry) : false,
          ()=>entries.get(entry.id)===entry && entry.session?.state().dirty===true)
      },
      statusChanged:refresh, fileName:()=>entry.path,
      mediaOrigin:()=>({noteId:entry.id,baseRevision:entry.session?.state().baseRevision}),
      embedFile:target=>globalThis.ardoisixVault?.embedFile ? globalThis.ardoisixVault.embedFile(target,entry.path) : Promise.resolve(undefined),      linkPreview:!globalThis.ardoisixVault,      renderEmbed:(target,bytes,info)=>globalThis.ardoisixVault?.renderEmbed?.(target,bytes,info),      linkedFiles:()=>globalThis.ardoisixVault?.linkedFiles?.(entry.path), choose:async()=>null, notify:say,
      completions:kind=>kind==='link' && typeof host.listIndexable==='function' ? [...index.keys()].map(path=>path.replace(/\.md$/i,'')) : [],
      previewWiki:href=>previewWiki(href,entry.path),
      inspectWiki:href=>inspectWiki(href,entry.path),
      activateWiki:(href,kind)=>follow(href,entry.path,kind),
      changeWikiFromReader:(locator,change)=>changeWikiInEditor(entry.path,locator,change),
      openLink:href=>{
        if (openAttachmentLink(href,entry.path) || globalThis.ardoisixVault?.openLink?.(href)) return true
        void follow(href,entry.path);return true},
    })
    entry.session=createSaveSession({host,noteId:entry.id,opened,readDraft:()=>{
      if (isActive() && composing) throw Error('Composition in progress')
      return {source:entry.pane.source(),revision:entry.generation}
    },onState:refresh})
    return entry
  }
  function releaseEntry(entry) {
    entry.session.close()
    entry.pane.destroy()
    entries.delete(entry.id)
  }
  function emptyEditor() {
    ++selectionRevision
    pane?.suspend?.()
    current=pane=session=undefined
    globalThis.ardoisixVault?.panelChanged?.()
    activeGroup='main'
    $('path').textContent='Aucune note ouverte'
    $('backlinks').replaceChildren()
    explorer.setCurrent(undefined)
    split.reset()
    void plugins.select(undefined)
    refresh()
    void library?.refresh()
  }
  async function showEntry(entry,at) {
    showArea('editor')
    ++selectionRevision
    if (pane!==entry.pane) pane?.suspend?.()
    activeGroup=entry.group
    current=entry.path;session=entry.session;pane=entry.pane
    if (!entry.attachment) mode=entry.mode
    globalThis.ardoisixVault?.panelChanged?.()
    dock.place(entry)
    pane.setMode(mode)
    if (entry.attachment) return showAttachmentEntry(entry,{split,pathLabel:$('path'),backlinks:$('backlinks'),explorer,plugins,refresh,say})
    for (const button of $('note-modes').children) button.setAttribute('aria-pressed',String(button.dataset.mode===mode))
    split.noteOpened()
    void plugins.select(entry.id)
    if (at!==undefined) position=at
    else if (history[position]!==current) {history=history.slice(0,position+1);history.push(current);position=history.length-1}
    $('path').textContent=current.replace(/\.md$/i,'').split('/').join('  /  ')
    void discovery.showBacklinks(current)
    explorer.setCurrent(current)
    if (vaults.getSettings().autoReveal) await explorer.reveal(current)
    if (life.signal.aborted || session!==entry.session) return
    void library?.refresh()
    say(session.state().dirty?(globalThis.ardoisixVault?'Brouillon non enregistré':'Brouillon en mémoire'):(globalThis.ardoisixVault?'Enregistré dans le coffre':'Enregistré en mémoire'))
    refresh()
  }
  async function openNote(path,at,keepDraft=false,group=activeGroup) {
    if (life.signal.aborted || navigating || closingTabs || composing || !index.has(path)) return false
    navigating=true
    try {
      if (path!==current && !keepDraft && session?.state().dirty && !await save()) return false
      const id=index.get(path), opened=await host.read(id)
      if (opened?.kind!=='opened' || opened.noteId!==id || typeof opened.source!=='string' || typeof opened.revision!=='string') {
        say('Ouverture refusée');return false
      }
      let entry=entries.get(id)
      if (entry && !entry.session.state().dirty && entry.session.state().baseRevision!==opened.revision) {
        const {pinned,group:originalGroup}=entry
        releaseEntry(entry);entry=newEntry(path,opened,originalGroup);entry.pinned=pinned;entries.set(id,entry)
      }
      if (!entry) {entry=newEntry(path,opened,group);entries.set(id,entry)}
      if (session===entry.session && dock.visible(entry.group)===path) {showArea('editor');pane.focus();return true}
      if (!keepDraft) entry.mode=mode
      await showEntry(entry,at)
      return true
    } catch {say('Ouverture impossible');return false}
    finally {navigating=false}
  }
  let composing=false
  document.addEventListener('compositionstart',e=>{if(globalThis.ardoisixVault&&e.target.closest?.('dialog'))return;composing=true;split.pause()},capture)
  document.addEventListener('compositionend',e=>{if(globalThis.ardoisixVault&&e.target.closest?.('dialog'))return;composing=false;split.draftChanged()},capture)
  explorer=new fs.Explorer({provider:treeReader,root:vaultName,
    strings:{tree:'Arborescence des notes',empty:'Aucune note',readOnly:'',sortBy:'Trier',showCurrent:'Afficher la note ouverte'},
    icon:entry=>entry.kind==='directory'?'▸':'✎',onOpen:entry=>void openNote(entry.path),onError:say,
  })
  $('tree').append(explorer.element)
  const ordering=orderTree($('tree'),()=>vaults.getSettings().sort)
  $('tree').addEventListener('click',event=>{
    const row=event.target.closest('.fs-entry')
    if (row) selectedFolder=row.classList.contains('fs-directory') ? row.dataset.path : ''
  },capture)
  function setMode(next) {
    if (!pane || entryForPath(current)?.attachment || composing || navigating) return
    if (next===mode) {if (mode==='code') pane.focus();return}
    pane.setMode(next)
    mode = next
    entries.get(session.state().noteId).mode=next
    for (const choice of $('note-modes').children) choice.setAttribute('aria-pressed',String(choice.dataset.mode === mode))
    refresh()
  }
  for (const button of $('note-modes').querySelectorAll('button')) button.onclick = () => setMode(button.dataset.mode)
  async function changeWikiInEditor(path,locator,change) {
    if (path !== current && !await openNote(path)) return {ok:false,message:'Impossible d’ouvrir la note en édition.'}
    setMode('visual')
    if (path !== current || mode !== 'visual') return {ok:false,message:'Édition indisponible.'}
    return pane.changeWiki(locator,change)
  }
  $('back').onclick=()=>void openNote(history[position-1],position-1)
  $('next').onclick=()=>void openNote(history[position+1],position+1)
  $('save').onclick=()=>void save()
  const theme=$('theme')
  function displaySettings() {
    const settings=vaults.getSettings()
    document.body.dataset.style=settings.style
    document.body.dataset.ardoisixTheme=settings.style
    theme.value=settings.theme
    if (settings.theme==='system') delete document.documentElement.dataset.theme
    else document.documentElement.dataset.theme=settings.theme
    $('notebook').classList.toggle('show-wiki-brackets',settings.showWikiBrackets)
    // The wikilink panel may be a top-level dialog, outside the notebook element.
    document.body.classList.toggle('show-wiki-brackets',settings.showWikiBrackets)
    ordering.sort()
  }
  async function configure(patch) {
    const result=vaults.configure(patch)
    if (!result.ok) return result
    displaySettings()
    globalThis.ardoisixVault?.configured?.(patch)
    if (patch.autoReveal && current) await explorer.reveal(current)
    void library?.refresh()
    return result
  }
  theme.onchange=()=>void configure({theme:theme.value})
  if (globalThis.ardoisixVault) globalThis.ardoisixShell=Object.freeze({configure,settings:vaults.getSettings,host,
    notes:()=>[...index.keys()],current:()=>current,open:path=>openNote(path),openAttachment:attachments.open,
    canUpdate:()=>!navigating&&!closingTabs&&!fileBusy&&!composing&&!submit.disabled&&![...entries.values()].some(e=>e.session.state().dirty||e.session.state().pending),
    inspect:path=>inspectFile(path),run:(...args)=>runFile(...args),idOf:path=>index.get(path),
    async sync(){
      const listed=new Map((await host.list()).map(({path,noteId})=>[path,noteId]))
      for (const path of [...index.keys()]) if (!listed.has(path)) {index.delete(path);await treeStore.remove(path).catch(()=>{})}
      for (const [path,noteId] of listed) if (index.get(path)!==noteId) {index.set(path,noteId);await treeStore.write(path,new Blob([]))}
      for (const dir of await host.listFolders?.() ?? []) await treeStore.mkdir(dir).catch(()=>{})
      await explorer.refresh();void library?.refresh();updateWikiLinks();void plugins.refresh()
    },
    newNoteIn(folder){selectedFolder=folder;$('new').click()},
    reveal:path=>explorer.reveal(path),
    async reload(paths){
      while (fileBusy||navigating||closingTabs||composing) await new Promise(done=>setTimeout(done,25))
      const order=[...entries.keys()]
      for (const path of new Set(paths)) {
        const id=index.get(path), old=entries.get(id)
        if (!old) continue
        const state=old.session.state()
        if (state.dirty||state.pending) continue
        const opened=await host.read(id)
        if (opened?.kind!=='opened'||opened.noteId!==id||typeof opened.source!=='string'||typeof opened.revision!=='string'||entries.get(id)!==old) continue
        if (opened.revision===state.baseRevision&&opened.source===old.pane.source()) continue
        const active=session===old.session, shown=dock.visible(old.group)===old.path
        const {pinned,group,mode:kept}=old
        releaseEntry(old)
        const entry=newEntry(old.path,opened,group);entry.pinned=pinned;entry.mode=kept;entries.set(id,entry)
        if (active) await showEntry(entry,position)
        else if (shown) {dock.place(entry);entry.pane.setMode(kept)}
      }
      const kept=order.filter(id=>entries.has(id)).map(id=>[id,entries.get(id)])
      for (const [id,entry] of entries) if (!order.includes(id)) kept.push([id,entry])
      entries.clear();for (const [id,entry] of kept) entries.set(id,entry)
      refresh()
    },
    async changeFolder(from,action,perform){
      if (fileBusy||closingTabs||navigating||composing) return {ok:false,message:'Une opération est déjà en cours.'}
      fileBusy=true
      try {
        const inside=path=>path===from||path.startsWith(from+'/')
        const open=[...entries.values()].filter(entry=>inside(entry.path))
        if (open.some(entry=>entry.session.state().pending)) return {ok:false,message:'Enregistrement en cours. Réessayez.'}
        if (action==='delete'&&open.some(entry=>entry.session.state().dirty)) return {ok:false,message:'Enregistrez les brouillons du dossier avant de le supprimer.'}
        const result=await perform()
        if (result?.kind==='renamed') {
          const to=result.path, move=path=>inside(path)?to+path.slice(from.length):path
          for (const [path,id] of [...index]) if (inside(path)) {index.delete(path);index.set(move(path),id)}
          history=history.map(move)
          for (const entry of open) {
            if (entry.attachment) {
              if (entry.session===session) emptyEditor()
              releaseEntry(entry)
            } else {
              const old=entry.path
              entry.path=move(old)
              entry.pane.renamed()
              await split.catalogChanged(old,entry.path)
            }
          }
          if (current&&inside(current)) {current=move(current);$('path').textContent=current.replace(/\.md$/i,'').split('/').join('  /  ')}
          if (from!==to) await treeStore.move(from,to).catch(()=>{})
          if (inside(selectedFolder)) selectedFolder=move(selectedFolder)
        } else if (result?.kind==='deleted') {
          for (const path of [...index.keys()]) if (inside(path)) index.delete(path)
          const before=history.slice(0,position+1).filter(path=>!inside(path))
          history=history.filter(path=>!inside(path));position=before.length-1
          for (const entry of open) {releaseEntry(entry);await split.catalogChanged(entry.path)}
          if (current&&inside(current)) emptyEditor()
          await treeStore.remove(from,{recursive:true}).catch(()=>{})
          for (const group of new Set(open.map(entry=>entry.group))) await fillVacancy(group)
          if (inside(selectedFolder)) selectedFolder=''
        } else return {ok:false,result}
        explorer.setCurrent(current)
        await explorer.refresh()
        if (!current) {const fallback=history[position] ?? index.keys().next().value;if (fallback) await openNote(fallback,history[position]===fallback?position:undefined)}
        updateWikiLinks();void plugins.refresh();if (current) void discovery.showBacklinks(current);refresh();void library?.refresh()
        return {ok:true,result}
      } finally {fileBusy=false}
    }})
  displaySettings()
  function findNote(){void palette.openPalette(document.body,[...index.keys()].map(id=>({label:nameOf(id),keywords:id,where:'Notes',path:id.split('/'),run:()=>void openNote(id)})),{label:'Rechercher une note',placeholder:'Titre ou dossier…',flat:globalThis.ardoisixVault?10:20,limit:globalThis.ardoisixVault?10:undefined})}
  $('find').onclick=findNote
  // Pasted and dropped files are outside this demo's in-memory notebook.
  document.addEventListener('click',event=>{
    if (event.target instanceof HTMLInputElement && event.target.type==='file') event.preventDefault()
    const link=event.target.closest?.('a[href]')
    if (!link) return
    event.preventDefault()
    if (link.matches('[href^="wiki:"]') && link.closest('.ProseMirror, .note-reading')) return
    if (pane?.element.contains(link)) {
      const href=link.getAttribute('href')
      if (!event.altKey && openAttachmentLink(href,current)) event.stopPropagation()
      else void follow(href,current)
    }
  },capture)
  document.addEventListener('paste',e=>{if(e.clipboardData?.files.length&&!globalThis.ardoisixVault?.insertsFiles?.(e.target)){e.preventDefault();e.stopImmediatePropagation()}},capture)
  document.addEventListener('drop',e=>{if(e.dataTransfer?.files.length&&!globalThis.ardoisixVault?.insertsFiles?.(e.target)){e.preventDefault();e.stopImmediatePropagation()}},capture)
  async function inspectWiki(href, from) {
    const {name,anchor} = wikiTarget(href)
    const existing = await discovery.resolve(name,from)
    if (existing) return {kind:'existing',path:existing,anchor}
    const path = proposedPath(name,from)
    if (path && discovery.linkSnapshot && typeof host.createAt==='function') {
      const stem = name.replace(/\.(md|markdown)$/i,'').toLowerCase()
      const listed = (await host.list()).some(({path})=>
        (stem.includes('/') ? path.replace(/\.(md|markdown)$/i,'') : nameOf(path)).toLowerCase()===stem)
      if (!listed) return {kind:'missing',path,anchor}
    }
    return {kind:'unavailable'}
  }
  async function previewWiki(href,from) {
    const target=await inspectWiki(href,from)
    if (life.signal.aborted) return {kind:'unavailable'}
    if (target.kind!=='existing') return target
    const id=index.get(target.path)
    const opened=await host.read(id)
    if (life.signal.aborted || index.get(target.path)!==id || opened?.kind!=='opened' ||
        opened.noteId!==id || typeof opened.source!=='string') return {kind:'unavailable'}
    const entry=entries.get(id)
    const draft=entry?.session.state().dirty===true
    return {...target,source:draft ? entry.pane.source() : opened.source,draft,modifiedAt:opened.modifiedAt ?? opened.modified}
  }
  async function resolveLink(href, from, expected='existing') {
    if (href?.startsWith('wiki:')) {
      const target = await inspectWiki(href,from)
      if (target.kind==='existing') return {id:target.path,anchor:target.anchor}
      if (target.kind!=='missing' || expected!=='missing') throw Error('unavailable')
      const result = await host.createAt(target.path)
      if (!['exists','created'].includes(result?.kind) || typeof result.noteId!=='string' ||
          result.path?.toLowerCase()!==target.path.toLowerCase()) throw Error('create-refused')
      await registerNote(result)
      return {id:result.path,anchor:target.anchor}
    }
    if (!href || /^[a-z][a-z0-9+.-]*:|^[/#]/i.test(href)) return
    const root = 'https://notebook.invalid/'
    const url = new URL(href,new URL(from,root))
    const id = decodeURIComponent(url.pathname.slice(1))
    if (url.origin === new URL(root).origin && index.has(id)) return {id,anchor:decodeURIComponent(url.hash.slice(1))}
  }
  async function follow(href, from, expected='existing') {
    try {
      if (from!==current) return {ok:false,message:'La note ouverte a changé.'}
      if (expected==='missing' && session?.state().dirty && !await save())
        return {ok:false,message:'Sauvegarde refusée. Le lien reste dans votre brouillon.'}
      if (from!==current) return {ok:false,message:'La note ouverte a changé.'}
      const target = await resolveLink(href,from,expected)
      if (!target || current!==from) return {ok:false,message:'Lien indisponible.'}
      if (!await openNote(target.id)) return {ok:false,message:'Impossible d’ouvrir la note. Votre brouillon est conservé.'}
      if (target.anchor) pane.find(target.anchor)
      return {ok:true}
    } catch (error) {
      const message = error?.message==='create-refused' ? 'Création de la note refusée.'
        : error?.message==='unavailable' ? 'Note introuvable ou inaccessible.' : 'Ouverture du lien impossible.'
      if (current===from) say(message)
      return {ok:false,message}
    }
  }
  async function registerNote(result) {
    index.set(result.path,result.noteId)
    globalThis.ardoisixVault?.panelChanged?.()
    await treeStore.write(result.path,new Blob([]))
    await explorer.refresh()
    void library?.refresh()
    updateWikiLinks()
    void plugins.refresh()
    if (current) void discovery.showBacklinks(current)
  }
  const fileMethods={duplicate:'duplicateNote',rename:'renameNote',delete:'deleteNote'}
  async function inspectFile(path) {
    const id=index.get(path)
    if (!id) return {ok:false,message:'Note indisponible.'}
    const note=await (host.statNote ? host.statNote(id) : host.read(id))
    if (!['stat','opened'].includes(note?.kind) || note.noteId!==id || (note.path && note.path!==path))
      return {ok:false,message:'Accès à la note refusé.'}
    const actions=['open','right','copy']
    if (await host.canMutateNote?.(id))
      for (const [action,method] of Object.entries(fileMethods)) if (typeof host[method]==='function') actions.push(action)
    if (/\.(svg|inkml)$/i.test(path) && host.deleteDrawingFile && !actions.includes('delete')) actions.push('delete')
    return {ok:true,token:{noteId:id,baseRevision:note.revision},actions}
  }
  async function runFile(action,path,token,name) {
    if (fileBusy || closingTabs || navigating || composing) return {ok:false,message:'Une opération est déjà en cours.'}
    fileBusy=true
    try {
      const now=await inspectFile(path)
      if (!now.ok || !now.actions.includes(action) || now.token.noteId!==token.noteId)
        return {ok:false,message:'Action refusée.'}
      if (now.token.baseRevision!==token.baseRevision)
        return {ok:false,message:'Version modifiée. Fermez puis rouvrez le menu.'}
      if (action==='open') return {ok:Boolean(await openNote(path)),message:'Ouverture refusée. Brouillon conservé.'}
      if (action==='right') return await split.show(path)
      if (action==='copy') return {ok:true}
      const args={...token}
      const entry=entries.get(token.noteId)
      if (entry) {
        const state=entry.session.state()
        if (state.pending || state.baseRevision!==token.baseRevision)
          return {ok:false,message:'Version modifiée. Brouillon conservé.'}
        if (action==='delete' && state.dirty)
          return {ok:false,message:'Enregistrez le brouillon avant de supprimer la note.'}
        if ((action==='duplicate' || globalThis.ardoisixVault && action==='rename') && state.dirty) {
          if (!await saveEntry(entry)) return {ok:false,message:'Sauvegarde refusée. Brouillon conservé.'}
          args.baseRevision=entry.session.state().baseRevision
        }
      }
      if (action==='rename') args.name=name
      const drawingDeletion=action==='delete' && /\.(svg|inkml)$/i.test(path) && host.deleteDrawingFile
      if (drawingDeletion && entry) return {ok:false,message:'Fermez l’onglet du dessin avant de supprimer son fichier.'}
      const result=await host[drawingDeletion?'deleteDrawingFile':fileMethods[action]](args)
      const success={duplicate:'created',rename:'renamed',delete:'deleted'}
      if (result?.kind!==success[action]) {
        const reason={conflict:'Version modifiée. Rouvrez le menu.',exists:'Ce nom existe déjà.',invalid:'Nom de note invalide.'}
        return {ok:false,message:reason[result?.kind] ?? 'Action refusée. La note est conservée.'}
      }
      if (action==='duplicate') {
        await registerNote(result)
        await explorer.reveal(result.path)
        say('Copie créée · '+result.path)
        return {ok:true,focusPath:result.path}
      }
      index.delete(path)
      if (action==='rename') {
        index.set(result.path,result.noteId)
        history=history.map(entry=>entry===path?result.path:entry)
        if (entry) {
          entry.session.renamed(args.baseRevision,result.revision)
          entry.path=result.path
          entry.pane.renamed()
        }
        if (current===path) {
          current=result.path
          $('path').textContent=current.replace(/\.md$/i,'').split('/').join('  /  ')
        }
        if (path!==result.path) await treeStore.move(path,result.path)
      } else {
        const before=history.slice(0,position+1).filter(entry=>entry!==path)
        history=history.filter(entry=>entry!==path)
        position=before.length-1
        await treeStore.remove(path)
        if (entry) releaseEntry(entry)
        if (current===path) emptyEditor()
        if (entry) await fillVacancy(entry.group)
      }
      if (action==='delete' || result.path!==path) await split.catalogChanged(path,action==='rename'?result.path:undefined)
      explorer.setCurrent(current)
      await explorer.refresh()
      if (action==='rename') await explorer.reveal(result.path)
      if (!current) {
        const fallback=history[position] ?? index.keys().next().value
        if (fallback) await openNote(fallback,history[position]===fallback?position:undefined)
        else say('')
      }
      updateWikiLinks()
      void plugins.refresh()
      if (current) void discovery.showBacklinks(current)
      refresh()
      void library?.refresh()
      return {ok:true,focusPath:action==='rename'?result.path:current}
    } catch {
      return {ok:false,message:'Opération impossible. Vérifiez le carnet avant de réessayer.'}
    } finally {fileBusy=false}
  }
  const treeActions=mountTreeActions($('tree'),{inspect:inspectFile,run:runFile})
  const groupEntries=group=>[...entries.values()].filter(e=>e.group===group)
  async function readable(entry) {
    if (entry.attachment) return !life.signal.aborted && entry.pane.alive()
    const opened=await host.read(entry.id)
    return opened?.kind==='opened' && opened.noteId===entry.id
  }
  async function fillVacancy(group) {
    if (dock.visible(group)) return
    for (const entry of groupEntries(group).reverse()) {
      if (await readable(entry)) {dock.place(entry);entry.pane.setMode(entry.mode);return entry}
    }
  }
  function moves(id) {
    const entry=entries.get(id)
    if (!entry) return []
    const order=groupEntries(entry.group), pos=order.indexOf(entry)
    const result=[]
    if (entry.group!=='main') result.push(['main','Déplacer vers le volet principal'])
    if (entry.group==='main' || dock.direction()!=='right') result.push(['right','Placer dans un volet à droite'])
    if (entry.group==='main' || dock.direction()!=='bottom') result.push(['bottom','Placer dans un volet en bas'])
    if (pos>0) result.push(['earlier','Reculer l’onglet'])
    if (pos+1<order.length) result.push(['later','Avancer l’onglet'])
    return result
  }
  async function moveTab(id,where) {
    const entry=entries.get(id)
    if (!entry || navigating || closingTabs || fileBusy || composing || entry.session.state().pending)
      return {ok:false,message:'Terminez l’opération en cours.'}
    fileBusy=true
    try {
      if (!moves(id).some(([key])=>key===where) || !await readable(entry)) return {ok:false,message:'Déplacement refusé. Brouillon conservé.'}
      if (where==='earlier' || where==='later') {
        const all=[...entries.values()],group=groupEntries(entry.group)
        const other=group[group.indexOf(entry)+(where==='later'?1:-1)]
        const a=all.indexOf(entry), b=all.indexOf(other)
        all[a]=other;all[b]=entry
        entries.clear()
        for (const tab of all) entries.set(tab.id,tab)
        refresh()
        return {ok:true}
      }
      const from=entry.group
      entry.group=where==='main'?'main':'secondary'
      dock.orient(where)
      dock.place(entry)
      if (from!==entry.group) await fillVacancy(from)
      await showEntry(entry)
      return {ok:true}
    } finally {fileBusy=false}
  }
  async function closeTabs(kind,id) {
    if (closingTabs || navigating || fileBusy || composing) return {ok:false,message:'Une opération est déjà en cours.'}
    closingTabs=true
    try {
      const owner=entries.get(id)?.group
      const result=await prepareTabClosure(groupEntries(owner),kind,id)
      if (!result.ok) {
        const failed=entries.get(result.id)
        if (failed && failed.session!==session && (await host.read(failed.id))?.kind==='opened') await showEntry(failed)
        const message=labels[result.kind] ?? 'Fermeture impossible. Vos onglets sont conservés.'
        say(message)
        return {ok:false,message}
      }
      const activeId=session?.state().noteId
      const remaining=[...entries.values()].filter(e=>!result.ids.includes(e.id))
      const next=remaining.find(e=>e.id===id) ?? remaining.filter(e=>e.group===owner).at(-1) ?? remaining.at(-1)
      // Recheck the next editor's read grant before rendering its retained draft.
      const showNext=result.ids.includes(activeId) && next && await readable(next)
      if (result.ids.some(key=>entries.get(key)?.session.state().dirty || entries.get(key)?.session.state().pending))
        return {ok:false,message:'Une note a changé. Vos onglets sont conservés.'}
      for (const key of result.ids) releaseEntry(entries.get(key))
      await fillVacancy(owner)
      if (result.ids.includes(activeId)) {
        emptyEditor()
        if (showNext) await showEntry(next)
      }
      refresh()
      if (current) void discovery.showBacklinks(current)
      updateWikiLinks()
      void plugins.refresh()
      return {ok:true}
    } catch {return {ok:false,message:'Fermeture impossible. Vérifiez vos brouillons.'}}
    finally {closingTabs=false}
  }
  async function createNamedNote(input) {
    const name=input.trim()
    if (!name || name.length>90 || /[/\\]/.test(name) || /^\.{1,2}$/.test(name)) return {kind:'invalid'}
    return selectedFolder && host.createAt ? host.createAt(selectedFolder+'/'+name+'.md') : host.create(name)
  }
  let draggedTab
  function endDrag() {
    draggedTab=undefined
    tabs?.clearMarker();secondaryTabs?.clearMarker()
  }
  document.addEventListener('keydown',e=>{if (e.key==='Escape') endDrag()},capture)
  async function dropTab(id,group,beforeId) {
    const entry=entries.get(id), before=entries.get(beforeId)
    if (!entry || (beforeId!==undefined && before?.group!==group) || fileBusy || navigating || closingTabs || composing)
      return {ok:false,message:'Déplacement indisponible.'}
    if (before===entry) return {ok:true}
    fileBusy=true
    try {
      if (!await readable(entry)) return {ok:false,message:'Déplacement refusé.'}
      const original=entry.group, active=session===entry.session
      const next=[...entries.values()].filter(e=>e!==entry)
      next.splice(before ? next.indexOf(before) : next.length,0,entry)
      entries.clear()
      for (const item of next) entries.set(item.id,item)
      entry.group=group
      if (original!==group) {
        entry.pane.element.remove()
        if (active || !dock.visible(group)) dock.place(entry)
        await fillVacancy(original)
        if (active) await showEntry(entry)
      }
      refresh()
      return {ok:true}
    } finally {fileBusy=false}
  }
  const tabHost=group=>({
    moves,move:moveTab,dragging:()=>draggedTab,endDrag,
    beginDrag:id=>{if (entries.has(id) && !fileBusy && !closingTabs && !composing) {draggedTab=id;return true}return false},
    drop:(id,before)=>dropTab(id,group,before),
    select:async id=>{
      const entry=entries.get(id)
      const ok=entry?.attachment ? await attachments.select(entry,()=>entries.get(id)===entry && !life.signal.aborted)
        : await openNote(entry?.path,undefined,true)
      return {ok,message:'Ouverture refusée.'}
    },
    open:async path=>({ok:await openNote(path,undefined,true,group),message:'Ouverture refusée.'}),
    list:()=>host.list(),
    create:typeof host.create==='function' ? async name=>{
      if (navigating || composing || closingTabs || fileBusy) return {ok:false,message:'Une opération est déjà en cours.'}
      fileBusy=true
      try {
        const note=await createNamedNote(name)
        if (note?.kind!=='created') return {ok:false,message:note?.kind==='exists'?'Cette note existe déjà.':'Création refusée. Votre brouillon est conservé.'}
        await registerNote(note)
        return {ok:await openNote(note.path,undefined,true,group),message:'Note créée. Son ouverture a été refusée.'}
      } finally {fileBusy=false}
    } : undefined,
    close:closeTabs,
    pin:id=>{
      const entry=entries.get(id)
      if (!entry || closingTabs) return {ok:false,message:'Onglet indisponible.'}
      entry.pinned=!entry.pinned
      refresh()
      return {ok:true}
    },
    right:id=>{const entry=entries.get(id);return entry?split.show(entry.path):{ok:false,message:'Note indisponible.'}},
  })
  tabs=mountNoteTabs($('note-tabs'),tabHost('main'))
  secondaryTabs=mountNoteTabs(dock.groups.secondary.tabs,tabHost('secondary'),{panel:dock.groups.secondary.view,label:'Onglets du deuxième volet'})
  const dialog=$('new-note'), title=$('new-title')
  $('new').hidden=typeof host.create!=='function'
  $('new').onclick=()=>{title.value='';$('new-location').textContent=selectedFolder || vaultName;dialog.querySelector('.feedback').textContent='';dialog.showModal();title.focus()}
  $('cancel-new').onclick=()=>dialog.close()
  const submit=$('create-note')
  title.onkeydown=e=>{if(e.key==='Enter' && !e.isComposing){e.preventDefault();submit.click()}}
  submit.onclick=async()=>{
    if(submit.disabled) return
    submit.disabled=true
    try {
      const result=await createNamedNote(title.value)
      if(result.kind!=='created'){dialog.querySelector('.feedback').textContent=result.kind==='exists'?'Ce titre existe déjà.':'Création refusée.';return}
      await registerNote(result)
      dialog.close();await openNote(result.path)
    } catch {dialog.querySelector('.feedback').textContent='Création impossible.'}
    finally {submit.disabled=false}
  }
  library=mountLibraryControls(document.querySelector('.library'),{
    vaults:vaults.listVaults,currentVault:vaults.currentVault,
    switchVault:id=>changeVault({id}),createVault:name=>changeVault({name}),
    activePath:()=>current,list:()=>host.list(),open:path=>openNote(path),
    bookmarks:vaults.listBookmarks,bookmark:(path,on)=>vaults.setBookmark(index.get(path),on),
    getTheme:()=>vaults.getSettings().theme,getSettings:vaults.getSettings,configure,
    sort:sort=>configure({sort}),reveal:autoReveal=>configure({autoReveal}),
    collapse:()=>explorer.collapseAll(),newNote:()=>$('new').click(),
    newFolder:host.createFolder ? async name=>{
      const path=selectedFolder ? selectedFolder+'/'+name : name
      const result=await host.createFolder(path)
      if (result.kind!=='created') return {ok:false,message:result.kind==='exists'?'Ce dossier existe déjà.':'Création du dossier refusée.'}
      await treeStore.mkdir(result.path)
      await explorer.reveal(result.path)
      say('Dossier créé · '+result.path)
      return {ok:true}
    } : undefined,
  })
  positionPlugins()
  await explorer.refresh()
  const paths=[...index.keys()]
  if (restored) {
    dock.orient(restored.direction)
    for (const tab of restored.tabs) {
      if (!await openNote(tab.path,undefined,true,tab.group)) continue
      entries.get(index.get(tab.path)).pinned=tab.pinned
      setMode(tab.mode)
    }
    for (const path of restored.shown ?? []) if (path) await openNote(path,undefined,true)
    if (restored.active) await openNote(restored.active,undefined,true)
    if (!session) emptyEditor()
    refresh()
  } else if (paths.length) {
    for (const path of paths.filter(path=>path.includes('/')).slice(0,4)) await explorer.reveal(path)
    await openNote(paths[0])
  } else {emptyEditor();say('')}
  return {
    async prepareLeave() {
      if (navigating || closingTabs || fileBusy || composing || submit.disabled) return {ok:false,message:'Terminez l’opération en cours.'}
      for (const entry of entries.values()) {
        if (!entry.attachment && !await saveEntry(entry)) return {ok:false,message:labels[entry.session.state().lastResult] ?? 'Sauvegarde impossible. Brouillon conservé.'}
      }
      if ([...entries.values()].some(e=>e.session.state().dirty || e.session.state().pending))
        return {ok:false,message:'Une note a changé. Votre brouillon est conservé.'}
      return {ok:true,view:{active:index.has(current)?current:undefined,direction:dock.direction(),shown:['main','secondary'].map(group=>dock.visible(group)).filter(path=>index.has(path)),tabs:[...entries.values()].filter(entry=>!entry.attachment).map(({path,mode,pinned,group})=>({path,mode,pinned,group}))}}
    },
    dispose() {
      life.abort()
      wide.removeEventListener('change',positionPlugins)
      pluginRoot.removeEventListener('close',positionPlugins,true)
      discovery.destroy();updateWikiLinks.destroy?.();ordering.destroy()
      split.reset();plugins.destroy();treeActions.destroy();library.destroy()
      for (const entry of entries.values()) releaseEntry(entry)
    },
  }
}
