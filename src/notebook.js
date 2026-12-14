// SPDX-License-Identifier: AGPL-3.0-or-later
import {createNotePicker} from './ardoisix-note-picker.js'
import {noteLabel} from './ardoisix-note-picker-model.mjs'
import {createSaveSession} from './save-session.mjs'
import {connect} from './storage.js'
import './picker.css'
import './notebook.css'

export async function mountNotebook(root, {home} = {}) {
  root.classList.add('aw-notebook')
  root.innerHTML = `
    <header><h1>Ardoisix</h1></header>
    <section class="aw-gate"><h2>Carnet chiffré du navigateur</h2>
      <p>Les notes sont conservées sur cet appareil. Le mot de passe est nécessaire pour les retrouver après rechargement. Effacer les données du site efface aussi ce carnet.</p>
      <form class="aw-login" hidden><label>Mot de passe<input type="password" required></label>
        <label hidden>Confirmer le mot de passe<input type="password" autocomplete="new-password"></label>
        <button type="submit"></button></form>
    </section>
    <section class="aw-work" hidden>
      <aside><div class="aw-picker"></div>
        <form class="aw-create" autocomplete="off"><label>Nom de la nouvelle note<input required maxlength="200" spellcheck="false"></label>
        <button>Créer la note</button></form></aside>
      <article hidden><h2></h2><label>Texte Markdown<textarea spellcheck="false" autocomplete="off"></textarea></label>
      <button class="aw-save">Enregistrer</button></article>
    </section>
    <p role="status" aria-live="polite"></p>
    <footer><a href="https://github.com/progressive-web-office/ardoisix-web" target="_blank" rel="noopener noreferrer">Code source du carnet</a></footer>`
  const find = selector => root.querySelector(selector)
  const status = text => { find('[role=status]').textContent = text }
  if (home) {
    const back = document.createElement('a')
    back.href = home
    back.textContent = 'Accueil PWO'
    find('header').append(back)
  }
  const login = find('.aw-login')
  const [password, confirm] = login.querySelectorAll('input')
  let storage
  try { storage = await connect() } catch { status('Stockage local indisponible.'); return }
  async function prepare() {
    const create = !await storage.exists()
    password.autocomplete = create ? 'new-password' : 'current-password'
    password.minLength = create ? 10 : 1
    confirm.parentElement.hidden = !create
    confirm.required = create
    login.querySelector('button').textContent = create ? 'Créer le carnet' : 'Ouvrir le carnet'
    login.hidden = false
    return create
  }
  let create
  try { create = await prepare() } catch { status('Lecture du stockage impossible.'); return }
  login.onsubmit = async event => {
    event.preventDefault()
    if (login.inert) return
    if (create && password.value !== confirm.value) { status('Les deux mots de passe diffèrent.'); return }
    login.inert = true
    try {
      const host = await storage.unlock(password.value, create)
      login.reset()
      find('.aw-gate').remove()
      openWorkspace(host)
    } catch {
      status('Impossible d’ouvrir ou de créer le carnet. Vérifiez le mot de passe et le stockage du navigateur.')
      try { create = await prepare() } catch { login.hidden = true }
    } finally { login.inert = false }
  }

  function openWorkspace(host) {
    const work = find('.aw-work')
    const editor = find('textarea')
    const article = find('article')
    const save = find('.aw-save')
    const form = find('.aw-create')
    const title = form.querySelector('input')
    work.hidden = false
    let selected = ''
    let session
    let revision = 0
    const dirty = () => session?.state().dirty
    const beforeUnload = event => {
      if (dirty()) { event.preventDefault(); event.returnValue = '' }
    }
    window.addEventListener('beforeunload',beforeUnload)
    const picker = createNotePicker({
      id:'note-picker', none:'Choisir une note', value:() => selected,
      notes:() => host.list().map(n => n.path), choose: path => {
        if (path && path !== selected && canLeave()) open(path)
      }
    })
    find('.aw-picker').append(picker.element)
    function canLeave() {
      if (session?.state().pending || form.inert) return false
      if (dirty()) { status('Enregistrez le brouillon avant de changer de note.'); return false }
      return true
    }
    function open(path) {
      const note = host.list().find(n => n.path === path)
      const opened = note && host.read(note.noteId)
      if (opened?.kind !== 'opened') { status('Impossible de lire la note.'); return }
      session?.close()
      selected = path
      revision = 0
      editor.value = opened.source
      article.querySelector('h2').textContent = noteLabel(path)
      article.hidden = false
      session = createSaveSession({host,noteId:note.noteId,opened,
        readDraft:() => ({source:editor.value, revision}),
        onState:state => { save.disabled = state.pending || !state.dirty }
      })
      picker.refresh()
      save.disabled = true
      status('')
      editor.focus()
    }
    editor.oninput = () => { session.changed(++revision); status('Brouillon modifié.') }
    save.onclick = async () => {
      const result = await session.save()
      if (result.kind === 'saved') status(dirty() ? 'Modifications supplémentaires à enregistrer.' : 'Note enregistrée.')
      else if (result.kind === 'conflict') status('Conflit de révision. Votre brouillon est conservé. Copiez-le avant de rouvrir le carnet.')
      else status('Échec de l’enregistrement. Votre brouillon est conservé.')
    }
    form.onsubmit = async event => {
      event.preventDefault()
      if (!canLeave()) return
      form.inert = true
      editor.readOnly = true
      try {
        const result = await host.create(title.value)
        if (result.kind === 'created') { title.value = ''; open(result.path) }
        else status(result.kind === 'exists' ? 'Ce nom existe déjà.' : 'Création refusée. Vérifiez le nom ou rechargez le carnet.')
      } catch { status('Échec de la création de la note.') }
      finally { form.inert = false; editor.readOnly = false }
    }
    status('')
    if (host.list().length) picker.element.querySelector('button').focus()
    else title.focus()
  }
}
