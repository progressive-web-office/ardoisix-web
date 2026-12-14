// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * Base views in notes: a `base` code block shows the view its YAML describes (table,
 * cards or list) in reading mode and, while the caret is elsewhere, in the visual
 * editor. The Rust process reads the notes and runs the view; this module only draws
 * its result, by chunks of rows, without ever inserting HTML from the notes.
 */

import modules from './modules.js'
import {appendByChunks} from './ardoisix-chunks.js'
import {icon} from './ardoisix-icons.js'
import {t} from './ardoisix-i18n.js'
import {FILE_PROPERTIES, OPERATORS, embeddedBase, filterExpression, isAdjusted, nextSort, searchResult} from './ardoisix-base-toolbar-model.mjs'

/** YAML of a new base: every note of the vault by name, in a table. */
export const NEW_BASE = `views:
  - type: table
    name: Tableau
    order:
      - file.name
      - file.folder
`

/** Rows drawn at once, and added at each step. */
export const ROWS_CHUNK = 100
const LANGUAGE = 'base'

const element = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props)
  node.append(...children.filter(child => child !== undefined && child !== null))
  return node
}

function cellNode(cell, actions) {
  switch (cell?.kind) {
    case 'text': case 'number': case 'date': return document.createTextNode(cell.text)
    case 'bool': {
      const box = element('input', {type: 'checkbox', checked: cell.value, disabled: true})
      box.setAttribute('aria-label', cell.value ? t('Oui') : t('Non'))
      return box
    }
    case 'link': {
      if (!cell.path && !cell.url) return element('span', {className: 'ardoisix-base-unresolved', textContent: cell.text})
      const link = element('a', {href: cell.url ?? '#', textContent: cell.text, className: cell.url ? 'ardoisix-base-url' : 'ardoisix-base-note'})
      link.addEventListener('click', event => {
        event.preventDefault()
        event.stopPropagation()
        if (cell.path) actions.openNote?.(cell.path)
        else actions.openUrl?.(cell.url)
      })
      return link
    }
    case 'list': {
      const span = element('span', {className: 'ardoisix-base-list'})
      cell.items.forEach((item, index) => {
        if (index) span.append(', ')
        span.append(cellNode(item, actions))
      })
      return span
    }
    case 'image': return element('span', {className: 'ardoisix-base-image', textContent: `🖼 ${cell.src}`})
    case 'icon': return element('span', {className: 'ardoisix-base-icon', textContent: cell.name})
    case 'error': return element('span', {className: 'ardoisix-base-error', textContent: '⚠', title: cell.text})
    default: return document.createTextNode('')
  }
}

const rowsOf = result => result.groups.flatMap(group => group.rows.map((row, index) => ({group, row, first: index === 0})))

function groupLabel(group, actions) {
  return group.key ? cellNode(group.key, actions) : document.createTextNode(t('Sans valeur'))
}

async function drawTable(result, actions) {
  const table = element('table', {className: 'ardoisix-base-table'})
  const sorted = actions.sorted?.[0]
  const header = column => {
    const th = element('th', {scope: 'col'})
    if (!actions.sortBy) { th.textContent = column.label; return th }
    // A click on a header sorts by its column: up, down, then as the base says.
    const order = sorted?.property === column.id ? (sorted.descending ? 'descending' : 'ascending') : 'none'
    th.setAttribute('aria-sort', order)
    const button = element('button', {type: 'button', className: 'ardoisix-base-sort', textContent: column.label},
      element('span', {className: 'ardoisix-base-sort-mark', textContent: order === 'ascending' ? ' ↑' : order === 'descending' ? ' ↓' : ''}))
    button.title = t('Trier par {0}', [column.label])
    button.addEventListener('click', event => { event.stopPropagation(); actions.sortBy(column.id) })
    th.append(button)
    return th
  }
  const head = element('tr', {}, ...result.columns.map(header))
  const body = element('tbody')
  table.append(element('thead', {}, head), body)
  const grouped = result.groups.length > 1 || result.groups[0]?.key
  await appendByChunks(body, rowsOf(result), ({group, row, first}) => {
    const cells = row.cells.map(cell => element('td', {}, cellNode(cell, actions)))
    const tr = element('tr', {}, ...cells)
    tr.dataset.path = row.path
    if (!grouped || !first) return tr
    const fragment = document.createDocumentFragment()
    const title = element('tr', {className: 'ardoisix-base-group'}, element('th', {colSpan: result.columns.length, scope: 'rowgroup'}, groupLabel(group, actions), ` · ${group.rows.length}`))
    fragment.append(title, tr)
    return fragment
  }, {size: ROWS_CHUNK, holder: button => element('tr', {className: 'ardoisix-chunk-more'}, element('td', {colSpan: result.columns.length}, button))})
  if (result.summaries.some(Boolean)) {
    table.append(element('tfoot', {}, element('tr', {}, ...result.summaries.map(summary => element('td', {}, summary ? cellNode(summary, actions) : '')))))
  }
  return element('div', {className: 'ardoisix-base-scroll'}, table)
}

