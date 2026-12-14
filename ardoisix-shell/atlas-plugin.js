// SPDX-FileCopyrightText: 2026 Progressive Web Office contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import modules from './modules.js'

function element(tag, value) {
  const node = document.createElement(tag)
  if (value !== undefined) node.textContent = value
  return node
}
function button(label, action) {
  const node = element('button', label)
  node.type = 'button'
  node.onclick = action
  return node
}
const number = new Intl.NumberFormat('fr', {maximumFractionDigits:2})

/** The title, search box and controls survive result updates during typing and indexing. */
export function mountAtlasPanel(root, {host, openNote}) {
  let selected, generation = 0, enabled = true, destroyed = false
  let live, phase = 'off', activation = 0, corpus = [], readyCorpus = false
  let queryGeneration = 0, mapGeneration = 0, timer
  const visited = new Set()
  const current = request => enabled && !destroyed && request === generation
  const allowed = async () => new Set(await host.listIndexable?.() ?? [])
  root.classList.add('atlas-panel')
  root.setAttribute('role','region')
  root.setAttribute('aria-label','Notes liées')

  const heading = element('h2','Notes liées')
  const modelStatus = element('p')
  modelStatus.setAttribute('aria-live','polite')
  const toggle = button('', () => phase === 'loading' || phase === 'on' ? stopByUser() : void activate())
  const mapButton = button('Ouvrir la carte Atlas', () => void showMap())
  const status = element('p')
  status.setAttribute('role','status')
  const related = element('div')
  const searchLabel = element('label','Rechercher par le sens')
  const input = element('input')
  input.type = 'search'
  input.autocomplete = 'off'
  input.spellcheck = false
  searchLabel.append(input)
  const searchStatus = element('p')
  searchStatus.setAttribute('aria-live','polite')
  const searchList = element('div')
  const mapDialog = element('dialog')
  mapDialog.setAttribute('aria-label','Carte Atlas')
  const mapLabel = element('p')
  const mapSurface = element('div')
  const closeMapButton = button('Fermer la carte', closeMap)
  mapDialog.append(element('h2','Carte Atlas'), mapLabel, mapSurface, closeMapButton)
  mapDialog.addEventListener('close', () => {
    if (!mapDialog.open) { mapGeneration++; mapSurface.replaceChildren() }
  })

  function mountControls() {
    root.replaceChildren(heading, modelStatus, toggle, status, related, mapButton, searchLabel,
      searchStatus, searchList, mapDialog)
    root.hidden = false
    controls()
  }
  function controls() {
    toggle.textContent = phase === 'on' ? 'Désactiver le calcul par le sens'
      : phase === 'loading' ? 'Annuler le chargement'
      : phase === 'error' ? 'Réessayer la recherche par sens' : 'Activer la recherche par sens'
    input.disabled = phase !== 'on'
    mapButton.disabled = phase !== 'on' || !readyCorpus
    mapButton.hidden = phase !== 'on'
  }
  function closeMap() {
    ++mapGeneration
    if (mapDialog.open) mapDialog.close()
    mapSurface.replaceChildren()
  }
  function invalidateQuery(clearText) {
    ++queryGeneration
    clearTimeout(timer)
    if (clearText) input.value = ''
    searchList.replaceChildren()
    searchStatus.textContent = ''
  }
  function stopModel(next, message) {
    ++activation
    const previous = live
    live = undefined
    phase = next
    invalidateQuery(true)
    closeMap()
    try { previous?.dispose() } catch { /* The editor remains usable. */ }
    modelStatus.textContent = message
    controls()
  }
  function stopByUser() {
    stopModel('off', phase === 'loading' ? 'Chargement annulé.' : 'Calcul par le sens désactivé.')
    void refresh()
  }
  async function activate() {
    const attempt = ++activation
    const ongoing = () => attempt === activation && enabled && !destroyed
    phase = 'loading'
    modelStatus.textContent = 'Préparation du modèle local…'
    controls()
    try {
      const {createLiveAtlas} = await import('./atlas-live.js')
      if (!ongoing()) return
      live = createLiveAtlas()
      const accepted = await live.enable(progress => {
        if (!ongoing() || phase !== 'loading') return
        if (typeof progress === 'string') modelStatus.textContent = progress
        else if (Number.isFinite(progress?.done) && Number.isFinite(progress?.total) && progress.total > 0) {
          const percent = Math.max(0, Math.min(100, Math.floor(100 * progress.done / progress.total)))
          modelStatus.textContent = `Chargement du modèle local · ${percent} %`
        }
      })
      if (!ongoing()) return
      if (!accepted) {
        stopModel('off', 'Activation refusée. Le classement par vocabulaire reste disponible.')
        return
      }
      phase = 'on'
      modelStatus.textContent = 'Semantic Atlas · Granite actif sur cet appareil.'
      controls()
      await refresh()
    } catch {
      if (ongoing()) {
        stopModel('error','Le modèle local est indisponible. Vous pouvez réessayer.')
        void refresh()
      }
    }
  }

  async function openResult(id, request, drift = false) {
    try {
      const latest = await allowed()
      if (!current(request)) return
      if (!latest.has(selected) || !latest.has(id)) { await refresh(); return }
      if (drift) visited.add(selected)
      await openNote(id)
    } catch {
      if (current(request)) status.textContent = 'Cette note ne peut pas être ouverte.'
    }
  }
  function renderHits(target, hits, request, semantic) {
    const list = element('ol')
    for (const hit of hits) {
      const item = element('li')
      const detail = semantic ? 'Score ' + number.format(hit.score)
        : hit.score + (hit.score > 1 ? ' termes communs' : ' terme commun') + ' · ' + hit.words.slice(0,4).join(', ')
      item.append(button(hit.path.replace(/\.md$/i,''),() => void openResult(hit.id,request)), element('small',detail))
      list.append(item)
    }
    target.replaceChildren(list)
  }
  function safeHits(rows, notes, omit) {
    const visible = new Map(notes.map(note => [note.id,note.path]))
    const used = new Set()
    return rows.filter(hit => {
      if (hit.id === omit || !visible.has(hit.id) || !Number.isFinite(hit.score) || used.has(hit.id)) return false
      used.add(hit.id)
      return true
    }).map(hit => ({id:hit.id, path:visible.get(hit.id), score:hit.score}))
  }
  function lexicalHits(atlas, notes, here) {
    const frequencies = new Map()
    for (const note of notes) {
      for (const word of atlas.sharedWords(note.text,note.text,new Map(),notes.length,Infinity))
        frequencies.set(word,(frequencies.get(word) ?? 0)+1)
    }
    return notes.filter(note=>note.id!==here.id).map(note => {
      const words = atlas.sharedWords(here.text,note.text,frequencies,notes.length,Infinity)
      return {id:note.id,path:note.path,words,score:words.length}
    }).filter(hit=>hit.score>0).sort((a,b)=>b.score-a.score || a.path.localeCompare(b.path,'fr'))
  }
  async function denySelection(request) {
    if (!current(request)) return
    readyCorpus = false
    corpus = []
    controls()
    status.textContent = 'Cette note ne peut pas être analysée.'
    if (phase === 'on') await live.rank([],selected)
  }

  async function refresh() {
    const request = ++generation
    invalidateQuery(false)
    closeMap()
    readyCorpus = false
    corpus = []
    related.replaceChildren()
    controls()
    if (!current(request)) return
    if (globalThis.ardoisixVault && !root.getClientRects().length) {
      root.ardoisixShown ??= new ResizeObserver(() => {
        if (root.ardoisixStale && root.getClientRects().length) { root.ardoisixStale = false; void refresh() }
      })
      root.ardoisixShown.observe(root)
      root.ardoisixStale = true
      return
    }
    try {
      if (!selected) {
        status.textContent = ''
        if (phase === 'on') await live.rank([],selected)
        return
      }
      status.textContent = 'Recherche des notes liées…'
      const grants = await allowed()
      if (!current(request)) return
      if (!grants.has(selected)) return await denySelection(request)
      const [atlas,{readMarkdown},{documentText},catalog] = await Promise.all([
        import(modules.atlas),import(modules.reader),import(modules.search),host.list(),
      ])
      const notes = []
      for (const {noteId,path} of catalog) {
        if (!current(request)) return
        if (!grants.has(noteId)) continue
        const now = await allowed()
        if (!current(request)) return
        if (!now.has(selected)) return await denySelection(request)
        if (!now.has(noteId)) continue
        const record = await host.read(noteId)
        if (!current(request)) return
        if (record?.kind !== 'opened' || record.noteId !== noteId || typeof record.source !== 'string') continue
        notes.push({id:noteId,path,source:record.source})
      }
      const latest = await allowed()
      if (!current(request)) return
      const readable = notes.filter(n=>latest.has(n.id))
      const here = readable.find(n=>n.id===selected)
      if (!here) return await denySelection(request)
      const semantic = phase === 'on'
      let hits
      if (semantic) {
        const rows = await live.rank(readable,selected)
        if (!current(request) || phase !== 'on') return
        hits = safeHits(rows,readable,selected)
      } else {
        const textNotes = readable.map(note => ({id:note.id,path:note.path,text:documentText(readMarkdown(note.source))}))
        hits = lexicalHits(atlas,textNotes,textNotes.find(note=>note.id===selected))
      }
      const final = await allowed()
      if (!current(request)) return
      if (readable.some(n=>!final.has(n.id))) return refresh()
      corpus = semantic ? readable : []
      readyCorpus = semantic
      controls()
      status.textContent = semantic ? 'Proximité par le sens · modèle local.'
        : 'Vocabulaire commun · classement par nombre de termes partagés dans le texte.'
      if (hits.length) {
        renderHits(related,hits,request,semantic)
        const drift = button('Dériver vers une note liée', () => {
          const next = atlas.walkNext(hits,visited,false)
          if (next) void openResult(next.id,request,true)
        })
        drift.disabled = hits.every(hit=>visited.has(hit.id))
        related.append(drift)
      } else related.append(element('p','Aucune autre note liée.'))
      if (semantic && input.value.trim()) void search()
    } catch {
      if (!current(request)) return
      if (phase === 'on') {
        stopModel('error','Échec du calcul par le sens. Le classement par vocabulaire reste disponible.')
        return refresh()
      }
      status.textContent = 'Les notes liées sont indisponibles.'
    }
  }

  async function search() {
    clearTimeout(timer)
    const ticket = ++queryGeneration, request = generation, query = input.value.trim()
    const active = () => ticket === queryGeneration && current(request) && phase === 'on'
    searchList.replaceChildren()
    searchStatus.textContent = ''
    if (!query || !active() || !readyCorpus) return
    searchStatus.textContent = 'Recherche par le sens…'
    try {
      const before = await allowed()
      if (!active()) return
      if (corpus.some(n=>!before.has(n.id))) { await refresh(); return }
      const rows = await live.search(corpus,query)
      if (!active()) return
      const latest = await allowed()
      if (!active()) return
      if (corpus.some(n=>!latest.has(n.id))) { await refresh(); return }
      const hits = safeHits(rows,corpus)
      searchStatus.textContent = hits.length ? 'Résultats par le sens' : 'Aucune note trouvée.'
      if (hits.length) renderHits(searchList,hits,request,true)
    } catch { if (active()) searchStatus.textContent = 'La recherche par le sens a échoué.' }
  }
  function scheduleSearch(event) {
    invalidateQuery(false)
    if (!event.isComposing && input.value.trim()) timer = setTimeout(()=>void search(),180)
  }
  input.addEventListener('input', scheduleSearch)
  input.addEventListener('compositionstart', () => invalidateQuery(false))
  input.addEventListener('compositionend', scheduleSearch)
  input.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); void search() }
  })
  async function showMap() {
    if (phase !== 'on' || !readyCorpus || mapDialog.open) return
    const ticket = ++mapGeneration, request = generation
    const active = () => ticket === mapGeneration && current(request) && mapDialog.open && phase === 'on'
    mapLabel.textContent = 'Préparation de la carte…'
    mapSurface.replaceChildren()
    mapDialog.showModal()
    try {
      const before = await allowed()
      if (!active()) return
      if (corpus.some(n=>!before.has(n.id))) { await refresh(); return }
      const {element:map,mode} = await live.map(corpus)
      if (!active()) return
      const latest = await allowed()
      if (!active()) return
      if (corpus.some(n=>!latest.has(n.id))) { await refresh(); return }
      mapLabel.textContent = mode === 'links' ? 'Carte des liens' : 'Carte par le sens'
      map.addEventListener('sa-open', event => {
        const id = typeof event.detail === 'string' ? event.detail : event.detail?.id
        if (!active() || !corpus.some(n=>n.id===id)) return
        closeMap()
        void openResult(id,request)
      })
      mapSurface.replaceChildren(map)
    } catch { if (active()) mapLabel.textContent = 'La carte est indisponible.' }
  }

  function suspend() {
    ++generation
    readyCorpus = false
    corpus = []
    visited.clear()
    related.replaceChildren()
    stopModel('off','')
    root.hidden = true
    root.replaceChildren()
  }
  mountControls()
  return {
    select(noteId) { selected = noteId; return refresh() },
    refresh,
    setEnabled(value) {
      enabled = Boolean(value)
      if (!enabled || destroyed) { suspend(); return }
      mountControls()
      return refresh()
    },
    destroy() { destroyed = true; selected = undefined; suspend() },
  }
}
