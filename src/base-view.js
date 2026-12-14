// SPDX-License-Identifier: AGPL-3.0-or-later
import noticesURL from '../LICENSES/ardoisix-bases-wasm.txt?url'

const invalid = 'Définition .base invalide ou trop complexe pour cette vue.'

export function openBaseView(work, host, openNote) {
  const dialog = document.createElement('dialog')
  dialog.className = 'aw-base-dialog'
  dialog.setAttribute('aria-label','Vue .base')
  dialog.innerHTML = `<h2>Vue .base</h2>
    <p>Choisissez une définition pour lister les notes enregistrées du coffre qui correspondent à sa première vue.</p>
    <label>Fichier .base<input type="file" accept=".base"></label>
    <p role="status" aria-live="polite"></p><ul></ul>
    <button type="button">Fermer</button> <a class="aw-base-notices">Licences du moteur</a>`
  const notices = dialog.querySelector('.aw-base-notices')
  notices.href = noticesURL
  notices.target = '_blank'
  notices.rel = 'noopener noreferrer'
  work.append(dialog)
  const input = dialog.querySelector('input')
  const list = dialog.querySelector('ul')
  const status = dialog.querySelector('[role=status]')
  let worker, timer, generation = 0

  function stop() {
    ++generation
    clearTimeout(timer)
    worker?.terminate()
    worker = undefined
  }
  dialog.onclose = () => { stop(); dialog.remove() }
  dialog.querySelector('button').onclick = () => dialog.close()
  input.onchange = async () => {
    stop()
    const current = generation
    list.replaceChildren()
    const file = input.files[0]
    if (!file) { status.textContent = ''; return }
    if (file.size > 65536 || !/\.base$/i.test(file.name)) {
      status.textContent = 'Choisissez un fichier .base de 64 Kio maximum.'
      return
    }
    const catalogue = host.list()
    if (catalogue.length > 256) { status.textContent = 'Cette vue accepte au maximum 256 notes.'; return }
    status.textContent = 'Lecture de la vue…'
    try {
      const definition = await file.text()
      if (current !== generation || !dialog.open) return
      const notes = []
      const byPath = new Map()
      let size = 0
      for (const note of catalogue) {
        const saved = host.read(note.noteId)
        if (saved.kind !== 'opened') throw new Error()
        size += saved.source.length + note.path.length
        if (size > 1024 * 1024) { status.textContent = 'Ce coffre dépasse la taille admise pour cette vue.'; return }
        notes.push({path:note.path, source:saved.source})
        byPath.set(note.path,note)
      }
      worker = new Worker(new URL('./base-worker.js',import.meta.url), {type:'module'})
      function failed() {
        if (current !== generation) return
        stop()
        status.textContent = invalid
      }
      worker.onerror = failed
      timer = setTimeout(failed,15000)
      worker.onmessage = ({data}) => {
        if (current !== generation || !dialog.open) return
        if (!Array.isArray(data.paths) || !data.paths.every(path => byPath.has(path))) { failed(); return }
        stop()
        for (const path of data.paths) {
          const row = document.createElement('li')
          const button = document.createElement('button')
          button.textContent = path
          button.onclick = () => { dialog.close(); openNote(byPath.get(path)) }
          row.append(button)
          list.append(row)
        }
        status.textContent = data.paths.length ? `${data.paths.length} note(s)` : 'Aucune note correspondante.'
      }
      const now = new Date()
      worker.postMessage({notes,definition,now:now.getTime()-now.getTimezoneOffset()*60000})
    } catch {
      if (current === generation) { stop(); status.textContent = invalid }
    }
  }
  dialog.showModal()
}