async function drawCards(result, actions) {
  const grid = element('div', {className: 'ardoisix-base-cards'})
  await appendByChunks(grid, rowsOf(result), ({row}) => {
    const [title, ...rest] = row.cells
    const card = element('article', {className: 'ardoisix-base-card'})
    if (row.image && row.image.kind !== 'empty') card.append(element('div', {className: 'ardoisix-base-card-image'}, cellNode(row.image, actions)))
    card.append(element('h4', {}, cellNode(title, actions)))
    const details = element('dl')
    rest.forEach((cell, index) => {
      if (cell.kind === 'empty') return
      details.append(element('dt', {textContent: result.columns[index + 1].label}), element('dd', {}, cellNode(cell, actions)))
    })
    if (details.childElementCount) card.append(details)
    card.dataset.path = row.path
    return card
  }, {size: ROWS_CHUNK, holder: button => element('div', {className: 'ardoisix-chunk-more'}, button)})
  return grid
}

async function drawList(result, actions) {
  const list = element('ul', {className: 'ardoisix-base-items'})
  await appendByChunks(list, rowsOf(result), ({row}) => {
    const item = element('li')
    row.cells.forEach((cell, index) => {
      if (cell.kind === 'empty') return
      if (index) item.append(element('span', {className: 'ardoisix-base-separator', textContent: ' · '}))
      item.append(cellNode(cell, actions))
    })
    item.dataset.path = row.path
    return item
  }, {size: ROWS_CHUNK})
  return list
}

const countText = (result, shown) =>
  (result.total > 1 ? t('{0} notes', [result.total]) : t('{0} note', [result.total])) + (shown < result.total ? ` · ${t('{0} affichées', [shown])}` : '')

/** The rows of a result, as a table, cards or a list. */
export function drawRows(result, actions = {}) {
  const draw = result.type === 'cards' ? drawCards : result.type === 'list' ? drawList : drawTable
  return draw(result, actions)
}

/**
 * Draw a view result: the views to switch between, the number of notes, the toolbar
 * (`actions.tools`), problems of the base, then the table, cards or list.
 */
export async function drawBase(result, actions = {}) {
  const root = element('section', {className: 'ardoisix-base'})
  root.setAttribute('aria-label', t('Base · {0}', [result.name]))
  const bar = element('div', {className: 'ardoisix-base-bar'})
  if (result.views.length > 1) {
    const tabs = element('div', {className: 'ardoisix-base-views', role: 'group'})
    tabs.setAttribute('aria-label', t('Vues de la base'))
    for (const name of result.views) {
      const tab = element('button', {type: 'button', textContent: name})
      tab.setAttribute('aria-pressed', String(name === result.name))
      tab.addEventListener('click', event => { event.stopPropagation(); actions.switchView?.(name) })
      tabs.append(tab)
    }
    bar.append(tabs)
  } else {
    bar.append(element('strong', {className: 'ardoisix-base-name', textContent: result.name}))
  }
  bar.append(element('span', {className: 'ardoisix-base-count', textContent: countText(result, rowsOf(result).length)}))
  if (actions.tools) bar.append(actions.tools)
  if (actions.edit) {
    const edit = element('button', {type: 'button', className: 'ardoisix-base-edit', textContent: '✎', title: t('Modifier la base')})
    edit.setAttribute('aria-label', t('Modifier la base'))
    edit.addEventListener('click', event => { event.stopPropagation(); actions.edit() })
    bar.append(edit)
  }
  root.append(bar)
  if (actions.panel) root.append(actions.panel)
  if (result.problems.length) {
    root.append(element('ul', {className: 'ardoisix-base-problems'}, ...result.problems.map(problem => element('li', {textContent: problem}))))
  }
  if (result.skipped) root.append(element('p', {className: 'ardoisix-base-problems', textContent: t('{0} notes non lues : le coffre dépasse la limite des vues.', [result.skipped])}))
  root.append(element('div', {className: 'ardoisix-base-rows'}, await drawRows(result, actions)))
  return root
}

