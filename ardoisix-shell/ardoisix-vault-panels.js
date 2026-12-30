// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later

// Side panels over the whole vault: the outgoing links of the open note, the tags and
// the properties of the notes with the number of notes using each. The Rust side reads
// the notes (also in an encrypted vault); these panels only show what it found, as text.
import {filterNames, notesWithTag, outgoingLinks, sortItems, tagTree} from './ardoisix-vault-panels-model.mjs'
import {namesFile} from './ardoisix-graph-model.mjs'
import {createManyUIPanel} from './ardoisix-manyui-panel.mjs'

const element = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props)
  node.append(...children.filter(child => child !== null && child !== undefined))
  return node
}
const number = count => Number(count ?? 0).toLocaleString('fr-FR')
const plural = (count, one, many) => `${number(count)} ${count === 1 ? one : many}`
const nameOf = path => path.split('/').pop().replace(/\.md$/i, '')
/** Most rows drawn at once; the next ones come with « Afficher plus ». */
const PAGE = 200
const ORDERS = [['count', 'par nombre'], ['name', 'par nom (A → Z)'], ['name-desc', 'par nom (Z → A)']]
const KINDS = {
  text: ['T', 'Texte'], number: ['#', 'Nombre'], checkbox: ['☑', 'Case à cocher'], date: ['◷', 'Date'],
  datetime: ['◷', 'Date et heure'], list: ['≡', 'Liste'], object: ['{}', 'Objet'],
}

/** A note row: its name, its folder as a hint, opening it on a click. */
function noteButton(path, open) {
  const folder = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : ''
  const button = element('button', {type: 'button', className: 'ardoisix-vault-note', title: path},
    element('span', {className: 'ardoisix-vault-name', textContent: nameOf(path)}),
    folder ? element('span', {className: 'ardoisix-vault-folder', textContent: folder}) : null)
  button.dataset.path = path
  button.onclick = () => open(path)
  return element('li', {}, button)
}

/** Rows of a list, PAGE at a time. */
function paged(items, draw) {
  const list = element('ul', {className: 'ardoisix-vault-list'})
  let shown = 0
  const more = element('button', {type: 'button', className: 'ardoisix-vault-more'})
  const next = () => {
    const end = Math.min(items.length, shown + PAGE)
    for (; shown < end; shown++) list.insertBefore(draw(items[shown]), moreRow)
    moreRow.hidden = shown >= items.length
    more.textContent = `Afficher plus (${number(items.length - shown)})`
  }
  const moreRow = element('li', {}, more)
  list.append(moreRow)
  more.onclick = next
  next()
  return list
}

/** Search box and sort button over a list of named items. */
function toolbar(label, onchange) {
  const search = element('input', {type: 'search', className: 'ardoisix-vault-search', placeholder: 'Filtrer…', autocomplete: 'off'})
  search.setAttribute('aria-label', label)
  let order = 0
  const sort = element('button', {type: 'button', className: 'ardoisix-vault-sort', textContent: '⇅'})
  const describe = () => {
    sort.title = `Trier ${ORDERS[order][1]}`
    sort.setAttribute('aria-label', `Trier ${ORDERS[order][1]}`)
  }
  describe()
  sort.onclick = () => { order = (order + 1) % ORDERS.length; describe(); onchange() }
  let typing = 0
  search.oninput = () => { clearTimeout(typing); typing = setTimeout(onchange, 120) }
  return {
    element: element('div', {className: 'ardoisix-vault-bar'}, search, sort),
    query: () => search.value,
    order: () => ORDERS[order][0],
  }
}

/** A row that shows more below it when its button is pressed. */
function expander(label, count, fill, {prefix = null, title = ''} = {}) {
  const button = element('button', {type: 'button', className: 'ardoisix-vault-item', title},
    prefix, element('span', {className: 'ardoisix-vault-name', textContent: label}),
    element('span', {className: 'ardoisix-vault-count', textContent: number(count)}))
  button.setAttribute('aria-expanded', 'false')
  const row = element('li', {}, button)
  let below = null
  button.onclick = async () => {
    if (below) {
      below.remove()
      below = null
      button.setAttribute('aria-expanded', 'false')
      return
    }
    button.setAttribute('aria-expanded', 'true')
    below = element('div', {className: 'ardoisix-vault-below', textContent: 'Lecture…'})
    row.append(below)
    const content = await fill()
    if (below) below.replaceChildren(content)
  }
  return row
}

