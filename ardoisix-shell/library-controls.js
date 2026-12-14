// SPDX-FileCopyrightText: 2026 Progressive Web Office contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

const paths={
  explorer:'M3 7V5h6l2 2h10v12H3z',search:'M15.5 15.5 21 21 M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0',
  bookmark:'M6 3h12v18l-6-4-6 4z',note:'M13 4H4v16h16v-9 M10 15l1-4 8-8 3 3-8 8z',
  folder:'M3 7V5h6l2 2h10v12H3z M9 13h6 M12 10v6',sort:'M7 20V4m-4 4 4-4 4 4 M12 11h3m-3 4h6m-6 4h9',
  reveal:'M5 3h14 M5 21h14 M4 7h16v10H4z',collapse:'m6 3 6 6 6-6 M6 21l6-6 6 6',vault:'m8 8 4-4 4 4m-8 8 4 4 4-4',
  about:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M9 9a3 3 0 0 1 6 0c0 2-3 2-3 5 M12 17v.1',
  settings:'m9 3 1-1h4l1 3 2 1 3-.4 2 3-2 2v3l2 2-2 3-3-.4-2 1-1 2h-4l-1-2-2-1-3 .4-2-3 2-2v-3L2 9l2-3 3 .4 2-1z M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
}
function element(tag,cls,text) {
  const x=document.createElement(tag)
  if (cls) x.className=cls
  if (text!==undefined) x.textContent=text
  return x
}
function icon(name) {
  const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path')
  svg.setAttribute('viewBox','0 0 24 24')
  svg.setAttribute('aria-hidden','true')
  path.setAttribute('d',paths[name])
  svg.append(path)
  return svg
}
function button(label,fn,glyph) {
  const b=element('button')
  b.type='button'
  if (glyph) {b.append(icon(glyph));b.setAttribute('aria-label',label);b.title=label}
  else b.textContent=label
  b.onclick=fn
  return b
}
function field(name,input) {const l=element('label','library-field',name);l.append(input);return l}
function selectField(name,options,value) {
  const s=element('select')
  for (const [v,text] of options) s.append(new Option(text,v))
  s.value=value
  return {input:s,label:field(name,s)}
}
const sortOptions=[['asc','Nom croissant'],['desc','Nom décroissant']]