const option = (value, label, selected) => element('option', {value, textContent: label, selected})
const select = (label, choices, value) => {
  const node = element('select', {}, ...choices.map(([key, text]) => option(key, text, key === value)))
  node.setAttribute('aria-label', label)
  return node
}
const button = (text, click, props = {}) => {
  const node = element('button', {type: 'button', textContent: text, ...props})
  node.addEventListener('click', event => { event.stopPropagation(); click() })
  return node
}
const removable = (text, remove) => {
  const close = button('✕', remove, {className: 'ardoisix-base-remove', title: t('Retirer')})
  close.setAttribute('aria-label', t('Retirer {0}', [text]))
  return element('li', {}, element('span', {textContent: text}), close)
}

/**
 * Fill `container` with the view of the base `source`. Its toolbar sorts, groups,
 * filters, chooses the properties shown and searches the rows for this display only;
 * `save(text)` writes the adjusted YAML in place of the base, `saveAs(name, text)` in a
 * new base.
 */
export async function mountBase(container, source, {path, edit, save, view: shownView = null} = {}) {
  const vault = globalThis.ardoisixVault
  const shell = globalThis.ardoisixShell
  let view = shownView
  let adjustment = {}
  let query = ''
  let panel = null
  let notice = ''
  let last = null
  const labels = new Map()
  const label = id => labels.get(id) ?? id
  const redraw = () => void show()
  // An emptied sort or choice of properties goes back to what the view says.
  const adjust = change => {
    adjustment = {...adjustment, ...change}
    for (const key of ['sort', 'order']) if (adjustment[key]?.length === 0) delete adjustment[key]
    notice = ''
    redraw()
  }

  const properties = async columns => {
    const names = await Promise.resolve(vault?.propertyNames?.()).catch(() => null) ?? []
    const ids = [...new Set([...columns.map(column => column.id), ...FILE_PROPERTIES, ...names])]
    return ids.map(id => [id, label(id)])
  }

  async function drawPanel(result) {
    if (!panel) return null
    const box = element('div', {className: 'ardoisix-base-panel', role: 'group'})
    box.setAttribute('aria-label', {sort: t('Tri'), group: t('Groupement'), filter: t('Filtres'), properties: t('Propriétés'), saveAs: t('Nouvelle base')}[panel])
    box.addEventListener('click', event => event.stopPropagation())
    box.addEventListener('keydown', event => { if (event.key === 'Escape') { event.stopPropagation(); panel = null; redraw() } })
    const choices = await properties(result.columns)
    if (panel === 'sort') {
      const sort = adjustment.sort ?? []
      box.append(element('ul', {className: 'ardoisix-base-chosen'}, ...sort.map((key, index) =>
        removable(`${label(key.property)} ${key.descending ? '↓' : '↑'}`, () => adjust({sort: sort.filter((_, at) => at !== index)})))))
      const property = select(t('Propriété'), choices, choices[0]?.[0])
      const direction = select(t('Sens'), [['asc', t('Croissant')], ['desc', t('Décroissant')]], 'asc')
      box.append(element('div', {className: 'ardoisix-base-line'}, property, direction,
        button(t('Ajouter le tri'), () => adjust({sort: [...sort, {property: property.value, descending: direction.value === 'desc'}]}))))
    } else if (panel === 'group') {
      const current = adjustment.groupBy
      const property = select(t('Grouper par'), [['', t('Aucun groupement')], ...choices], current?.property ?? '')
      const direction = select(t('Sens'), [['asc', t('Croissant')], ['desc', t('Décroissant')]], current?.descending ? 'desc' : 'asc')
      box.append(element('div', {className: 'ardoisix-base-line'}, property, direction,
        button(t('Appliquer'), () => adjust({groupBy: property.value ? {property: property.value, descending: direction.value === 'desc'} : null}))))
    } else if (panel === 'filter') {
      const filters = adjustment.filters ?? []
      box.append(element('ul', {className: 'ardoisix-base-chosen'}, ...filters.map((filter, index) =>
        removable(filter, () => adjust({filters: filters.filter((_, at) => at !== index)})))))
      const property = select(t('Propriété'), choices, choices[0]?.[0])
      const operator = select(t('Condition'), OPERATORS.map(([key, text]) => [key, t(text)]), 'contains')
      const value = element('input', {type: 'text', placeholder: t('Valeur')})
      value.setAttribute('aria-label', t('Valeur'))
      const syncValue = () => { value.hidden = ['empty', 'filled'].includes(operator.value) }
      operator.addEventListener('change', syncValue)
      syncValue()
      const add = () => {
        const expression = filterExpression(property.value, operator.value, value.value)
        if (expression) adjust({filters: [...filters, expression]})
      }
      value.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); add() } })
      const typed = element('input', {type: 'text', placeholder: t('ou une expression : pages > 100')})
      typed.setAttribute('aria-label', t('Expression'))
      typed.addEventListener('keydown', event => {
        if (event.key === 'Enter' && typed.value.trim()) { event.preventDefault(); adjust({filters: [...filters, typed.value.trim()]}) }
      })
      box.append(element('div', {className: 'ardoisix-base-line'}, property, operator, value, button(t('Ajouter le filtre'), add)),
        element('div', {className: 'ardoisix-base-line'}, typed))
    } else if (panel === 'properties') {
      const shown = adjustment.order ?? result.columns.map(column => column.id)
      const list = element('ul', {className: 'ardoisix-base-properties'})
      for (const [id, text] of [...shown.map(id => [id, label(id)]), ...choices.filter(([id]) => !shown.includes(id))]) {
        const check = element('input', {type: 'checkbox', checked: shown.includes(id)})
        check.addEventListener('change', () => adjust({order: check.checked ? [...shown, id] : shown.filter(other => other !== id)}))
        list.append(element('li', {}, element('label', {}, check, ` ${text}`)))
      }
      box.append(list)
    } else if (panel === 'saveAs') {
      const name = element('input', {type: 'text', value: `${result.name}`})
      name.setAttribute('aria-label', t('Nom de la nouvelle base'))
      const create = async () => {
        const text = await adjusted()
        if (text === null) { redraw(); return }
        const created = await vault?.saveBaseAs?.(name.value, text, path ?? shell?.current?.() ?? '')
        if (created) { panel = null; notice = t('Base créée : {0}', [created]); redraw() }
      }
      name.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); void create() } })
      box.append(element('div', {className: 'ardoisix-base-line'}, name, button(t('Créer la base'), () => void create())))
      queueMicrotask(() => name.select())
    }
    return box
  }

  function drawTools(result) {
    const tools = element('div', {className: 'ardoisix-base-tools', role: 'toolbar'})
    tools.setAttribute('aria-label', t('Outils de la vue'))
    // Icons with their name on hover; a number tells how many settings each adds.
    const tool = (name, text, click, count) => {
      const node = button('', click, {className: 'ardoisix-base-tool', title: text})
      node.setAttribute('aria-label', count ? `${text} (${count})` : text)
      node.append(icon(name))
      if (count) node.append(element('span', {className: 'ardoisix-base-badge', textContent: String(count)}))
      return node
    }
    const toggle = (name, iconName, text, count) => {
      const node = tool(iconName, text, () => { panel = panel === name ? null : name; redraw() }, count)
      node.setAttribute('aria-expanded', String(panel === name))
      return node
    }
    tools.append(
      toggle('sort', 'sort', t('Trier'), adjustment.sort?.length),
      toggle('group', 'group', t('Grouper'), adjustment.groupBy ? 1 : 0),
      toggle('filter', 'filter', t('Filtrer'), adjustment.filters?.length),
      toggle('properties', 'columns', t('Propriétés')))
    const search = element('input', {type: 'search', value: query, placeholder: t('Rechercher'), className: 'ardoisix-base-search'})
    search.setAttribute('aria-label', t('Rechercher dans la vue'))
    search.addEventListener('click', event => event.stopPropagation())
    search.addEventListener('input', () => { query = search.value; void showRows() })
    tools.append(search)
    if (isAdjusted(adjustment) || query) tools.append(tool('reset', t('Réinitialiser'), () => { adjustment = {}; query = ''; panel = null; notice = ''; redraw() }))
    if (isAdjusted(adjustment) && save) {
      tools.append(tool('save', t('Enregistrer dans la vue'), async () => {
        const text = await adjusted()
        if (text === null) { redraw(); return }
        source = text
        adjustment = {}
        panel = null
        notice = t('Vue enregistrée.')
        save(text)
        redraw()
      }))
    }
    if (vault?.saveBaseAs) tools.append(toggle('saveAs', 'newFile', t('Enregistrer comme nouvelle base…')))
    return tools
  }

  // The YAML of the base with the adjustments in its view; null (and a notice) when refused.
  async function adjusted() {
    if (!isAdjusted(adjustment)) return source
    const answer = await vault?.baseAdjust?.(source, view, adjustment)
    if (answer?.kind === 'adjusted') return answer.source
    notice = answer?.kind === 'invalid' ? t('Réglage refusé : {0}', [answer.message]) : t('Réglage impossible.')
    return null
  }

  let rowsRequest = 0
  async function showRows() {
    const rows = container.querySelector('.ardoisix-base-rows')
    if (!last || !rows) return
    const request = ++rowsRequest
    const found = searchResult(last, query)
    const nodes = await drawRows(found, actionsOf(found))
    if (request !== rowsRequest) return
    rows.replaceChildren(nodes)
    const count = container.querySelector('.ardoisix-base-count')
    if (count) count.textContent = query ? t('{0} sur {1}', [found.total, countText(last, rowsOf(last).length)]) : countText(last, rowsOf(last).length)
  }

  const actionsOf = result => ({
    openNote: target => void shell?.open?.(target),
    openUrl: url => void vault?.openExternal?.(url),
    switchView: name => { view = name; adjustment = {}; panel = null; notice = ''; redraw() },
    sortBy: property => adjust({sort: nextSort(adjustment.sort, property)}),
    sorted: adjustment.sort,
    edit,
    result,
  })

  let showing = 0
  async function show() {
    const request = ++showing
    container.setAttribute('aria-busy', 'true')
    let text = await adjusted()
    if (text === null) {
      // A refused adjustment leaves the view as it was, the reason shown above it.
      const reason = notice
      adjustment = {}
      text = source
      notice = reason
    }
    const result = await vault?.baseView?.(text, {view, path: path ?? shell?.current?.() ?? null})
    if (request !== showing) return
    container.removeAttribute('aria-busy')
    if (result?.kind !== 'view') {
      container.replaceChildren(element('p', {className: 'ardoisix-base-problems',
        textContent: result?.kind === 'invalid' ? t('Base illisible : {0}', [result.message]) : t('Base indisponible.')}))
      return
    }
    last = result
    for (const column of result.columns) labels.set(column.id, column.label)
    const focused = container.contains(document.activeElement) && document.activeElement.matches('.ardoisix-base-search')
    const found = searchResult(result, query)
    const tools = drawTools(result)
    const box = await drawPanel(result)
    const message = notice ? element('p', {className: 'ardoisix-base-notice', role: 'status', textContent: notice}) : null
    const panelNode = box || message ? element('div', {}, ...[message, box].filter(Boolean)) : null
    const root = await drawBase(found, {...actionsOf(result), tools, panel: panelNode})
    if (request !== showing) return
    if (query) root.querySelector('.ardoisix-base-count').textContent = t('{0} sur {1}', [found.total, countText(result, rowsOf(result).length)])
    container.replaceChildren(root)
    if (focused) root.querySelector('.ardoisix-base-search')?.focus()
  }
  await show()
}