function panel(label) {
  const status = element('p', {className: 'ardoisix-vault-status'})
  status.setAttribute('role', 'status')
  const body = element('div', {className: 'ardoisix-vault-body'})
  const root = element('section', {className: 'ardoisix-vault-panel'}, status, body)
  root.setAttribute('aria-label', label)
  return {root, status, body}
}

/**
 * Mount the panels. `summary` and `graph` are shared loads (`get()`, `invalidate()`) of the
 * summary and the graph of the vault, `values(name)` reads the values of a property,
 * `open(path)` opens a note and `current()` gives the path of the note shown. `manyui`, when
 * given, is `{enabled(), load()}`: while `enabled()`, ManyUI draws the tags (WEB-013) and the
 * outgoing links (WEB-015), and the usual list comes back whenever loading, building or
 * drawing fails.
 */
export function mountVaultPanels({summary, graph, values, open, current, manyui = null}) {
  let stopped = false
  // --- Outgoing links of the open note ------------------------------------------------
  const out = panel('Liens sortants')
  let outgoingFor
  // Drawn by ManyUI (WEB-015): folded sections, the window and the focus are this host's
  // state; a new note starts at the top.
  const linkState = {collapsed: new Set(), offset: 0, focused: null, path: null}
  const linksView = manyui && createManyUIPanel({
    screen: 'ardoisix-links', name: 'outgoing links', host: element('div', {className: 'ardoisix-manyui-links'}),
    load: () => manyui.load(), pick: loaded => loaded.buildLinks,
    options: {activateOn: 'click', showTitle: false, density: 'compact'},
    onItem(action, item, raw) {
      linkState.focused = raw
      if (item[0] === 'note' && action === 'activate') open(item[1])
      else if (item[0] === 'section' && (action === 'toggle' || action === 'activate')) {
        if (!linkState.collapsed.delete(item[1])) linkState.collapsed.add(item[1])
        void drawOutgoing()
      }
    },
    onNeed(first) { linkState.offset = first; void drawOutgoing() },
  })
  function drawManyUILinks(links, path) {
    if (linkState.path !== path) Object.assign(linkState, {path, offset: 0, focused: null})
    const paths = items => items.map(item => item.path)
    return linksView.draw(out.body, {
      title: 'Liens sortants', labels: {link: 'Lien', count: 'Nombre', found: 'Liens', files: 'Fichiers', missing: 'Non trouvés'},
      found: paths(links.found), files: paths(links.files), missing: paths(links.missing),
      collapsed: [...linkState.collapsed], offset: linkState.offset, focused: linkState.focused,
    })
  }
  async function drawOutgoing() {
    const path = current()
    outgoingFor = path
    if (!path) {
      out.status.textContent = 'Ouvrez une note pour voir les notes qu’elle cite.'
      out.body.replaceChildren()
      return
    }
    const links = outgoingLinks(await graph.get(), path)
    if (stopped || path !== outgoingFor) return
    if (!links) { out.status.textContent = 'Liens sortants indisponibles.'; out.body.replaceChildren(); return }
    const total = links.found.length + links.files.length + links.missing.length
    out.status.textContent = total ? plural(total, 'lien sortant', 'liens sortants') : 'Aucun lien sortant.'
    if (total && manyui?.enabled() && await drawManyUILinks(links, path)) return
    linksView?.close()
    const sections = []
    if (links.found.length) sections.push(element('h3', {textContent: 'Liens'}), paged(links.found, item => noteButton(item.path, open)))
    if (links.files.length) {
      sections.push(element('h3', {textContent: 'Fichiers'}), paged(links.files, item => element('li', {},
        element('span', {className: 'ardoisix-vault-file', textContent: item.path, title: 'Fichier du coffre inséré ou lié par la note'}))))
    }
    if (links.missing.length) {
      sections.push(element('h3', {textContent: 'Non trouvés'}), paged(links.missing, item => element('li', {},
        element('span', {className: 'ardoisix-vault-missing', textContent: item.path,
          title: namesFile(item.path) ? 'Fichier absent du coffre' : 'Note absente : cliquez sur le lien dans la note pour la créer'}))))
    }
    out.body.replaceChildren(...sections)
  }

  // --- Tags ---------------------------------------------------------------------------
  const tags = panel('Mots-clés')
  const tagBar = toolbar('Filtrer les mots-clés', () => void drawTags())
  tags.root.prepend(tagBar.element)
  const tagNotes = tag => async () => {
    const paths = notesWithTag(await graph.get(), tag)
    return paths.length ? paged(paths, path => noteButton(path, open)) : element('p', {textContent: 'Aucune note.'})
  }
  function tagRow(node) {
    const row = expander(`#${node.name}`, node.total, tagNotes(node.tag), {title: `Notes avec #${node.tag}`})
    if (node.children?.length) {
      const twisty = element('button', {type: 'button', className: 'ardoisix-vault-twisty', textContent: '▸'})
      twisty.setAttribute('aria-label', `Afficher les mots-clés sous #${node.tag}`)
      twisty.setAttribute('aria-expanded', 'false')
      let children = null
      twisty.onclick = () => {
        if (children) { children.remove(); children = null } else {
          children = paged(sortItems(node.children, tagBar.order()), tagRow)
          children.classList.add('ardoisix-vault-nested')
          row.append(children)
        }
        twisty.textContent = children ? '▾' : '▸'
        twisty.setAttribute('aria-expanded', String(Boolean(children)))
      }
      row.prepend(twisty)
      row.classList.add('ardoisix-vault-parent')
    }
    return row
  }
  // --- Tags drawn by ManyUI (WEB-013) -------------------------------------------------
  // Expansion, the tags shown, the window and the focus are this host's state; each change
  // is a new revision of the document, and intents of an older revision are ignored.
  const tagState = {expanded: new Set(), shown: new Set(), offset: 0, revision: 0, focused: null}
  let tagView = null
  const said = new Set()
  const fallback = reason => {
    if (said.has(reason)) return
    said.add(reason)
    console.warn(`ManyUI tags panel: ${reason}; showing the usual tags panel.`)
  }
  const closeTagView = () => { tagView?.component.unmount(); tagView = null }
  async function onTagIntent(event) {
    if (event?.type !== 'item' || event.screen_id !== 'ardoisix-tags') return
    if (event.revision !== undefined && event.revision !== tagState.revision) return
    const {action} = event
    if (action.type === 'need') { tagState.offset = action.first; void drawTags(); return }
    if (typeof action.item !== 'string') return
    let item
    try { item = JSON.parse(action.item) } catch { return }
    tagState.focused = action.item
    if (item[0] === 'note') { if (action.type === 'activate') open(item[2]); return }
    if (item[0] !== 'tag') return
    const tag = item[1]
    if (action.type === 'toggle') {
      if (tagState.shown.has(tag) || tagState.expanded.has(tag)) { tagState.shown.delete(tag); tagState.expanded.delete(tag) } else tagState.expanded.add(tag)
    } else if (action.type === 'activate') {
      if (!tagState.shown.delete(tag)) tagState.shown.add(tag)
    } else return
    void drawTags()
  }
  async function drawManyUITags(data) {
    const loaded = await manyui.load()
    if (!loaded.ok) { fallback(loaded.reason); return false }
    const nodes = tagState.shown.size ? await graph.get() : null
    let doc
    try {
      doc = loaded.build({
        screen: 'ardoisix-tags', revision: ++tagState.revision, title: 'Mots-clés', labels: {tag: 'Mot-clé', notes: 'Notes'},
        tags: data.tags, order: tagBar.order(), query: tagBar.query().trim(), expanded: [...tagState.expanded],
        shown: [...tagState.shown].map(tag => ({tag, notes: notesWithTag(nodes, tag)})), offset: tagState.offset, focused: tagState.focused,
      })
    } catch (error) { fallback(error.message); return false }
    if (stopped) return true
    if (!tagView) {
      const host = element('div', {className: 'ardoisix-manyui-tags'})
      let refusal = null
      const component = loaded.mount(host, {manyui: loaded.manyui, activateOn: 'click', showTitle: false, density: 'compact', onIntent: event => void onTagIntent(event),
        onError: refused => { refusal = refused }})
      tagView = {host, component, refusal: () => refusal}
    }
    if (!tagView.component.render(doc)) {
      fallback(`the component refused the document (${tagView.refusal()?.code ?? 'no code'})`)
      closeTagView()
      return false
    }
    if (!tags.body.contains(tagView.host)) tags.body.replaceChildren(tagView.host)
    return true
  }

  async function drawTags() {
    const data = await summary.get()
    if (!data) { tags.status.textContent = 'Mots-clés indisponibles.'; tags.body.replaceChildren(); return }
    const skipped = data.skipped ? `, ${plural(data.skipped, 'note non lue', 'notes non lues')}` : ''
    tags.status.textContent = data.tags.length
      ? `${plural(data.tags.length, 'mot-clé', 'mots-clés')} dans ${plural(data.notes, 'note', 'notes')}${skipped}`
      : skipped ? `Aucun mot-clé dans les notes lues${skipped}` : 'Aucun mot-clé dans les notes.'
    if (manyui?.enabled() && await drawManyUITags(data)) return
    const query = tagBar.query().trim()
    // A search lists every matching tag by its whole name; otherwise nested tags fold.
    const items = query
      ? sortItems(filterNames(data.tags.map(tag => ({...tag, total: tag.count})), query), tagBar.order())
      : sortItems(tagTree(data.tags), tagBar.order())
    closeTagView()
    tags.body.replaceChildren(paged(items, item => query
      ? expander(`#${item.name}`, item.count, tagNotes(item.name), {title: `Notes avec #${item.name}`})
      : tagRow(item)))
  }

  // --- Properties ---------------------------------------------------------------------
  const props = panel('Toutes les propriétés')
  const propBar = toolbar('Filtrer les propriétés', () => void drawProperties())
  props.root.prepend(propBar.element)
  const valueRows = name => async () => {
    const found = await values(name)
    if (!found.length) return element('p', {textContent: 'Aucune valeur.'})
    return paged(found, value => expander(value.value, value.count,
      async () => paged(value.notes, path => noteButton(path, open)), {title: `${name} : ${value.value}`}))
  }
  async function drawProperties() {
    const data = await summary.get()
    // A host that cannot read properties (the browser's graph) gives them as null: unknown, not none.
    if (!data || !Array.isArray(data.properties)) { props.status.textContent = 'Propriétés indisponibles.'; props.body.replaceChildren(); return }
    const items = sortItems(filterNames(data.properties, propBar.query()), propBar.order())
    props.status.textContent = data.properties.length
      ? `${plural(data.properties.length, 'propriété', 'propriétés')} dans ${plural(data.notes, 'note', 'notes')}`
      : 'Aucune propriété dans les notes.'
    props.body.replaceChildren(paged(items, property => {
      const [glyph, kind] = KINDS[property.kind] ?? KINDS.text
      // The kind is in the title of the row; the glyph is decoration.
      const mark = element('span', {className: 'ardoisix-vault-kind', textContent: glyph})
      mark.setAttribute('aria-hidden', 'true')
      return expander(property.name, property.count, valueRows(property.name), {prefix: mark, title: `${property.name} (${kind.toLowerCase()})`})
    }))
  }

  // --- Following the vault and the open note -------------------------------------------
  const views = [[out.root, drawOutgoing], [tags.root, drawTags], [props.root, drawProperties]]
  const stale = new Set(views.map(([root]) => root))
  const pending = new Set()
  const visible = root => root.isConnected && root.offsetParent !== null
  let watch = 0
  let manyuiOn = Boolean(manyui?.enabled())
  function poll() {
    // Turning the ManyUI panels on or off draws the tags and the outgoing links again.
    const on = Boolean(manyui?.enabled())
    if (on !== manyuiOn) { manyuiOn = on; stale.add(tags.root); stale.add(out.root) }
    for (const [root, draw] of views) {
      if (!visible(root)) continue
      if (stale.has(root) || (root === out.root && current() !== outgoingFor)) {
        stale.delete(root)
        // This draw already reads the changed vault. Redrawing it when the
        // debounce expires would collapse rows the user has just expanded.
        pending.delete(root)
        void draw()
      }
    }
  }
  let changed = 0
  const onChange = () => {
    clearTimeout(changed)
    for (const [root] of views) pending.add(root)
    changed = setTimeout(() => {
      for (const root of pending) stale.add(root)
      pending.clear()
      poll()
    }, 800)
  }
  document.addEventListener('ardoisix:notes-changed', onChange)
  return {
    outgoing: out.root,
    tags: tags.root,
    properties: props.root,
    start() {
      stopped = false
      if (!watch) watch = setInterval(poll, 700)
      poll()
    },
    stop() {
      stopped = true
      closeTagView()
      linksView?.close()
      clearInterval(watch)
      clearTimeout(changed)
      watch = 0
      document.removeEventListener('ardoisix:notes-changed', onChange)
    },
  }
}