/** Mount into the existing .library and keep the original PWO tree and search controls. */
export function mountLibraryControls(root,host) {
  const original=[...root.children], find=id=>root.querySelector('#'+id)
  const findName=find('find'),findBody=find('body-find'),tree=find('tree'),head=root.querySelector('.tree-head'),newButton=find('new')
  const h1=root.querySelector('h1'),scope=root.querySelector('.scope')
  const incoming=find('incoming'),plugins=find('notebook-plugins')
  const nav=element('div','library-nav'),scroll=element('div','library-scroll'),foot=element('div','library-footer')
  const feedback=element('p','library-status')
  feedback.setAttribute('role','status')
  nav.setAttribute('role','tablist')
  nav.setAttribute('aria-orientation','vertical')
  nav.setAttribute('aria-label','Bibliothèque')
  const items=[['explorer','Explorateur','explorer'],['search','Recherche','search'],['bookmarks','Signets','bookmark']]
  const views=new Map()
  let view='explorer',alive=true,revision=0,bookmarkSignature,displayedVault,modal
  for (const [id,label,glyph] of items) {
    const tab=button(label,()=>show(id),glyph)
    tab.id='library-view-'+id
    tab.setAttribute('role','tab')
    const panel=element('section','library-view')
    panel.id='library-panel-'+id
    panel.setAttribute('role','tabpanel')
    panel.setAttribute('aria-labelledby',tab.id)
    tab.setAttribute('aria-controls',panel.id)
    views.set(id,{tab,panel})
    nav.append(tab)
    scroll.append(panel)
    tab.onkeydown=e=>{
      const i=items.findIndex(v=>v[0]===id)
      const n=({Home:0,End:items.length-1,ArrowDown:(i+1)%items.length,ArrowUp:(i+items.length-1)%items.length,ArrowRight:(i+1)%items.length,ArrowLeft:(i+items.length-1)%items.length})[e.key]
      if (n===undefined) return
      e.preventDefault();show(items[n][0]);views.get(items[n][0]).tab.focus()
    }
  }
  const explorer=views.get('explorer').panel, search=views.get('search').panel, bookmarks=views.get('bookmarks').panel
  const searchTools=element('div','library-search-tools')
  const tools=element('div','library-tools')
  tools.setAttribute('role','group');tools.setAttribute('aria-label','Commandes de l’explorateur')
  const newLabel=newButton?.getAttribute('aria-label')
  const newContent=newButton ? [...newButton.childNodes] : []
  if (newButton) {newButton.replaceChildren(icon('note'));tools.append(newButton)}
  else tools.append(button('Créer une note',()=>host.newNote(),'note'))
  const folder=button('Nouveau dossier',()=>openName('Nouveau dossier','Nom du dossier',host.newFolder,folder),'folder')
  const sort=button('Trier les notes',openSort,'sort')
  const reveal=button('Révéler automatiquement la note active',()=>void action(()=>host.reveal(!host.getSettings().autoReveal)),'reveal')
  const collapse=button('Replier tous les dossiers',()=>void action(()=>host.collapse()),'collapse')
  if (host.newFolder) tools.append(folder)
  tools.append(sort,reveal,collapse)
  if (head) {head.classList.add('library-tree-head');head.append(tools);explorer.append(head)}
  else explorer.append(tools)
  explorer.append(searchTools)
  searchTools.append(...[findName,findBody].filter(Boolean))
  if (tree) explorer.append(tree)
  const bookList=element('div','library-bookmarks-list')
  const toggle=button('',()=>void action(()=>host.bookmark(host.activePath(),toggle.getAttribute('aria-pressed')!=='true')))
  bookmarks.append(element('h2','','Signets'),toggle,bookList)
  search.append(element('h2','','Recherche'))
  const vault=button('Changer de coffre',showVaults,'vault'),vaultLabel=element('span')
  vault.append(vaultLabel)
  const info=button('À propos',about,'about'),settings=button('Paramètres de l’application',()=>globalThis.ardoisixVault?.openSettings ? globalThis.ardoisixVault.openSettings() : preferences(),'settings')
  for (const b of [vault,info,settings]) b.setAttribute('aria-haspopup','dialog')
  foot.append(vault,info,settings)
  root.classList.add('library-controlled')
  root.replaceChildren(nav,scroll,foot)
  if (h1) scroll.prepend(h1)
  if (scope) h1 ? h1.after(scope) : scroll.prepend(scope)
  scroll.append(feedback,...[incoming,plugins].filter(Boolean))

  function show(id) {
    view=id
    for (const [name,{tab,panel}] of views) {
      panel.hidden=name!==view
      tab.tabIndex=name===view ? 0 : -1
      tab.setAttribute('aria-selected',String(name===view))
    }
    if (view==='search') search.append(searchTools)
    else if (searchTools.parentElement!==explorer) explorer.insertBefore(searchTools,tree)
    scroll.scrollTop=0
    void refresh()
  }
  async function refresh() {
    if (!alive) return
    const generation=++revision
    const current=host.currentVault(),settings=host.getSettings()
    const currentId=current?.id ?? current
    if (displayedVault!==currentId) {
      displayedVault=currentId
      bookmarkSignature=undefined
      bookList.replaceChildren()
      toggle.disabled=true
      vaultLabel.textContent=''
      feedback.textContent=''
    }
    reveal.setAttribute('aria-pressed',String(settings.autoReveal))
    let available,marks,allowed
    try {
      [available,marks,allowed]=await Promise.all([
        host.vaults(),view==='bookmarks' ? host.bookmarks() : [],view==='bookmarks' ? host.list() : [],
      ])
    } catch {
      if (alive && generation===revision) {
        feedback.textContent='Bibliothèque indisponible.'
        bookList.replaceChildren()
        bookmarkSignature=undefined
        toggle.disabled=true
      }
      return
    }
    if (!alive || generation!==revision) return
    const name=available.find(v=>v.id===currentId)?.name ?? current?.name ?? 'Coffre'
    vaultLabel.textContent=name;vault.title='Changer de coffre · '+name
    if (view!=='bookmarks') return
    const allowPaths=new Set(allowed.map(note=>note.path))
    const marked=marks.map(row=>typeof row==='string' ? row : row.path).filter(path=>allowPaths.has(path))
    const active=host.activePath(),on=marked.includes(active)
    toggle.textContent=on ? 'Retirer la note active des signets' : 'Ajouter la note active aux signets'
    toggle.disabled=!allowPaths.has(active)
    toggle.setAttribute('aria-pressed',String(on))
    const signature=JSON.stringify([currentId,marked])
    if (signature===bookmarkSignature) return
    bookmarkSignature=signature
    bookList.replaceChildren(...marked.map(path=>button(path,()=>void action(()=>host.open(path)))))
    if (!marked.length) bookList.append(element('p','','Aucun signet dans ce coffre.'))
  }
  function close() {
    if (!modal) return
    const {d,origin}=modal
    modal=undefined;d.close();d.remove()
    if (origin?.isConnected) origin.focus({preventScroll:true})
  }
  function dialog(title,origin,cancelText='Annuler') {
    if (modal) return
    const d=element('dialog','library-dialog'),body=element('div','library-dialog-body'),status=element('p','library-status')
    status.setAttribute('role','status')
    d.setAttribute('aria-label',title)
    const source={d,body,status,origin,busy:false}
    d.append(element('h2','',title),body,status,button(cancelText,()=>{if(!source.busy)close()}))
    d.addEventListener('cancel',e=>{e.preventDefault();if(!source.busy)close()})
    modal=source
    document.body.append(d);d.showModal()
    return source
  }
  async function action(fn,m) {
    if (!alive || (m && (modal!==m || m.busy))) return
    if (m) m.busy=true
    const status=m?.status ?? feedback
    status.textContent=''
    let result
    try {result=await fn()} catch {result={ok:false}}
    if (!alive || (m && m!==modal)) return
    if (m) m.busy=false
    if (result===false || result?.ok===false) {
      status.textContent=result?.message || 'Action refusée.'
      return
    }
    if (m) close()
    await refresh()
  }
  function nameFields(m,name,fn) {
    const input=element('input')
    input.required=true;input.autocomplete='off';input.maxLength=90
    const form=element('div','library-name-form'),submit=button('Créer',()=>{
      const value=input.value.trim()
      if (value) void action(()=>fn(value),m)
      else {m.status.textContent='Saisissez un nom.';input.focus()}
    })
    form.append(field(name,input),submit)
    input.onkeydown=e=>{if(e.key==='Enter' && !e.isComposing){e.preventDefault();submit.click()}}
    m.body.replaceChildren(form);input.focus()
  }
  function openName(title,name,fn,origin) {
    const m=dialog(title,origin)
    if (m) nameFields(m,name,fn)
  }
  async function showVaults() {
    const m=dialog('Changer de coffre',vault)
    if (!m) return
    let list
    try {list=await host.vaults()} catch {m.status.textContent='Liste de coffres indisponible.';return}
    if (!alive || m!==modal) return
    const current=host.currentVault(),id=current?.id ?? current
    for (const v of list) {
      const b=button(v.name,()=>void action(()=>host.switchVault(v.id),m))
      if (v.id===id) b.setAttribute('aria-current','true')
      m.body.append(b)
    }
    if (!globalThis.ardoisixVault) m.body.append(button('Nouveau coffre',()=>nameFields(m,'Nom du coffre',host.createVault)))
    m.body.querySelector('button').focus()
  }
  function openSort() {
    const m=dialog('Trier les notes',sort)
    if (!m) return
    for (const [v,label] of sortOptions) {
      const b=button(label,()=>void action(()=>host.sort(v),m))
      b.setAttribute('aria-pressed',String(host.getSettings().sort===v))
      m.body.append(b)
    }
    m.body.querySelector('[aria-pressed=true]')?.focus()
  }
  function preferences() {
    const m=dialog('Paramètres de l’application',settings)
    if (!m) return
    const cfg=host.getSettings()
    const theme=selectField('Apparence',[['system','Système'],['light','Clair'],['dark','Sombre']],host.getTheme())
    const style=selectField('Style graphique',[['slate','Ardoise'],['coast','Littoral']],cfg.style ?? 'slate')
    const order=selectField('Ordre des notes',sortOptions,cfg.sort)
    const auto=element('input');auto.type='checkbox';auto.checked=cfg.autoReveal
    const box=element('label','library-checkbox');box.append(auto,'Révéler automatiquement la note active')
    const brackets=element('input');brackets.type='checkbox';brackets.checked=cfg.showWikiBrackets===true
    const bracketsLabel=element('label','library-checkbox');bracketsLabel.append(brackets,'Afficher les doubles crochets des wikiliens')
    const form=element('div','library-settings-form'),submit=button('Appliquer',()=>
      void action(()=>host.configure({theme:theme.input.value,style:style.input.value,sort:order.input.value,autoReveal:auto.checked,showWikiBrackets:brackets.checked}),m))
    form.append(style.label,theme.label,order.label,box,bracketsLabel,submit)
    m.body.append(form)
    theme.input.focus()
  }
  function about() {
    const m=dialog('À propos',info,'Fermer')
    if (!m) return
    m.body.append(element('p','',(globalThis.ardoisixVault ? 'Ardoisix · interface issue de Progressive Web Office' : 'Progressive Web Office · Carnet de notes')),element('p','',(globalThis.ardoisixVault ? (globalThis.ardoisixVault.kind === 'web' ? 'Carnet expérimental conservé dans ce navigateur.' : globalThis.ardoisixVault.kind === 'folder' ? 'Dossier de notes Markdown non chiffré, modifié sur place. Version alpha expérimentale.' : 'Coffre chiffré sur ce disque. Version alpha expérimentale et non auditée.') : 'Cette démonstration conserve les coffres en mémoire pendant la session.')),
      element('p','','Licence du prototype : AGPL-3.0-or-later.'))
  }
  show('explorer')
  return {refresh,destroy() {
    alive=false;++revision;close()
    if (newButton) {
      newButton.replaceChildren(...newContent)
      if (newLabel) newButton.setAttribute('aria-label',newLabel)
      head?.append(newButton)
    }
    tools.remove();head?.classList.remove('library-tree-head')
    root.classList.remove('library-controlled')
    root.replaceChildren(...original.filter(n=>n!==plugins || scroll.contains(n)))
  }}
}
