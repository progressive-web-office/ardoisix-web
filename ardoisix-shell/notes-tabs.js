// SPDX-FileCopyrightText: 2026 Progressive Web Office contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

let tabSerial=0
const leaf=path=>path.split('/').at(-1)

function node(tag,className,text) {
  const element=document.createElement(tag)
  if (className) element.className=className
  if (text!==undefined) element.textContent=text
  return element
}
function button(text,label,action) {
  const b=node('button','',text)
  b.type='button'
  if (label) {b.setAttribute('aria-label',label);b.title=label}
  b.onclick=action
  return b
}

/** Render host-owned tab state. Only the host opens notes or stores a draft. */
export function mountNoteTabs(root,host,{panel=document.getElementById('view'),label='Notes ouvertes'}={}) {
  const strip=node('div','note-tabs-strip')
  strip.setAttribute('role','tablist')
  strip.setAttribute('aria-label',label)
  const add=button('+','Ouvrir un onglet',openChooser)
  add.className='note-tab-add'
  add.setAttribute('aria-haspopup','dialog')
  add.setAttribute('aria-description','Ouvrir une note existante ou créer une note.')
  const scroller=node('div','note-tabs-scroller')
  scroller.append(strip,add)
  const feedback=node('p','note-tabs-feedback')
  feedback.setAttribute('role','status')
  panel?.setAttribute('role','tabpanel')
  root.classList.add('note-tabs')
  root.replaceChildren(scroller,feedback)

  const entries=new Map()
  let tabs=[], activeId, popup, busy=false
  const activeTab=()=>entries.get(activeId)?.tab ?? add

  let marker
  const clearMarker=()=>{marker?.classList.remove('tab-drop-before','tab-drop-end');marker=undefined}
  function insertion(target,x) {
    for (const [id,entry] of entries) if (entry.group.contains(target)) {
      const box=entry.group.getBoundingClientRect()
      if (x<box.left+box.width/2) return id
      return tabs[tabs.findIndex(t=>t.id===id)+1]?.id
    }
  }
  scroller.addEventListener('dragover',event=>{
    if (!host.dragging()) return
    event.preventDefault()
    if (event.dataTransfer) event.dataTransfer.dropEffect='move'
    clearMarker()
    const before=insertion(event.target,event.clientX)
    marker=entries.get(before)?.group ?? add
    marker.classList.add(before?'tab-drop-before':'tab-drop-end')
    const bounds=scroller.getBoundingClientRect()
    if (event.clientX>bounds.right-20) scroller.scrollLeft+=12
    else if (event.clientX<bounds.left+20) scroller.scrollLeft-=12
  })
  scroller.addEventListener('dragleave',event=>{if (!scroller.contains(event.relatedTarget)) clearMarker()})
  scroller.addEventListener('drop',event=>{
    const id=host.dragging()
    if (!id) return
    event.preventDefault();clearMarker()
    const before=insertion(event.target,event.clientX)
    host.endDrag()
    void invoke('drop',id,before)
  })
  function dismiss(target) {
    if (!popup) return
    const {dialog,origin}=popup
    popup=undefined
    dialog.close()
    dialog.remove()
    const focusTarget=target ?? (origin.isConnected ? origin : activeTab())
    focusTarget.focus({preventScroll:true})
  }

  function newDialog(label,origin,id) {
    if (popup || busy) return
    const dialog=node('dialog','note-tabs-dialog')
    dialog.setAttribute('aria-label',label)
    dialog.append(node('h2','',label))
    const body=node('div','note-tabs-dialog-body')
    const status=node('p','note-tabs-dialog-status')
    status.setAttribute('role','status')
    const cancel=button('Annuler',undefined,()=>{if(!busy)dismiss()})
    dialog.append(body,status,cancel)
    dialog.addEventListener('cancel',e=>{e.preventDefault();if(!busy)dismiss()})
    // A search field keeps Escape for itself (it clears its text, and WebKit stops there): close from the dialog.
    dialog.addEventListener('keydown',e=>{
      if(e.key!=='Escape' || e.defaultPrevented || e.isComposing || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
      e.preventDefault()
      if(!busy) dismiss()
    })
    // A click on the backdrop closes the dialog: pressed and released outside its box (its padding is the dialog too).
    const outside=e=>{const r=dialog.getBoundingClientRect();return e.clientX<r.left || e.clientX>r.right || e.clientY<r.top || e.clientY>r.bottom}
    let pressedOutside=false
    dialog.addEventListener('pointerdown',e=>{pressedOutside=e.target===dialog && outside(e)})
    dialog.addEventListener('click',e=>{
      const close=pressedOutside && e.target===dialog && outside(e)
      pressedOutside=false
      if(!close) return
      e.preventDefault()
      if(!busy) dismiss()
    })
    document.body.append(dialog)
    popup={dialog,body,status,origin,id}
    dialog.showModal()
    return popup
  }

  async function invoke(action,arg1,arg2,{focusSelected=false}={}) {
    if (busy) return
    busy=true
    const menu=popup
    feedback.textContent=''
    if (menu) menu.status.textContent=''
    let result
    try {result=await host[action](arg1,arg2)} catch { /* Report a bounded failure. */ }
    busy=false
    if (!result?.ok) {
      const message=result?.message || 'Action impossible.'
      feedback.textContent=message
      if (menu && popup===menu) menu.status.textContent=message
      return
    }
    const target=focusSelected ? activeTab() : undefined
    if (menu && popup===menu) dismiss(target)
    else target?.focus({preventScroll:true})
  }

  function openMenu(id,origin) {
    const item=tabs.find(t=>t.id===id)
    if (!item) return
    const menu=newDialog('Actions de l’onglet',origin,id)
    if (!menu) return
    menu.body.append(node('p','note-tabs-target',item.path))
    const actions=[
      [item.pinned?'Désépingler':'Épingler','pin',id],
      ['Ouvrir à droite','right',id],
      ['Fermer cet onglet','close','one',id],
      ['Fermer les autres onglets','close','others',id],
      ['Fermer tous les onglets','close','all',id],
    ]
    const moves=host.moves?.(id) ?? []
    actions.splice(2,0,...moves.map(([key,label])=>[label,'move',id,key]))
    for (const [label,action,first,second] of actions) {
      menu.body.append(button(label,undefined,()=>void invoke(action,first,second)))
    }
    menu.body.querySelector('button').focus()
  }

  async function openChooser() {
    const menu=newDialog('Ouvrir un onglet',add)
    if (!menu) return
    let creating=false
    const newNote=button('Nouvelle note',undefined,()=>{
      creating=true
      menu.status.textContent=''
      const title=node('label','','Nom de la note')
      const input=node('input')
      input.autocomplete='off'
      input.maxLength=90
      title.append(input)
      const create=button('Créer et ouvrir',undefined,()=>{
        const name=input.value.trim()
        if (name) void invoke('create',name,undefined,{focusSelected:true})
        else {menu.status.textContent='Saisissez un nom.';input.focus()}
      })
      input.onkeydown=e=>{
        if(e.key==='Enter' && !e.isComposing){e.preventDefault();create.click()}
      }
      menu.body.replaceChildren(title,create)
      input.focus()
    })
    const label=node('label','','Filtrer les notes')
    const search=node('input')
    search.type='search'
    search.autocomplete='off'
    search.spellcheck=false
    label.append(search)
    const options=node('div','note-tabs-options')
    if (typeof host.create==='function') menu.body.append(newNote)
    menu.body.append(label,options)
    search.focus()
    menu.status.textContent='Chargement…'
    let notes
    try {notes=await host.list()} catch { /* Report the catalog as unavailable. */ }
    if (popup!==menu || creating) return
    if (!Array.isArray(notes)) {menu.status.textContent='Liste de notes indisponible.';return}
    // A large notebook is drawn in batches: the next notes come when the end of the list scrolls into view.
    const BATCH=50
    let matches=[], shown=0
    const more=node('div','note-tabs-more')
    const observer=typeof IntersectionObserver==='function'
      ? new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)) draw()},{root:menu.dialog,rootMargin:'0px 0px 200px'})
      : undefined
    function draw() {
      const end=observer ? shown+BATCH : matches.length
      for (const path of matches.slice(shown,end)) {
        options.insertBefore(button(path,undefined,()=>void invoke('open',path,undefined,{focusSelected:true})),more)
      }
      shown=Math.min(end,matches.length)
      observer?.unobserve(more)
      // Observed again, the end of the list reports at once whether it is still in view.
      if (shown<matches.length) observer?.observe(more)
      else more.remove()
    }
    function filter() {
      const query=search.value.trim().toLocaleLowerCase()
      options.replaceChildren()
      matches=[]
      shown=0
      const recent=query ? [] : (globalThis.ardoisixVault?.recentNotes?.() ?? [])
      if (recent.length) options.append(node('p','ardoisix-recent-heading','Modifiées récemment'))
      for (const path of recent) options.append(button(path,undefined,()=>void invoke('open',path,undefined,{focusSelected:true})))
      if (recent.length) options.append(node('p','ardoisix-recent-heading','Toutes les notes'))
      for (const {path} of notes) {
        if (recent.includes(path)) continue
        if (typeof path==='string' && path.toLocaleLowerCase().includes(query)) matches.push(path)
      }
      options.append(more)
      draw()
      const count=options.querySelectorAll('button').length
      menu.status.textContent=matches.length>BATCH ? `${matches.length} notes` : count ? '' : 'Aucune note trouvée.'
    }
    search.oninput=filter
    filter()
  }

  function keyTab(e,id) {
    if (e.isComposing || e.altKey || e.ctrlKey || e.metaKey) return
    if (e.key==='ContextMenu' || (e.shiftKey && e.key==='F10')) {
      e.preventDefault()
      openMenu(id,e.currentTarget)
      return
    }
    if (e.shiftKey) return
    const index=tabs.findIndex(t=>t.id===id)
    let target
    switch (e.key) {
      case 'ArrowLeft': target=(index+tabs.length-1)%tabs.length;break
      case 'ArrowRight': target=(index+1)%tabs.length;break
      case 'Home': target=0;break
      case 'End': target=tabs.length-1;break
      case 'Delete': e.preventDefault();void invoke('close','one',id,{focusSelected:true});return
      default: return
    }
    e.preventDefault()
    void invoke('select',tabs[target].id,undefined,{focusSelected:true})
  }

  function makeEntry(id) {
    const group=node('div','note-tab-group')
    group.setAttribute('role','presentation')
    const tab=button('',undefined,()=>void invoke('select',id,undefined,{focusSelected:true}))
    tab.draggable=true
    tab.ondragstart=event=>{
      if (!event.dataTransfer || !host.beginDrag(id)) {event.preventDefault();return}
      event.dataTransfer.effectAllowed='move'
      event.dataTransfer.setData('application/x-notebook-tab','tab')
    }
    tab.ondragend=()=>host.endDrag()
    tab.id='pwo-notebook-tab-'+ ++tabSerial
    tab.setAttribute('role','tab')
    tab.setAttribute('aria-keyshortcuts','Delete Shift+F10')
    if (panel) tab.setAttribute('aria-controls',panel.id)
    tab.onkeydown=e=>keyTab(e,id)
    const state=node('span','note-tab-state')
    state.setAttribute('aria-hidden','true')
    const title=node('span','note-tab-title')
    tab.append(state,title)
    const more=button('…',undefined,()=>openMenu(id,more))
    more.setAttribute('aria-haspopup','dialog')
    const x=button('×',undefined,()=>void invoke('close','one',id,{focusSelected:true}))
    // Roving focus enters the strip once. Delete and Shift+F10 expose the same actions.
    more.tabIndex=x.tabIndex=-1
    group.oncontextmenu=e=>{e.preventDefault();openMenu(id,e.target.closest('button') ?? tab)}
    group.append(tab,more,x)
    return {group,tab,state,title,more,x}
  }

  function render(nextTabs,nextActive,message) {
    const oldFocus=document.activeElement, focusInStrip=strip.contains(oldFocus)
    const selectedChanged=activeId!==nextActive
    tabs=nextTabs
    activeId=nextActive
    const ids=new Set(tabs.map(t=>t.id))
    for (const [id,entry] of entries) {
      if (!ids.has(id)) {entry.group.remove();entries.delete(id)}
    }
    const names=new Set(), repeated=new Set()
    for (const {path} of tabs) {
      const name=leaf(path)
      if (names.has(name)) repeated.add(name)
      names.add(name)
    }
    for (const [index,{id,path,dirty,pinned}] of tabs.entries()) {
      if (!entries.has(id)) entries.set(id,makeEntry(id))
      const {tab,title,state,group,more,x}=entries.get(id)
      tab.setAttribute('aria-label',path)
      tab.title=path
      const flags=[pinned&&'Épinglé',dirty&&'Modifications non enregistrées'].filter(Boolean)
      tab.setAttribute('aria-description',flags.join('. '))
      tab.setAttribute('aria-selected',String(id===activeId))
      tab.tabIndex=id===activeId ? 0 : -1
      state.textContent=(pinned?'⚑':'')+(dirty?'●':'')
      title.textContent=(repeated.has(leaf(path)) ? path : leaf(path)).replace(/\.(?:md|markdown)$/i,'')
      more.setAttribute('aria-label',more.title='Actions pour l’onglet '+path)
      x.setAttribute('aria-label',x.title='Fermer '+path)
      if (strip.children[index]!==group) strip.insertBefore(group,strip.children[index] ?? null)
    }
    const active=entries.get(activeId)
    if (active) panel?.setAttribute('aria-labelledby',active.tab.id)
    else panel?.removeAttribute('aria-labelledby')
    if (message!==undefined) feedback.textContent=message ?? ''
    if (focusInStrip && document.activeElement!==oldFocus)
      (oldFocus.isConnected ? oldFocus : activeTab()).focus({preventScroll:true})
    if (selectedChanged && active) active.tab.scrollIntoView({block:'nearest',inline:'nearest'})
    if (popup?.id!==undefined && !ids.has(popup.id) && !busy) dismiss(activeTab())
  }
  return {render,clearMarker}
}