/** Show the views of the `base` code blocks of rendered Markdown (reading mode). */
export function renderBaseBlocks(root) {
  for (const pre of root.querySelectorAll(`pre[data-code-info="${LANGUAGE}"]`)) {
    if (pre.nextElementSibling?.classList.contains('ardoisix-base-holder')) continue
    const holder = element('div', {className: 'ardoisix-base-holder'})
    pre.classList.add('ardoisix-base-source')
    pre.after(holder)
    void mountBase(holder, pre.textContent)
  }
}

/**
 * In reading mode, show the view of each embedded base: in place of a paragraph holding
 * only the embed, otherwise after its paragraph. `read(file, from)` gives its YAML.
 */
export function renderBaseEmbeds(root, read) {
  const from = globalThis.ardoisixShell?.current?.() ?? ''
  for (const link of root.querySelectorAll('a[href^="wiki:!"]')) {
    const embed = embeddedBase(link.getAttribute('href'))
    if (!embed) continue
    const holder = element('div', {className: 'ardoisix-base-holder ardoisix-base-embed'})
    const block = link.closest('p, li, div')
    if (block && block !== root && block.textContent.trim() === link.textContent.trim()) block.replaceWith(holder)
    else if (block && block !== root) block.after(holder)
    else link.replaceWith(holder)
    holder.textContent = t('Chargement de la base…')
    void Promise.resolve(read(embed.file, from)).catch(() => null).then(source => {
      if (typeof source === 'string') return mountBase(holder, source, {view: embed.view, path: from})
      holder.replaceChildren(element('p', {className: 'ardoisix-base-problems', textContent: t('Base introuvable : {0}', [embed.file])}))
    })
  }
}

