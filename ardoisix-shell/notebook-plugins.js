// SPDX-FileCopyrightText: 2026 Progressive Web Office contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

const permission = 'notes.titles.read'
const example = {
  schema: 1, id: 'mes-releves', name: 'Mes relevés', permissions: [permission],
  view: {kind: 'title-contains', text: 'relevé'},
}
const folded = value => value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('fr')
const fields = (value, names) => value !== null && typeof value === 'object' &&
  !Array.isArray(value) && Object.keys(value).length === names.length &&
  names.every(key => Object.hasOwn(value, key))

/** Manifest v1 interprets a literal title filter. It has no executable entry point. */
export function parsePluginDefinition(text) {
  if (typeof text !== 'string' || text.length > 8192) throw Error('Définition trop longue.')
  let data
  try { data = JSON.parse(text) } catch { throw Error('Le JSON doit être valide.') }
  if (!fields(data, ['schema','id','name','permissions','view']) || data.schema !== 1)
    throw Error('Format attendu : une définition de vue de version 1.')
  if (typeof data.id !== 'string' || !/^[a-z][a-z0-9-]{0,47}$/.test(data.id) || data.id === 'atlas')
    throw Error('Identifiant invalide ou réservé.')
  if (typeof data.name !== 'string' || !data.name.trim() || data.name.length > 64 ||
      folded(data.name.trim()) === folded('Atlas des notes')) throw Error('Nom invalide ou réservé.')
  if (!Array.isArray(data.permissions) || data.permissions.length !== 1 || data.permissions[0] !== permission)
    throw Error('Cette vue peut demander uniquement la lecture des titres.')
  if (!fields(data.view, ['kind','text']) || data.view.kind !== 'title-contains' ||
      typeof data.view.text !== 'string' || !folded(data.view.text.trim()) || data.view.text.length > 96)
    throw Error('La vue doit contenir un filtre littéral sur le titre.')
  return {id: data.id, name: data.name.trim(), needle: data.view.text.trim()}
}

function elem(tag, text, cls) {
  const node = document.createElement(tag)
  if (text !== undefined) node.textContent = text
  if (cls) node.className = cls
  return node
}
function button(text, click) {
  const result = elem('button', text)
  result.type = 'button'
  result.onclick = click
  return result
}
function toggle(name, checked, onchange) {
  const label = elem('label', undefined, 'plugin-toggle')
  const box = elem('input')
  box.type = 'checkbox'
  box.checked = checked
  box.onchange = () => onchange(box.checked)
  label.append(box, document.createTextNode(name))
  return label
}

