// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
import {mountCalendar} from './ardoisix-calendar.js'
import {mountVaultPanels} from './ardoisix-vault-panels.js'
import {createPanelScope} from './ardoisix-panel-scope.mjs'
import {notebookSnapshot} from './discovery.js'

/** Only a writable notes host can create daily notes. Keep every panel scoped to this notebook. */
export function mountSharedRightPanel({container,shell,graph,isCurrent,dailySettings,saveDaily,say=()=>{}}) {
  if (!(container instanceof HTMLElement) || !shell?.host || typeof shell.notes !== 'function' || typeof shell.current !== 'function' || typeof shell.open !== 'function' || typeof isCurrent !== 'function') throw new TypeError('Invalid right-panel host')
  // The original shell owns this node and can still complete an old read. Detach it;
  // this panel performs its own generation-guarded read instead of moving that node.
  document.getElementById('incoming')?.remove()
  const root=document.createElement('aside')
  root.className='ardoisix-shared-right-panel'
  root.setAttribute('aria-label','Panneau des notes')
  const incoming=document.createElement('section'), heading=document.createElement('h2'), body=document.createElement('div')
  heading.textContent='Liens entrants';incoming.setAttribute('aria-label','Liens entrants');incoming.append(heading,body)
  let alive=true, panels, lastPath, request=0
  const valid=()=>{try{return alive && isCurrent()===true}catch{return false}}
  const current=()=>valid() ? shell.current() : null
  const scopedBacklinks=typeof shell.host.listIndexable==='function' ? async (path,{signal})=>{
    const host=shell.host
    const allowed=()=>valid() && !signal.aborted
    const listed=await host.list();if(!allowed())return null
    const guarded={listIndexable:async()=>{const ids=await host.listIndexable();return allowed()?ids:[]},
      read:async id=>{if(!allowed())return {kind:'refused'};const note=await host.read(id);return allowed()?note:{kind:'refused'}}}
    const snapshot=await notebookSnapshot(guarded,new Map(listed.map(({path,noteId})=>[path,noteId])))
    if(!allowed())return null
    const found=await snapshot.backlinks(path);if(!allowed())return null
    return found.map(item=>({path:item.from,contexts:[item.context]}))
  } : undefined
  const scope=createPanelScope({graph,backlinks:scopedBacklinks,current,open:path=>shell.open(path),isCurrent:valid,clear:()=>{
    body.replaceChildren();panels?.outgoing.querySelectorAll('.ardoisix-vault-status, .ardoisix-vault-body').forEach(node=>node.replaceChildren())
  }})
  async function drawIncoming(path) {
    const id=++request;lastPath=path;body.replaceChildren()
    if(!path || !scopedBacklinks)return
    const found=await scope.backlinks(path)
    if(!valid() || id!==request || current()!==path)return
    if(!found){body.textContent='Liens entrants indisponibles.';return}
    if(!found.length){body.textContent='Aucun lien entrant.';return}
    for(const item of found){const button=document.createElement('button');button.type='button';button.className='ardoisix-shared-backlink';const title=document.createElement('strong'),context=document.createElement('span');title.textContent=item.path.replace(/\.md$/i,'');context.textContent=item.contexts[0] ?? '';button.append(title,context);button.addEventListener('click',()=>void scope.open(item.path));body.append(button)}
  }
  const safeShell={host:shell.host,notes:()=>valid() ? shell.notes() : [],current,open:path=>valid() && shell.open(path),sync:()=>valid() ? shell.sync?.() : undefined}
  const calendar=mountCalendar({shell:safeShell,say,settings:dailySettings,allowCreate:()=>valid() && shell.host.documentKinds?.includes('md')===true,save:saveDaily,navigationOnly:!shell.host.documentKinds?.includes('md')})
  if (calendar) {const section=document.createElement('section');section.setAttribute('aria-label','Calendrier');section.append(calendar.element);root.append(section)}
  root.append(incoming)
  if(typeof graph==='function') {
    panels=mountVaultPanels({graph:{get:()=>scope.graph()},summary:{get:async()=>null},values:async()=>null,open:path=>scope.open(path),current})
    const title=document.createElement('h2')
    title.textContent='Liens sortants'
    panels.outgoing.prepend(title)
    root.append(panels.outgoing)
  }
  container.append(root);panels?.start()
  const poll=()=>{const path=current();if(path!==lastPath)void drawIncoming(path)}
  const timer=setInterval(poll,300);poll()
  return {
    element:root,
    today:()=>calendar?.today(),openEvents:()=>calendar?.openEvents(),
    dockPanels: [
      calendar && ['calendar','Calendrier',calendar.element.parentElement],
      ['backlinks','Liens entrants',incoming],
      panels && ['outgoing','Liens sortants',panels.outgoing],
    ].filter(Boolean),
    refresh(){if(!alive)return;scope.invalidate();lastPath=undefined;calendar?.render();poll();document.dispatchEvent(new CustomEvent('ardoisix:notes-changed'))},
    dispose(){if(!alive)return;alive=false;request++;clearInterval(timer);scope.revoke();panels?.stop();calendar?.destroy();root.replaceChildren();root.remove()},
  }
}
