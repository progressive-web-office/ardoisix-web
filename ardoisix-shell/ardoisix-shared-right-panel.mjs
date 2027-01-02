// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
import {mountNoteBacklinks} from './ardoisix-note-backlinks.js'
import {mountCalendar} from './ardoisix-calendar.js'
import {mountVaultPanels} from './ardoisix-vault-panels.js'
import {cachedLoad,summaryFromGraph} from './ardoisix-vault-panels-model.mjs'
import {indexProperties} from './browser-properties.mjs'
import {loadManyUITags} from './ardoisix-manyui-tags.mjs'
import {createManyUIBacklinks} from './ardoisix-manyui-backlinks.mjs'
import {createManyUIPanel} from './ardoisix-manyui-panel.mjs'
import {createPanelScope} from './ardoisix-panel-scope.mjs'
import {activePaneIn,createOutline,watchWorkspace} from './ardoisix-outline.mjs'
import {mountGraphView,openGlobalGraph} from './ardoisix-graph-view.mjs'
import {notebookSnapshot} from './discovery.js'

/** Only a writable notes host can create daily notes. Keep every panel scoped to this notebook. */
export function mountSharedRightPanel({container,shell,graph,loadPropertyEngine,isCurrent,dailySettings,saveDaily,backlinksInNote=()=>true,manyuiTags=()=>false,graphSettings=()=>({}),saveGraph=()=>{},say=()=>{}}) {
  if (!(container instanceof HTMLElement) || !shell?.host || typeof shell.notes !== 'function' || typeof shell.current !== 'function' || typeof shell.open !== 'function' || typeof isCurrent !== 'function') throw new TypeError('Invalid right-panel host')
  // The original shell owns this node and can still complete an old read. Detach it;
  // this panel performs its own generation-guarded read instead of moving that node.
  document.getElementById('incoming')?.remove()
  const root=document.createElement('aside')
  root.className='ardoisix-shared-right-panel'
  root.setAttribute('aria-label','Panneau des notes')
  const incoming=document.createElement('section'), heading=document.createElement('h2'), body=document.createElement('div')
  heading.textContent='Liens entrants';incoming.setAttribute('aria-label','Liens entrants');incoming.append(heading,body)
  let alive=true, panels, lastPath, request=0, lastManyUI=false
  // WEB-016: the same experimental setting draws this panel with ManyUI.
  const manyuiOn=()=>manyuiTags?.()===true
  const manyuiIncoming=createManyUIBacklinks({panel:createManyUIPanel,load:()=>loadManyUITags(),open:path=>void scope.open(path),host:Object.assign(document.createElement('div'),{className:'ardoisix-manyui-backlinks'})})
  const valid=()=>{try{return alive && isCurrent()===true}catch{return false}}
  const current=()=>valid() ? shell.current() : null
  async function snapshotFor(signal) {
    const host=shell.host
    const allowed=()=>valid() && !signal.aborted
    const listed=await host.list();if(!allowed())return null
    const guarded={listIndexable:async()=>{const ids=await host.listIndexable();return allowed()?ids:[]},
      read:async id=>{if(!allowed())return {kind:'refused'};const note=await host.read(id);return allowed()?note:{kind:'refused'}}}
    return notebookSnapshot(guarded,new Map(listed.map(({path,noteId})=>[path,noteId])),{signal})
  }
  const scopedBacklinks=typeof shell.host.listIndexable==='function' ? async (path,{signal})=>{
    const snapshot=await snapshotFor(signal)
    if (!snapshot || signal.aborted) return null
    const found=await snapshot.backlinks(path)
    if (!valid() || signal.aborted) return null
    return found.map(item=>({path:item.from,contexts:[item.context]}))
  } : undefined
  // WEB-019: the properties of the notes, read once from their saved Markdown until a note
  // changes, for the docked properties panel.
  let propertiesRead
  const properties=cachedLoad(async()=>{
    propertiesRead?.abort()
    const read=propertiesRead=new AbortController()
    const snapshot=await snapshotFor(read.signal)
    const notes=snapshot && !read.signal.aborted ? snapshot.notes() : null
    return notes && valid() && !read.signal.aborted ? indexProperties(notes,read.signal,loadPropertyEngine) : null
  })
  const forgetProperties=()=>{propertiesRead?.abort();properties.invalidate()}
  const scope=createPanelScope({graph,backlinks:scopedBacklinks,current,open:path=>shell.open(path),isCurrent:valid,clear:()=>{
    body.replaceChildren();panels?.outgoing.querySelectorAll('.ardoisix-vault-status, .ardoisix-vault-body').forEach(node=>node.replaceChildren())
  }})
  let incomingRead, mentionsRead
  const inline=mountNoteBacklinks({
    current,enabled:()=>valid() && Boolean(scopedBacklinks) && backlinksInNote(),
    viewFor:path=>Array.from(container.querySelectorAll('.note-pane[data-note-path]')).find(node=>node.dataset.notePath===path),
    open:path=>scope.open(path),
    load:path=>current()===path && path===lastPath ? incomingRead : null,
    mentions:async path=>{
      mentionsRead?.abort()
      const read=new AbortController()
      mentionsRead=read
      try {
        const snapshot=await snapshotFor(read.signal)
        if (!snapshot || read.signal.aborted || current()!==path) return null
        const result=await snapshot.mentions(path)
        return valid() && !read.signal.aborted && current()===path ? result : null
      } catch {return null}
    },
  })
  async function drawIncoming(path) {
    mentionsRead?.abort()
    incomingRead=null
    const id=++request;lastPath=path;body.replaceChildren()
    if(!path || !scopedBacklinks)return
    incomingRead=scope.backlinks(path)
    const found=await incomingRead
    if(!valid() || id!==request || current()!==path)return
    if(!found){body.textContent='Liens entrants indisponibles.';return}
    if(!found.length){manyuiIncoming.close();body.textContent='Aucun lien entrant.';return}
    if(manyuiOn() && await manyuiIncoming.draw(body,path,found))return
    if(!valid() || id!==request)return
    manyuiIncoming.close();body.replaceChildren()
    for(const item of found){const button=document.createElement('button');button.type='button';button.className='ardoisix-shared-backlink';const title=document.createElement('strong'),context=document.createElement('span');title.textContent=item.path.replace(/\.md$/i,'');context.textContent=item.contexts[0] ?? '';button.append(title,context);button.addEventListener('click',()=>void scope.open(item.path));body.append(button)}
  }
  const safeShell={host:shell.host,notes:()=>valid() ? shell.notes() : [],current,open:path=>valid() && shell.open(path),sync:()=>valid() ? shell.sync?.() : undefined}
  const calendar=mountCalendar({shell:safeShell,say,settings:dailySettings,allowCreate:()=>valid() && shell.host.documentKinds?.includes('md')===true,save:saveDaily,navigationOnly:!shell.host.documentKinds?.includes('md')})
  if (calendar) {const section=document.createElement('section');section.setAttribute('aria-label','Calendrier');section.append(calendar.element);root.append(section)}
  root.append(incoming)
  // WEB-022: the outline of the note shown in the active pane of this notebook.
  const outline=createOutline({activePane:()=>valid() ? activePaneIn(container) : null,watch:watchWorkspace(container.querySelector('.note-workspace') ?? container)})
  if(typeof graph==='function') {
    const summary=async()=>{
      const found=summaryFromGraph(await scope.graph())
      if (!found) return null
      const notes=await properties.get()
      return valid() ? {...found,properties:notes?.properties ?? null} : null
    }
    panels=mountVaultPanels({graph:{get:()=>scope.graph()},summary:{get:summary},values:async name=>{const index=valid() && await properties.get();return valid() && index ? index.values(name) : []},open:path=>scope.open(path),current,manyui:{enabled:()=>manyuiTags?.()===true,load:()=>loadManyUITags()}})
    const title=document.createElement('h2')
    title.textContent='Liens sortants'
    panels.outgoing.prepend(title)
    root.append(panels.outgoing)
  }
  // WEB-023: the graphs of the notes, from the same graph of the vault, read once until a
  // note changes: the local graph of the open note and the whole vault, docked, and the
  // whole vault in a window. The browser's graph holds no files of the vault.
  let graphs=null
  if(typeof graph==='function') {
    const graphData=cachedLoad(()=>scope.graph())
    const options=name=>({load:()=>graphData.get(),open:path=>void scope.open(path),attachments:false,
      settings:()=>graphSettings(name) ?? {},save:view=>{if(valid())saveGraph(name,view)}})
    const local=mountGraphView({...options('local'),local:true,current})
    const whole=mountGraphView(options('global'))
    graphs={local,vault:whole,data:graphData,open:()=>valid() ? openGlobalGraph(options('global')) : null}
  }
  container.append(root);panels?.start();graphs?.local.start();graphs?.vault.start()
  const poll=()=>{const path=current(),on=manyuiOn();if(path!==lastPath || on!==lastManyUI){lastManyUI=on;void drawIncoming(path)}}
  const timer=setInterval(poll,300);poll();inline.start()
  return {
    element:root,
    today:()=>calendar?.today(),openEvents:()=>calendar?.openEvents(),
    dockPanels: [
      calendar && ['calendar','Calendrier',calendar.element.parentElement],
      ['backlinks','Liens entrants',incoming],
      ['outline','Plan de la note',outline.element],
      panels && ['outgoing','Liens sortants',panels.outgoing],
      panels && ['tags','Mots-clés',panels.tags],
      panels && ['properties','Toutes les propriétés',panels.properties],
      graphs && ['graph','Graphe local',graphs.local.element],
      graphs && ['graph-global','Graphe des notes',graphs.vault.element],
    ].filter(Boolean),
    openGraph:graphs ? ()=>graphs.open() : undefined,
    refresh(){if(!alive)return;scope.invalidate();forgetProperties();graphs?.data.invalidate();lastPath=undefined;calendar?.render();poll();document.dispatchEvent(new CustomEvent('ardoisix:notes-changed'))},
    dispose(){if(!alive)return;alive=false;request++;clearInterval(timer);inline.dispose();outline.dispose();mentionsRead?.abort();incomingRead=null;scope.revoke();forgetProperties();manyuiIncoming.close();panels?.stop();graphs?.local.stop();graphs?.vault.stop();document.querySelector('dialog.ardoisix-graph-dialog')?.close();calendar?.destroy();root.replaceChildren();root.remove()},
  }
}
