import {downloadVault} from './download-vault.js'
// SPDX-License-Identifier: AGPL-3.0-or-later
import {createNotePicker} from './ardoisix-note-picker.js'
import {noteLabel} from './ardoisix-note-picker-model.mjs'
import {createSaveSession} from './save-session.mjs'
import {openBaseView} from './base-view.js'
import {mountNoteTabs} from './note-tabs.js'

export function openWorkspace(work, host, status, {initialPath,returnToNotebook}={}) {
  work.innerHTML = `
    <div class="aw-mobile-bar"><button type="button" class="aw-library-toggle" aria-controls="aw-library">Afficher les notes</button></div>
    <aside id="aw-library"><div class="aw-vault"><strong></strong><span></span></div><h2>Explorateur</h2>
      <label class="aw-search"><span>Rechercher dans les notes</span><input type="search" autocomplete="off" placeholder="Titre ou contenu…" spellcheck="false"></label>
      <nav aria-label="Explorateur des notes"><ul></ul></nav>
      <p class="aw-library-empty"></p>
      <form class="aw-create" autocomplete="off"><label>Nom de la nouvelle note<input required maxlength="200" spellcheck="false"></label>
        <button>Créer la note</button></form>
      <button class="aw-open-base">Ouvrir une vue .base</button>
      <button class="aw-export" hidden>Exporter le coffre chiffré</button>
      <button class="aw-switch">Changer de coffre</button>
    </aside>
    <section class="aw-desk" aria-label="Éditeur">
      <div class="aw-tab-bar"><div class="aw-strip" role="tablist" aria-label="Notes ouvertes"></div><button class="aw-add" title="Nouvelle note" aria-label="Nouvelle note">+</button></div>
      <div class="aw-empty"><h2>Aucune note ouverte</h2><p>Choisissez une note dans l’explorateur ou créez-en une.</p></div>
      <div class="aw-panels"></div>
      <div class="aw-tools"><div class="aw-picker"></div><button class="aw-save" disabled>Enregistrer</button></div>
    </section>`
  const find = selector => work.querySelector(selector)
  const lifetime=new AbortController()
  if (returnToNotebook) {
    const back=document.createElement('button')
    back.type='button'
    back.textContent='Revenir au carnet complet'
    back.onclick=()=>{
      if (hasDrafts()) {status('Enregistrez chaque brouillon avant de revenir au carnet complet.');return}
      const path=drafts.get(active)?.path
      lifetime.abort()
      picker.close()
      work.onkeydown=null
      work.classList.remove('aw-show-library')
      status('')
      void returnToNotebook(path)
    }
    work.closest('.aw-notebook').querySelector('.aw-top').append(back)
    lifetime.signal.addEventListener('abort',()=>back.remove(),{once:true})
  }
  const title = find('.aw-create input')
  const search = find('input[type=search]')
  const save = find('.aw-save')
  const mobile = window.matchMedia('(max-width: 44rem)')
  const drafts = new Map()
  let active, serial = 0
  work.hidden = false
  find('.aw-vault strong').textContent=host.descriptor.name
  find('.aw-vault span').textContent=host.descriptor.kind==='encrypted'?'Coffre chiffré':'Coffre non chiffré'
  const hasDrafts=()=>find('.aw-create').inert || [...drafts.values()].some(entry=>{
    const {dirty,pending}=entry.session.state()
    return dirty || pending
  })
  find('.aw-switch').onclick=()=>{
    if (hasDrafts()) {
      status('Enregistrez chaque brouillon ou fermez son onglet avant de changer de coffre.')
      return
    }
    location.reload()
  }

  find('.aw-open-base').onclick=()=>openBaseView(work,host,open)
  const exportButton=find('.aw-export')
  exportButton.hidden=host.descriptor.kind!=='encrypted'
  exportButton.onclick=async()=>{
    if (hasDrafts()) {
      status('Enregistrez chaque brouillon avant d’exporter le coffre.')
      return
    }
    exportButton.disabled=true
    try {
      const bytes=await host.exportEncrypted()
      if (hasDrafts()) { status('Enregistrez chaque brouillon avant d’exporter le coffre.'); return }
      downloadVault(work,host.descriptor.name,bytes)
      status('Copie chiffrée prête au téléchargement.')
    } catch (error) {
      status(error.code==='unsupported-profile'?'Ce coffre utilise un ancien format. L’échange requiert un nouveau coffre chiffré.':'Exportation du coffre impossible.')
    } finally {exportButton.disabled=false}
  }

  const tabs = mountNoteTabs(find('.aw-strip'), {select,close})
  const picker = createNotePicker({
    id:'note-picker', none:'Choisir une note', value:()=>drafts.get(active)?.path ?? '',
    notes:()=>host.list().map(note=>note.path), choose:path=>{
      const note=host.list().find(n=>n.path===path)
      if (note) open(note)
    }
  })
  find('.aw-picker').append(picker.element)

  function libraryVisible(show) {
    work.classList.toggle('aw-show-library',show)
    const toggle=find('.aw-library-toggle')
    toggle.setAttribute('aria-expanded',String(show))
    toggle.textContent=show?'Masquer les notes':'Afficher les notes'
  }
  find('.aw-library-toggle').onclick=()=>libraryVisible(!work.classList.contains('aw-show-library'))
  find('.aw-add').onclick=()=>{ libraryVisible(true); title.focus() }
  function drawList() {
    const query=search.value
    const list=find('nav ul')
    const rows=document.createDocumentFragment()
    const matches=host.search(query,id=>drafts.get(id)?.editor.value)
    for (const note of matches.sort((a,b)=>a.path.localeCompare(b.path,'fr',{numeric:true}))) {
      const row=document.createElement('li')
      const button=document.createElement('button')
      button.type='button'
      button.textContent=noteLabel(note.path)
      button.setAttribute('aria-label',noteLabel(note.path))
      button.title=note.path
      if (active===note.noteId) button.setAttribute('aria-current','page')
      button.onclick=()=>open(note)
      row.append(button)
      rows.append(row)
    }
    list.replaceChildren(rows)
    find('.aw-library-empty').textContent=list.childElementCount?'':query.trim()?'Aucune note trouvée.':'Le carnet est vide.'
  }
  search.oninput=drawList

  function select(id) {
    active=id
    const entry=drafts.get(id)
    for (const draft of drafts.values()) draft.panel.hidden=draft!==entry
    tabs.select(id)
    picker.refresh()
    find('.aw-empty').hidden=Boolean(entry)
    const state=entry?.session.state()
    save.disabled=!state?.dirty || state.pending
    status(entry?.message ?? '')
    drawList()
    libraryVisible(!entry)
  }

  function open({noteId,path}) {
    if (!drafts.has(noteId)) {
      const opened=host.read(noteId)
      if (opened.kind!=='opened') { status('Impossible de lire la note.'); return }
      const panel=document.createElement('article')
      panel.id='aw-page-'+ ++serial
      panel.setAttribute('role','tabpanel')
      panel.setAttribute('aria-labelledby',panel.id+'-tab')
      panel.innerHTML='<h2></h2><label>Texte Markdown<textarea spellcheck="false" autocomplete="off"></textarea></label>'
      const name=noteLabel(path)
      panel.querySelector('h2').textContent=name
      const editor=panel.querySelector('textarea')
      editor.value=opened.source
      let revision=0
      const entry={path,editor,panel,message:''}
      entry.session=createSaveSession({host,noteId,opened,
        readDraft:()=>({source:editor.value, revision}),
        onState:state=>{
          tabs.changed(noteId,state.dirty)
          if (noteId===active) save.disabled=state.pending || !state.dirty
        }
      })
      editor.oninput=()=>{
        entry.session.changed(++revision)
        entry.message='Brouillon modifié.'
        status(entry.message)
        if (search.value) drawList()
      }
      drafts.set(noteId,entry)
      tabs.add(noteId,name,panel.id)
      find('.aw-panels').append(panel)
    }
    select(noteId)
    drafts.get(noteId).editor.focus()
  }
  function close(id) {
    const entry=drafts.get(id)
    if (!entry || entry.session.state().pending) return
    const dirty=entry.session.state().dirty
    if (dirty && !window.confirm('Abandonner les modifications de « '+noteLabel(entry.path)+' » et fermer cet onglet ?')) return
    const ids=[...drafts.keys()]
    if (entry.session.close({discard:dirty}).kind!=='closed') return
    const neighbor=ids[ids.indexOf(id)+1] ?? ids[ids.indexOf(id)-1]
    entry.panel.remove()
    drafts.delete(id)
    tabs.remove(id)
    select(active===id?neighbor:active)
    if (active) drafts.get(active).editor.focus()
    else title.focus()
  }
  async function saveActive() {
    const id=active
    const entry=drafts.get(id)
    if (!entry || save.disabled) return
    const result=await entry.session.save()
    if (result.kind==='saved') entry.message=entry.session.state().dirty?'Modifications supplémentaires à enregistrer.':'Note enregistrée.'
    else if (result.kind==='conflict') entry.message='Conflit de révision. Votre brouillon est conservé. Copiez-le avant de rouvrir le carnet.'
    else entry.message='Échec de l’enregistrement. Votre brouillon est conservé.'
    if (active===id) status(entry.message)
    drawList()
  }
  save.onclick=saveActive
  work.onkeydown=event=>{
    if ((event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey && !event.isComposing && event.key.toLowerCase()==='s') {
      event.preventDefault(); void saveActive()
    }
  }
  window.addEventListener('beforeunload',event=>{
    if ([...drafts.values()].some(e=>e.session.state().dirty)) { event.preventDefault(); event.returnValue='' }
  },{signal:lifetime.signal})
  const form=find('.aw-create')
  form.onsubmit=async event=>{
    event.preventDefault()
    if (form.inert) return
    form.inert=true
    try {
      const result=await host.create(title.value)
      if (result.kind==='created') { title.value=''; open(result) }
      else status(result.kind==='exists'?'Ce nom existe déjà.':'Création refusée. Vérifiez le nom ou rechargez le carnet.')
    } catch { status('Échec de la création de la note.') }
    finally { form.inert=false }
  }
  select(undefined)
  const initial=initialPath && host.list().find(note=>note.path===initialPath)
  if (initial) open(initial)
  else if (host.list().length) search.focus()
  else if (!mobile.matches) title.focus()
}