let library
export async function prosemirror() {
  if (library !== undefined) return library
  try {
    const {Decoration, DecorationSet} = await import(modules.prosemirror)
    library = Decoration && DecorationSet ? {Decoration, DecorationSet} : null
  } catch {
    library = null
  }
  return library
}

const isBase = node => node?.type.name === 'paragraph' && node.attrs.style === 'code' && node.attrs.codeInfo === LANGUAGE
const hash = text => { let h = 0; for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0; return h.toString(36) }

/**
 * In the visual editor, a `base` code block that does not hold the caret shows its
 * view instead of its YAML; ✎ (or a click on the YAML) puts the caret back in it. The
 * caret left at the start of a note just opened does not count: a note beginning with
 * a base shows its view until the caret is moved or the note is changed. With the
 * device setting `baseBlocks` at `source` (`data-base-blocks` of the body), blocks always
 * show their YAML.
 */
export async function enhanceBases(editor) {
  const view = editor?.view
  const Plugin = view?.state.plugins[0]?.constructor
  const lib = await prosemirror()
  if (!view || !Plugin || !lib || view.isDestroyed) return
  const {Decoration, DecorationSet} = lib
  const editAt = pos => () => {
    const {state} = view
    view.dispatch(state.tr.setSelection(state.selection.constructor.near(state.doc.resolve(pos + 1))))
    view.focus()
  }
  // Write `text` as the YAML of the nth base block, its lines split by line breaks.
  const saveAt = nth => text => {
    const {state} = view
    let at = null
    let index = 0
    state.doc.forEach((node, pos) => { if (isBase(node) && index++ === nth) at = {node, pos} })
    if (!at) return
    const {schema} = state
    const content = []
    String(text).replace(/\n$/, '').split('\n').forEach((line, row) => {
      if (row) content.push(schema.nodes.hard_break.create())
      if (line) content.push(schema.text(line))
    })
    view.dispatch(state.tr.replaceWith(at.pos + 1, at.pos + at.node.nodeSize - 1, content))
  }
  const decorations = state => {
    if (document.body.dataset.baseBlocks === 'source') return DecorationSet.empty
    const found = []
    const {from, to} = state.selection
    const placed = plugin.getState(state)?.placed
    let index = 0
    state.doc.forEach((node, pos) => {
      if (!isBase(node)) return
      const nth = index++
      const end = pos + node.nodeSize
      if (placed && from <= end && to >= pos) return
      const source = node.textBetween(0, node.content.size, '\n', '\n')
      found.push(Decoration.node(pos, end, {class: 'ardoisix-base-source'}))
      found.push(Decoration.widget(end, () => {
        const holder = element('div', {className: 'ardoisix-base-holder', contentEditable: 'false'})
        void mountBase(holder, source, {edit: editAt(pos), save: saveAt(nth)})
        return holder
      }, {key: `base-${nth}-${hash(source)}`, side: -1, ignoreSelection: true, stopEvent: () => true}))
    })
    return DecorationSet.create(state.doc, found)
  }
  const plugin = new Plugin({
    state: {
      init: (_, state) => ({placed: false, initial: state.selection}),
      apply: (tr, value, _, next) => value.placed || !(tr.docChanged || !next.selection.eq(value.initial)) ? value : {placed: true},
    },
    props: {decorations},
  })
  view.updateState(view.state.reconfigure({plugins: [...view.state.plugins, plugin]}))
  // Draw the blocks again when the setting changes.
  const redraw = () => {
    if (view.isDestroyed) document.removeEventListener('ardoisix:base-blocks', redraw)
    else view.dispatch(view.state.tr.setMeta('ardoisix-base-blocks', true))
  }
  document.addEventListener('ardoisix:base-blocks', redraw)
}