export function mountNotebookPlugins(root, {host, openNote}) {
  const personal = new Map()
  let atlasEnabled = true, destroyed = false, lookup = 0, visible = null
  const shortcuts = elem('div', undefined, 'plugin-shortcuts')
  const atlasRoot = elem('section', undefined, 'plugin-atlas')
  const dialog = elem('dialog', undefined, 'plugin-dialog')
  dialog.setAttribute('aria-label', 'Extensions du carnet')
  const body = elem('div', undefined, 'plugin-body')
  const close = button('Fermer', () => dialog.close())
  dialog.append(body, close)
  const manage = button('Extensions', () => { showSettings(); dialog.showModal() })
  manage.setAttribute('aria-haspopup', 'dialog')
  root.append(manage, shortcuts, atlasRoot, dialog)
  let atlas, loading, activeNote
  let atlasEpoch = 0

  function releaseAtlas() {
    ++atlasEpoch
    const previous = atlas
    atlas = loading = undefined
    if (!previous) return
    // A failing optional panel must never prevent navigation, saving or teardown.
    for (const stop of [() => previous.setEnabled(false), () => previous.destroy()]) {
      try { Promise.resolve(stop()).catch(() => {}) } catch { /* Already detached. */ }
    }
  }
  function atlasUnavailable(epoch) {
    if (destroyed || epoch !== atlasEpoch) return
    releaseAtlas()
    atlasRoot.replaceChildren(elem('p', 'Atlas est indisponible.'), button('Réessayer Atlas', startAtlas))
  }
  function startAtlas() {
    const epoch = ++atlasEpoch
    atlasRoot.hidden = false
    atlasRoot.replaceChildren()
    loading = import('./atlas-plugin.js').then(({mountAtlasPanel}) => {
      if (epoch !== atlasEpoch || destroyed) return
      const surface = elem('div')
      atlasRoot.replaceChildren(surface)
      atlas = mountAtlasPanel(surface, {host, openNote})
      if (activeNote !== undefined) return atlas.select(activeNote)
    }).catch(() => atlasUnavailable(epoch))
    return loading
  }
  function invokeAtlas(method, value) {
    if (!atlasEnabled || destroyed || !atlas) return loading
    const epoch = atlasEpoch
    return Promise.resolve().then(() => {
      if (epoch === atlasEpoch) return atlas[method](value)
    }).catch(() => atlasUnavailable(epoch))
  }
  void startAtlas()

  function renderShortcuts() {
    shortcuts.replaceChildren()
    for (const item of personal.values()) {
      if (item.enabled) shortcuts.append(button(item.name, () => {
        dialog.showModal()
        void showView(item)
      }))
    }
  }

  async function showView(item) {
    if (!item.enabled || destroyed) return
    const generation = ++lookup
    visible = item
    const heading = elem('h2', item.name)
    const result = elem('div', undefined, 'plugin-matches')
    result.setAttribute('aria-live', 'polite')
    result.textContent = 'Lecture des titres…'
    body.replaceChildren(heading, elem('p', `Titre contenant « ${item.needle} »`), result,
      button('Gérer les extensions', showSettings))
    const current = () => generation === lookup && !destroyed && item.enabled && dialog.open
    try {
      // Only the trusted host interpreter sees opaque IDs and catalog paths.
      // Consult authorization before displaying even the title of a note.
      const [catalog, ids] = await Promise.all([host.list(), host.listIndexable()])
      if (!current()) return
      const allowed = new Set(ids)
      const needle = folded(item.needle)
      const matches = []
      for (const {path,noteId} of catalog) {
        if (!allowed.has(noteId)) continue
        const title = path.split('/').pop().replace(/\.(md|markdown)$/i, '')
        if (folded(title).includes(needle)) matches.push({title, noteId})
      }
      matches.sort((a,b) => a.title.localeCompare(b.title, 'fr'))
      result.replaceChildren()
      for (const {title,noteId} of matches) result.append(button(title, async () => {
        try {
          if (!current()) return
          if (!(await host.listIndexable()).includes(noteId)) {
            if (current()) await showView(item)
            return
          }
          if (!current()) return
          await openNote(noteId)
          if (visible === item && dialog.open) dialog.close()
        } catch { if (current()) result.textContent = 'Note indisponible.' }
      }))
      if (!matches.length) result.textContent = 'Aucun titre correspondant.'
    } catch { if (current()) result.textContent = 'Titres indisponibles.' }
  }

  function showSettings() {
    ++lookup
    visible = null
    const managed = elem('div', undefined, 'plugin-installed')
    managed.append(toggle('Atlas des notes', atlasEnabled, enabled => {
      atlasEnabled = enabled
      if (enabled) void startAtlas()
      else {
        releaseAtlas()
        atlasRoot.hidden = true
        atlasRoot.replaceChildren()
      }
    }))
    managed.append(elem('p', 'Semantic Atlas analyse les notes autorisées sur cet appareil. La recherche par le sens et la carte utilisent Granite après votre accord.'))
    for (const item of personal.values()) {
      const row = elem('div', undefined, 'plugin-row')
      const remove = button('Retirer', () => {
        personal.delete(item.id)
        renderShortcuts()
        showSettings()
      })
      remove.setAttribute('aria-label', `Retirer ${item.name}`)
      row.append(toggle(item.name, item.enabled, enabled => {
        item.enabled = enabled
        renderShortcuts()
      }), remove)
      managed.append(row)
    }
    const label = elem('label', 'Définition JSON')
    const input = elem('textarea')
    input.rows = 5
    input.maxLength = 8192
    input.spellcheck = false
    input.autocomplete = 'off'
    input.placeholder = '{"schema": 1, …}'
    label.append(input)
    const preview = elem('div', undefined, 'plugin-feedback')
    preview.setAttribute('aria-live', 'polite')
    const clearPreview = () => preview.replaceChildren()
    input.oninput = clearPreview
    const review = button('Examiner la définition', () => {
      clearPreview()
      try {
        const candidate = parsePluginDefinition(input.value)
        if (personal.has(candidate.id) || [...personal.values()].some(p => folded(p.name) === folded(candidate.name)))
          throw Error('Cette extension est déjà présente.')
        preview.append(elem('strong', candidate.name), elem('p', `Titre contenant « ${candidate.needle} »`),
          elem('p', 'Lire les titres des notes autorisées.'), button('Ajouter et activer', () => {
            personal.set(candidate.id, {...candidate,enabled:true})
            renderShortcuts()
            showSettings()
          }))
      } catch (error) {
        preview.textContent = `Définition refusée. ${error.message}`
      }
    })
    const fill = button('Insérer un exemple', () => {
      input.value = JSON.stringify(example, null, 2)
      clearPreview()
      input.focus()
    })
    body.replaceChildren(elem('h2', 'Extensions du carnet'), managed,
      elem('h3', 'Ajouter une vue personnelle'),
      elem('p', 'Collez une définition de source connue. Un filtre trompeur peut masquer des notes dans cette vue. Vérifiez son nom, son filtre et son accès avant de l’activer.'),
      elem('p', 'Le format JSON permet de filtrer les titres. Les vues ajoutées restent dans cet onglet jusqu’au rechargement.'),
      label, fill, review, preview)
  }

  dialog.addEventListener('close', () => {
    if (dialog.open) return
    ++lookup
    visible = null
    body.replaceChildren()
  })
  return {
    select(noteId) {
      if (destroyed) return
      activeNote = noteId
      return invokeAtlas('select', noteId)
    },
    refresh() {
      if (destroyed) return
      const work = [invokeAtlas('refresh')]
      if (visible && dialog.open) work.push(showView(visible))
      return Promise.all(work)
    },
    destroy() {
      destroyed = true
      ++lookup
      visible = null
      personal.clear()
      if (dialog.open) dialog.close()
      activeNote = undefined
      releaseAtlas()
      for (const node of [manage,shortcuts,atlasRoot,dialog]) node.remove()
    },
  }
}
