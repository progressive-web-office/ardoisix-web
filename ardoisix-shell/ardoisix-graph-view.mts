// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later

// Graph views of the notes (WEB-023): the graph of the whole vault, in a large window or a
// panel, and the local graph of the open note, in a side panel. The host gives the notes
// and links; what is shown and where is computed by ardoisix-graph-model.mjs. The canvas is
// doubled by a list of the notes shown, for keyboards and screen readers. What the view
// needs of the page (frames, timers, sizes, colours) is injected, so that it runs in tests.
import {outlineIcon} from './ardoisix-outline-icons.mjs'
import {GRAPH_DEFAULTS, GROUP_COLOURS, buildGraph, createLayout, graphView, meaningPairs, namesFile, nodeRadius} from './ardoisix-graph-model.mjs'
import type {Graph, GraphLayout, GraphView, VaultNode} from './ardoisix-graph-model.mjs'

/** The graph of the vault a host gives: its nodes, its links as `[from, to]` indexes, the files left out. */
export interface LoadedGraph {nodes: readonly VaultNode[], edges: readonly (readonly [number, number])[], skipped?: number}

/** What a graph view needs of the page. */
export interface GraphEnvironment {
  document: Document
  /** Run `run` at the next frame; gives the function that cancels it. */
  frame(run: () => void): () => void
  /** Whether the system asks for reduced motion. */
  reducedMotion(): boolean
  /** Call `changed` when `node` changes size; gives the function that stops. */
  resized(node: Element, changed: () => void): () => void
  /** Run `run` every `ms` milliseconds; gives the function that stops. */
  every(run: () => void, ms: number): () => void
  /** Run `run` once after `ms` milliseconds; gives the function that cancels it. */
  after(run: () => void, ms: number): () => void
  /** Whether `node` is shown on the page. */
  shown(node: HTMLElement): boolean
  /** Device pixels per CSS pixel. */
  ratio(): number
  /** The colours of the text and of the accent of the theme, as `node` shows them. */
  colours(node: Element): {text: string, accent: string}
}

export interface GraphViewOptions {
  /** The graph of the vault, or null when it cannot be read. */
  load(): LoadedGraph | null | undefined | Promise<LoadedGraph | null | undefined>
  /** Open the note or file at `path`. */
  open(path: string): void
  /** The settings of this view, as saved. */
  settings?(): unknown
  /** Keep the settings of this view. */
  save?(view: GraphView): void
  /** A local view follows `current()`, the path of the open note. */
  local?: boolean
  current?(): string | null
  /** The notes nearest by meaning to each of `paths`, or null when no extension can. */
  meaning?: ((paths: string[], limit: number) => Promise<unknown>) | null
  /** Whether the graph of the host holds the files of the vault; otherwise **Pièces jointes** is not offered. */
  attachments?: boolean
  environment?: Partial<GraphEnvironment>
}

export interface GraphViewHandle {
  element: HTMLElement
  /** Start following the vault: read it now if shown, and check the open note regularly. */
  start(): void
  refresh(): Promise<void>
  focusCanvas(): void
  stop(): void
}

const LIST_LIMIT = 300
const OPENABLE = new Set(['note', 'file'])
const plural = (count: number, one: string, many: string): string => `${count.toLocaleString('fr-FR')} ${count === 1 ? one : many}`

/** The page itself, for the parts of the environment not given. */
export function pageEnvironment(given: Partial<GraphEnvironment> = {}): GraphEnvironment {
  return {
    document: globalThis.document,
    frame(run) { const id = requestAnimationFrame(run); return () => cancelAnimationFrame(id) },
    reducedMotion: () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true,
    resized(node, changed) { const observer = new ResizeObserver(changed); observer.observe(node); return () => observer.disconnect() },
    every(run, ms) { const id = setInterval(run, ms); return () => clearInterval(id) },
    after(run, ms) { const id = setTimeout(run, ms); return () => clearTimeout(id) },
    shown: node => node.isConnected && node.offsetParent !== null,
    ratio: () => globalThis.devicePixelRatio || 1,
    colours(node) {
      const style = getComputedStyle(node)
      return {text: style.color, accent: style.getPropertyValue('--accent').trim() || '#3a7bd5'}
    },
    ...given,
  }
}

type Props = Record<string, unknown>
type Child = Node | string | null | undefined | false

/** Mount a graph view; `start()` begins reading the vault. */
export function mountGraphView({load, open, settings = () => ({}), save = () => {}, local = false, current = () => null, meaning = null, attachments = true, environment = {}}: GraphViewOptions): GraphViewHandle {
  const env = pageEnvironment(environment)
  const doc = env.document
  function element<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
    const node = Object.assign(doc.createElement(tag), props)
    node.append(...children.filter((child): child is Node | string => child !== null && child !== undefined && child !== false))
    return node
  }
  let view = graphView(settings())
  let data: LoadedGraph | null = null
  let stale = true
  let graph: Graph = {nodes: [], links: [], total: 0}
  let layout: GraphLayout | null = null
  let focus: string | null = null
  let camera = {x: 0, y: 0, k: 1}
  let following = true
  let hovered = -1
  let selected = -1
  let frame: (() => void) | null = null
  let neighbours: number[][] = []
  let order: number[] = []
  let loading: Promise<void> | null = null
  // Notes nearest by meaning, asked once for each reading of the vault.
  let nearest: {data: LoadedGraph | null, answer: unknown, asking: boolean} = {data: null, answer: null, asking: false}

  const search = element('input', {type: 'search', className: 'ardoisix-graph-search', placeholder: 'Filtrer : mots, tag:, path:, -exclure', value: view.search})
  search.setAttribute('aria-label', 'Filtrer le graphe')
  const settingsButton = element('button', {type: 'button', className: 'ardoisix-graph-tool', title: 'Réglages du graphe'}, outlineIcon('settings', doc))
  settingsButton.setAttribute('aria-label', 'Réglages du graphe')
  settingsButton.setAttribute('aria-expanded', 'false')
  const fitButton = element('button', {type: 'button', className: 'ardoisix-graph-tool', title: 'Recentrer le graphe (0)'}, outlineIcon('fit', doc))
  fitButton.setAttribute('aria-label', 'Recentrer le graphe')
  const toolbar = element('div', {className: 'ardoisix-graph-bar'}, search, fitButton, settingsButton)
  const canvas = element('canvas', {className: 'ardoisix-graph-canvas', tabIndex: 0})
  canvas.setAttribute('role', 'application')
  canvas.setAttribute('aria-roledescription', 'graphe')
  const tip = element('div', {className: 'ardoisix-graph-tip', hidden: true})
  const stage = element('div', {className: 'ardoisix-graph-stage'}, canvas, tip)
  const status = element('p', {className: 'ardoisix-graph-status'})
  status.setAttribute('aria-live', 'polite')
  const list = element('ul', {className: 'ardoisix-graph-items'})
  const details = element('details', {className: 'ardoisix-graph-list'}, element('summary', {textContent: 'Liste des notes du graphe'}), list)
  let panel = settingsPanel()
  const root = element('section', {className: 'ardoisix-graph'}, toolbar, element('div', {className: 'ardoisix-graph-body'}, stage, panel.element), status, details)
  root.dataset['scope'] = local ? 'local' : 'global'
  root.setAttribute('aria-label', local ? 'Graphe local' : 'Graphe des notes')

  // --- Data and layout --------------------------------------------------------------
  function reload(): Promise<void> {
    if (loading) return loading
    loading = (async () => {
      status.textContent = 'Lecture des liens…'
      let next: LoadedGraph | null | undefined = null
      try { next = await load() } catch { next = null }
      loading = null
      if (!next) { status.textContent = 'Graphe indisponible.'; return }
      data = next
      stale = false
      rebuild()
    })()
    return loading
  }

  function rebuild({keep = true}: {keep?: boolean} = {}) {
    if (!data) return
    if (local && !focus) {
      graph = {nodes: [], links: [], total: data.nodes.length}
      layout = null
      describe()
      draw()
      return
    }
    if (view.meaning && meaning && nearest.data !== data && !nearest.asking) void askMeaning()
    const pairs = view.meaning && nearest.data === data ? meaningPairs(data, nearest.answer, view.meaningNeighbours) : []
    graph = buildGraph(data, view, {focus: local ? focus : null, meaning: pairs})
    layout = createLayout(graph, view, {previous: keep && layout ? layout.positions() : null})
    hovered = -1
    selected = Math.min(selected, graph.nodes.length - 1)
    following = true
    neighbours = adjacency()
    describe()
    start()
  }

  async function askMeaning() {
    const asked = data
    if (!asked || !meaning) return
    nearest = {data: null, answer: null, asking: true}
    const paths = asked.nodes.filter(node => node.kind === 'note').map(node => node.path)
    let answer: unknown = null
    try { answer = await meaning(paths, 10) } catch { answer = null }
    nearest = {data: asked, answer, asking: false}
    if (data === asked && view.meaning) rebuild()
  }

  function adjacency(): number[][] {
    const around = graph.nodes.map((): number[] => [])
    for (const {source, target} of graph.links) { around[source]!.push(target); around[target]!.push(source) }
    return around
  }

  function describe() {
    const notes = graph.nodes.length
    const shown = `${plural(notes, 'note', 'notes')} · ${plural(graph.links.length, 'lien', 'liens')}`
    if (local && !focus) status.textContent = 'Ouvrez une note pour voir son graphe local.'
    else if (!notes) status.textContent = 'Aucune note à afficher avec ces filtres.'
    else status.textContent = local ? `${shown} autour de la note` : `${shown} sur ${plural(graph.total, 'élément', 'éléments')}`
    if (data?.skipped) status.textContent += ` · ${plural(data.skipped, 'note ignorée', 'notes ignorées')} (coffre trop grand)`
    if (view.meaning && meaning) {
      const answer = nearest.answer
      if (nearest.asking || nearest.data !== data) status.textContent += ' · recherche des notes proches par le sens…'
      else if (answer === null) status.textContent += ' · liens par le sens indisponibles : aucune extension active ne donne le sens des notes (Semantic Atlas, par exemple)'
      else if (Array.isArray(answer) && !answer.length) status.textContent += ' · liens par le sens pas encore prêts : l’extension lit encore le coffre'
      else status.textContent += ` · ${plural(graph.links.filter(link => link.meaning).length, 'lien par le sens', 'liens par le sens')}`
    }
    canvas.setAttribute('aria-label', `${root.getAttribute('aria-label')} : ${shown}. Flèches pour se déplacer, + et − pour zoomer, 0 pour recentrer, N et P pour parcourir les notes, Entrée pour ouvrir.`)
    const ordered = graph.nodes.map((node, index) => ({node, index}))
      .sort((a, b) => (b.node.degree! - a.node.degree!) || a.node.label!.localeCompare(b.node.label!))
    list.replaceChildren(...ordered.slice(0, LIST_LIMIT).map(({node, index}) => {
      const button = element('button', {type: 'button', textContent: `${node.label} — ${plural(node.degree!, 'lien', 'liens')}`})
      button.dataset['path'] = node.path
      button.disabled = !OPENABLE.has(node.kind ?? '')
      button.addEventListener('click', () => activate(index))
      button.addEventListener('focus', () => { selected = index; draw() })
      return element('li', {}, button)
    }))
    if (ordered.length > LIST_LIMIT) list.append(element('li', {className: 'ardoisix-graph-more', textContent: `… et ${plural(ordered.length - LIST_LIMIT, 'autre', 'autres')}`}))
    order = ordered.map(item => item.index)
  }

  // --- Drawing ----------------------------------------------------------------------
  function start() {
    if (frame) return
    const step = () => {
      frame = null
      if (!layout || !root.isConnected) return
      if (!layout.settled()) {
        // One step per frame shows the forces at work; with reduced motion, the layout
        // comes to rest before it is drawn.
        if (env.reducedMotion()) layout.settle()
        else layout.tick()
        if (following) fit(false)
        draw()
        frame = env.frame(step)
      } else {
        if (following) fit(false)
        draw()
      }
    }
    frame = env.frame(step)
  }

  function size() {
    const ratio = env.ratio()
    const width = Math.max(1, stage.clientWidth)
    const height = Math.max(1, stage.clientHeight)
    if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
      canvas.width = Math.round(width * ratio)
      canvas.height = Math.round(height * ratio)
    }
    return {width, height, ratio}
  }

  function fit(animate = true) {
    if (!layout || !graph.nodes.length) return
    const {width, height} = size()
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
    for (let i = 0; i < graph.nodes.length; i++) {
      minX = Math.min(minX, layout.x[i]!); maxX = Math.max(maxX, layout.x[i]!)
      minY = Math.min(minY, layout.y[i]!); maxY = Math.max(maxY, layout.y[i]!)
    }
    // Room for the names written under the notes at the edges.
    const k = Math.min(4, Math.max(0.02, Math.min((width - 120) / Math.max(1, maxX - minX), (height - 70) / Math.max(1, maxY - minY))))
    camera = {k, x: width / 2 - (minX + maxX) / 2 * k, y: height / 2 - (minY + maxY) / 2 * k}
    if (animate) draw()
  }

  const toScreen = (i: number): [number, number] => [layout!.x[i]! * camera.k + camera.x, layout!.y[i]! * camera.k + camera.y]
  const toWorld = (sx: number, sy: number): [number, number] => [(sx - camera.x) / camera.k, (sy - camera.y) / camera.k]
  const zoomed = (i: number): number => nodeRadius(graph.nodes[i]!, view.nodeSize) * Math.min(2, Math.max(0.35, camera.k))

  function draw() {
    const {width, height, ratio} = size()
    const context = canvas.getContext('2d')
    if (!context) return
    context.setTransform(ratio, 0, 0, ratio, 0, 0)
    context.clearRect(0, 0, width, height)
    if (!layout || !graph.nodes.length) return
    const colours = env.colours(root)
    const lit = hovered >= 0 ? hovered : selected
    const near = lit >= 0 ? new Set([lit, ...neighbours[lit] ?? []]) : null
    const linkWidth = view.linkWidth / 100
    // Links: one path for the ordinary ones, then those of the highlighted note.
    context.lineWidth = Math.max(0.3, linkWidth * Math.min(1.5, camera.k))
    context.strokeStyle = colours.text
    context.globalAlpha = near ? 0.08 : 0.22
    context.beginPath()
    for (const {source, target, meaning: byMeaning} of graph.links) {
      if (byMeaning) continue
      const [x1, y1] = toScreen(source)
      const [x2, y2] = toScreen(target)
      context.moveTo(x1, y1)
      context.lineTo(x2, y2)
    }
    context.stroke()
    if (near) {
      context.globalAlpha = 0.9
      context.strokeStyle = colours.accent
      context.lineWidth = Math.max(1, linkWidth * 1.5)
      context.beginPath()
      for (const {source, target} of graph.links) {
        if (source !== lit && target !== lit) continue
        const [x1, y1] = toScreen(source)
        const [x2, y2] = toScreen(target)
        context.moveTo(x1, y1)
        context.lineTo(x2, y2)
      }
      context.stroke()
    }
    // Links by meaning, dashed in the accent colour.
    if (graph.links.some(link => link.meaning)) {
      context.save()
      context.setLineDash([4, 4])
      context.strokeStyle = colours.accent
      context.globalAlpha = near ? 0.15 : 0.45
      context.lineWidth = Math.max(0.3, linkWidth * Math.min(1.5, camera.k))
      context.beginPath()
      for (const {source, target, meaning: byMeaning} of graph.links) {
        if (!byMeaning) continue
        const [x1, y1] = toScreen(source)
        const [x2, y2] = toScreen(target)
        context.moveTo(x1, y1)
        context.lineTo(x2, y2)
      }
      context.stroke()
      context.restore()
    }
    if (view.arrows) {
      context.fillStyle = colours.text
      context.globalAlpha = near ? 0.25 : 0.5
      for (const {source, target, both, meaning: byMeaning} of graph.links) {
        if (byMeaning) continue
        arrow(context, source, target)
        if (both) arrow(context, target, source)
      }
    }
    // Notes.
    for (let i = 0; i < graph.nodes.length; i++) {
      const node = graph.nodes[i]!
      const [x, y] = toScreen(i)
      if (x < -50 || y < -50 || x > width + 50 || y > height + 50) continue
      const radius = Math.max(1.5, zoomed(i))
      context.globalAlpha = near && !near.has(i) ? 0.25 : 1
      context.beginPath()
      if (node.kind === 'attachment') context.rect(x - radius, y - radius, radius * 2, radius * 2)
      else context.arc(x, y, radius, 0, Math.PI * 2)
      const fill = node.focus || i === lit ? colours.accent : node.colour ?? (node.kind === 'tag' ? colours.accent : colours.text)
      if (node.kind === 'missing') {
        context.strokeStyle = fill
        context.lineWidth = 1.2
        context.stroke()
      } else {
        context.fillStyle = fill
        context.globalAlpha *= node.kind === 'tag' || (!node.colour && !node.focus && i !== lit) ? 0.7 : 1
        context.fill()
      }
      if (i === selected) {
        context.globalAlpha = 1
        context.strokeStyle = colours.accent
        context.lineWidth = 2
        context.beginPath()
        context.arc(x, y, radius + 4, 0, Math.PI * 2)
        context.stroke()
      }
    }
    // Names: every one from the zoom set, those near the highlighted note, and the open one.
    context.font = '12px system-ui, sans-serif'
    context.textAlign = 'center'
    context.textBaseline = 'top'
    context.fillStyle = colours.text
    const every = camera.k * 100 >= view.labels
    for (let i = 0; i < graph.nodes.length; i++) {
      const node = graph.nodes[i]!
      if (!(every || node.focus || near?.has(i))) continue
      const [x, y] = toScreen(i)
      if (x < -100 || y < -20 || x > width + 100 || y > height + 20) continue
      context.globalAlpha = near && !near.has(i) ? 0.3 : 0.9
      const name = node.label!
      context.fillText(name.length > 40 ? name.slice(0, 39) + '…' : name, x, y + zoomed(i) + 3)
    }
    context.globalAlpha = 1
  }

  function arrow(context: CanvasRenderingContext2D, from: number, to: number) {
    const [x1, y1] = toScreen(from)
    const [x2, y2] = toScreen(to)
    const length = Math.hypot(x2 - x1, y2 - y1)
    if (length < 12) return
    const radius = zoomed(to) + 2
    const ux = (x2 - x1) / length, uy = (y2 - y1) / length
    const tipX = x2 - ux * radius, tipY = y2 - uy * radius
    const head = 6
    context.beginPath()
    context.moveTo(tipX, tipY)
    context.lineTo(tipX - ux * head - uy * head / 2, tipY - uy * head + ux * head / 2)
    context.lineTo(tipX - ux * head + uy * head / 2, tipY - uy * head - ux * head / 2)
    context.closePath()
    context.fill()
  }

  // --- Interaction ------------------------------------------------------------------
  function nodeAt(sx: number, sy: number): number {
    if (!layout) return -1
    let best = -1
    let bestDistance = Infinity
    for (let i = 0; i < graph.nodes.length; i++) {
      const [x, y] = toScreen(i)
      const reach = Math.max(6, zoomed(i) + 3)
      const distance = Math.hypot(x - sx, y - sy)
      if (distance <= reach && distance < bestDistance) { best = i; bestDistance = distance }
    }
    return best
  }

  function activate(index: number) {
    const node = graph.nodes[index]
    if (!node) return
    if (node.kind === 'tag') {
      search.value = `tag:${node.path.slice(1)}`
      changed({search: search.value})
      return
    }
    if (OPENABLE.has(node.kind ?? '')) open(node.path)
  }

  function showTip(index: number, sx: number, sy: number) {
    const node = graph.nodes[index]
    if (index < 0 || !node) { tip.hidden = true; return }
    const kind = node.kind === 'missing' ? (namesFile(node.path) ? ' (fichier absent du coffre)' : ' (note absente)') : node.kind === 'attachment' ? ' (fichier)' : ''
    tip.textContent = `${node.label}${kind} · ${plural(node.degree!, 'lien', 'liens')}`
    tip.style.left = `${sx + 12}px`
    tip.style.top = `${sy + 12}px`
    tip.hidden = false
  }

  let pointer: {id: number, index: number, sx: number, sy: number, x: number, y: number, moved: boolean} | null = null
  const at = (event: MouseEvent): [number, number] => {
    const rect = canvas.getBoundingClientRect()
    return [event.clientX - rect.left, event.clientY - rect.top]
  }
  canvas.addEventListener('pointerdown', event => {
    if (!layout) return
    canvas.focus({preventScroll: true})
    const [sx, sy] = at(event)
    const index = nodeAt(sx, sy)
    pointer = {id: event.pointerId, index, sx, sy, x: camera.x, y: camera.y, moved: false}
    canvas.setPointerCapture?.(event.pointerId)
    if (index >= 0) layout.pin(index, layout.x[index]!, layout.y[index]!)
  })
  canvas.addEventListener('pointermove', event => {
    const [sx, sy] = at(event)
    if (!pointer || pointer.id !== event.pointerId) {
      const index = nodeAt(sx, sy)
      if (index !== hovered) { hovered = index; canvas.style.cursor = index >= 0 ? 'pointer' : 'grab'; draw() }
      showTip(index, sx, sy)
      return
    }
    if (Math.hypot(sx - pointer.sx, sy - pointer.sy) > 4) pointer.moved = true
    if (!pointer.moved) return
    following = false
    if (pointer.index >= 0 && layout) {
      const [wx, wy] = toWorld(sx, sy)
      layout.pin(pointer.index, wx, wy)
      layout.reheat(0.3)
      start()
    } else {
      camera = {...camera, x: pointer.x + sx - pointer.sx, y: pointer.y + sy - pointer.sy}
      draw()
    }
    showTip(pointer.index, sx, sy)
  })
  const release = (event: PointerEvent) => {
    if (!pointer || pointer.id !== event.pointerId) return
    const {index, moved} = pointer
    pointer = null
    if (index >= 0) layout?.unpin(index)
    if (!moved && index >= 0 && event.type === 'pointerup') activate(index)
  }
  canvas.addEventListener('pointerup', release)
  canvas.addEventListener('pointercancel', release)
  canvas.addEventListener('pointerleave', () => { if (!pointer) { hovered = -1; tip.hidden = true; draw() } })
  canvas.addEventListener('wheel', event => {
    if (!layout) return
    event.preventDefault()
    const [sx, sy] = at(event)
    zoom(Math.exp(-event.deltaY * 0.0015), sx, sy)
  }, {passive: false})

  function zoom(factor: number, sx = size().width / 2, sy = size().height / 2) {
    following = false
    const k = Math.min(8, Math.max(0.02, camera.k * factor))
    camera = {k, x: sx - (sx - camera.x) * k / camera.k, y: sy - (sy - camera.y) * k / camera.k}
    draw()
  }

  function select(index: number) {
    selected = index
    const node = graph.nodes[index]
    if (index < 0 || !node) { draw(); return }
    status.textContent = `${node.label} : ${plural(node.degree!, 'lien', 'liens')}${OPENABLE.has(node.kind ?? '') ? ' — Entrée pour ouvrir' : ''}`
    // Bring the note into view.
    const {width, height} = size()
    const [x, y] = toScreen(index)
    if (x < 20 || y < 20 || x > width - 20 || y > height - 20) {
      following = false
      camera = {...camera, x: camera.x + width / 2 - x, y: camera.y + height / 2 - y}
    }
    draw()
  }

  const PAN: Readonly<Record<string, readonly [number, number]>> = {ArrowLeft: [40, 0], ArrowRight: [-40, 0], ArrowUp: [0, 40], ArrowDown: [0, -40]}
  canvas.addEventListener('keydown', event => {
    if (!layout || event.metaKey || event.ctrlKey || event.altKey) return
    const pan = PAN[event.key]
    if (pan) {
      following = false
      camera = {...camera, x: camera.x + pan[0], y: camera.y + pan[1]}
      draw()
    } else if (event.key === '+' || event.key === '=') zoom(1.25)
    else if (event.key === '-' || event.key === '_') zoom(0.8)
    else if (event.key === '0') { following = true; fit() }
    else if (event.key === 'n' || event.key === 'p' || event.key === 'N' || event.key === 'P') {
      if (!order.length) return
      const position = order.indexOf(selected)
      const step = event.key.toLowerCase() === 'n' ? 1 : -1
      select(order[(position + step + order.length) % order.length] ?? order[0]!)
    } else if (event.key === 'Enter' && selected >= 0) activate(selected)
    else if (event.key === 'Escape' && selected >= 0) { selected = -1; describe(); draw() }
    else return
    event.preventDefault()
    event.stopPropagation()
  })
  fitButton.addEventListener('click', () => { following = true; fit() })
  let searchTimer: (() => void) | null = null
  search.addEventListener('input', () => {
    searchTimer?.()
    searchTimer = env.after(() => { searchTimer = null; changed({search: search.value}) }, 250)
  })
  settingsButton.addEventListener('click', () => {
    const shown = panel.element.hidden
    panel.element.hidden = !shown
    settingsButton.setAttribute('aria-expanded', String(shown))
    env.frame(() => draw())
  })

  // --- Settings ---------------------------------------------------------------------
  const FILTERS: readonly (keyof GraphView)[] = ['search', 'tags', 'attachments', 'missing', 'orphans', 'depth', 'direction', 'groups', 'meaning', 'meaningNeighbours']
  const FORCES: readonly (keyof GraphView)[] = ['centre', 'repel', 'attract', 'distance']
  function changed(patch: Partial<GraphView>) {
    const before = view
    view = graphView({...view, ...patch})
    save(view)
    if (FILTERS.some(key => JSON.stringify(before[key]) !== JSON.stringify(view[key]))) rebuild()
    else if (before.layout !== view.layout) {
      // Forces start from the fixed places, which then come to life.
      layout = createLayout(graph, view, {previous: layout?.positions()})
      layout.reheat(1)
      following = true
      panel.forces(view.layout === 'force')
      start()
    } else if (FORCES.some(key => before[key] !== view[key])) {
      layout = createLayout(graph, view, {previous: layout?.positions()})
      layout.reheat(0.5)
      start()
    } else draw()
  }

  function settingsPanel(): {element: HTMLFormElement, forces(on: boolean): void} {
    const form = element('form', {className: 'ardoisix-graph-settings', hidden: true})
    form.setAttribute('aria-label', 'Réglages du graphe')
    form.addEventListener('submit', event => event.preventDefault())
    type Flag = 'tags' | 'attachments' | 'missing' | 'orphans' | 'arrows' | 'meaning'
    type Level = 'depth' | 'meaningNeighbours' | 'nodeSize' | 'linkWidth' | 'labels' | 'centre' | 'repel' | 'attract' | 'distance'
    const check = (key: Flag, label: string) => {
      const input = element('input', {type: 'checkbox', checked: view[key]})
      input.dataset['setting'] = key
      input.addEventListener('change', () => changed({[key]: input.checked}))
      return element('label', {className: 'ardoisix-graph-check'}, input, ` ${label}`)
    }
    // The inputs and buttons of the forces, which only the force layout uses.
    const moving: (HTMLInputElement | HTMLButtonElement)[] = []
    const range = (key: Level, label: string, min: number, max: number, step = 1, forces = false) => {
      const input = element('input', {type: 'range', min: String(min), max: String(max), step: String(step), value: String(view[key])})
      input.dataset['setting'] = key
      input.setAttribute('aria-label', label)
      input.addEventListener('input', () => changed({[key]: Number(input.value)}))
      if (forces) moving.push(input)
      return element('label', {className: 'ardoisix-graph-range'}, element('span', {textContent: label}), input)
    }
    const groups = element('div', {className: 'ardoisix-graph-groups'})
    let lastQuery: HTMLInputElement | null = null
    const drawGroups = () => {
      lastQuery = null
      groups.replaceChildren(...view.groups.map((group, index) => {
        const query = element('input', {type: 'text', value: group.query, placeholder: 'path:Dossier ou tag:étiquette'})
        query.setAttribute('aria-label', `Recherche du groupe ${index + 1}`)
        query.addEventListener('change', () => {
          const next = view.groups.map((item, i) => i === index ? {...item, query: query.value} : item)
          changed({groups: next})
          drawGroups()
        })
        lastQuery = query
        const colour = element('input', {type: 'color', value: group.colour})
        colour.setAttribute('aria-label', `Couleur du groupe ${index + 1}`)
        colour.addEventListener('input', () => changed({groups: view.groups.map((item, i) => i === index ? {...item, colour: colour.value} : item)}))
        const remove = element('button', {type: 'button', className: 'ardoisix-graph-remove', textContent: '✕'})
        remove.setAttribute('aria-label', `Retirer le groupe ${index + 1}`)
        remove.addEventListener('click', () => { changed({groups: view.groups.filter((_, i) => i !== index)}); drawGroups() })
        return element('div', {className: 'ardoisix-graph-group'}, colour, query, remove)
      }))
    }
    drawGroups()
    const addGroup = element('button', {type: 'button', textContent: 'Nouveau groupe'})
    addGroup.addEventListener('click', () => {
      if (view.groups.length >= 16) return
      const colour = GROUP_COLOURS[view.groups.length % GROUP_COLOURS.length]!
      changed({groups: [...view.groups, {query: search.value.trim() || commonFolder(), colour}]})
      drawGroups()
      lastQuery?.select()
    })
    const choice = (options: readonly (readonly [string, string])[], value: string) =>
      element('select', {}, ...options.map(([option, text]) => element('option', {value: option, textContent: text, selected: value === option})))
    const direction = choice([['both', 'Liens dans les deux sens'], ['out', 'Liens sortants'], ['in', 'Liens entrants']], view.direction)
    direction.setAttribute('aria-label', 'Sens des liens suivis')
    direction.addEventListener('change', () => changed({direction: direction.value as GraphView['direction']}))
    const arrangement = choice([['force', 'Forces (animée)'], ['radial', 'Radiale (fixe)']], view.layout)
    arrangement.setAttribute('aria-label', 'Disposition')
    arrangement.addEventListener('change', () => changed({layout: arrangement.value as GraphView['layout']}))
    const again = element('button', {type: 'button', textContent: 'Relancer', title: 'Relancer la simulation des forces'})
    again.addEventListener('click', () => { if (!layout) return; layout.reheat(1); following = true; start() })
    const freeze = element('button', {type: 'button', textContent: 'Figer', title: 'Arrêter les notes où elles sont'})
    freeze.addEventListener('click', () => { layout?.freeze(); draw() })
    moving.push(again, freeze)
    const forces = element('fieldset', {}, element('legend', {textContent: 'Forces'}),
      range('centre', 'Attraction du centre', 0, 100, 1, true), range('repel', 'Répulsion', 0, 100, 1, true), range('attract', 'Force des liens', 0, 100, 1, true),
      // The radial layout only uses the length of links, to space its rings.
      range('distance', 'Longueur des liens', 10, 500, 5), element('div', {className: 'ardoisix-graph-actions'}, again, freeze))
    const showForces = (on: boolean) => { for (const input of moving) input.disabled = !on }
    showForces(view.layout === 'force')
    const reset = element('button', {type: 'button', textContent: 'Rétablir les réglages'})
    reset.addEventListener('click', () => {
      const keep = local ? {depth: GRAPH_DEFAULTS.depth} : {}
      view = graphView({...GRAPH_DEFAULTS, ...keep})
      search.value = ''
      save(view)
      const fresh = settingsPanel()
      fresh.element.hidden = false
      form.replaceWith(fresh.element)
      panel = fresh
      rebuild({keep: false})
    })
    form.append(
      element('fieldset', {}, element('legend', {textContent: 'Filtres'}),
        check('tags', 'Étiquettes'), attachments && check('attachments', 'Pièces jointes'), check('missing', 'Notes absentes'), check('orphans', 'Notes sans lien'),
        local && range('depth', 'Profondeur', 1, 5), local && direction,
        meaning && check('meaning', 'Liens par le sens'), meaning && range('meaningNeighbours', 'Notes proches par note', 1, 10)),
      element('fieldset', {}, element('legend', {textContent: 'Groupes'}), groups, addGroup),
      element('fieldset', {}, element('legend', {textContent: 'Affichage'}),
        element('label', {className: 'ardoisix-graph-range'}, element('span', {textContent: 'Disposition'}), arrangement),
        check('arrows', 'Flèches'), range('nodeSize', 'Taille des notes', 20, 500, 10), range('linkWidth', 'Épaisseur des liens', 20, 500, 10),
        range('labels', 'Noms à partir du zoom', 0, 400, 10)),
      forces,
      reset)
    return {element: form, forces: showForces}
  }

  /** A search for the top folder holding the most notes shown, to start a new group. */
  function commonFolder(): string {
    const counts = new Map<string, number>()
    for (const node of graph.nodes) {
      const top = node.path.includes('/') ? node.path.split('/')[0]! : null
      if (top && node.kind === 'note') counts.set(top, (counts.get(top) ?? 0) + 1)
    }
    const [top] = [...counts].sort((a, b) => b[1] - a[1])[0] ?? ['']
    return top ? `path:"${top}/"` : 'tag:'
  }

  // --- Following the vault and the open note ------------------------------------------
  let watching: (() => void) | null = null
  let unobserve: (() => void) | null = null
  let staleTimer: (() => void) | null = null
  function poll() {
    if (!env.shown(root)) return
    if (stale) { void reload(); return }
    if (local) {
      const path = current()
      if (path !== focus) { focus = path; selected = -1; rebuild({keep: false}) }
    }
  }
  const markStale = () => { stale = true; staleTimer?.(); staleTimer = env.after(() => { staleTimer = null; poll() }, 1200) }

  return {
    element: root,
    start() {
      if (local) focus = current()
      if (!watching) {
        watching = env.every(poll, 700)
        doc.addEventListener('ardoisix:notes-changed', markStale)
        unobserve = env.resized(stage, () => { if (following) fit(false); draw() })
      }
      poll()
    },
    refresh: () => reload(),
    focusCanvas: () => canvas.focus({preventScroll: true}),
    stop() {
      watching?.()
      watching = null
      unobserve?.()
      unobserve = null
      frame?.()
      frame = null
      staleTimer?.()
      searchTimer?.()
      staleTimer = searchTimer = null
      doc.removeEventListener('ardoisix:notes-changed', markStale)
    },
  }
}

export type GlobalGraphOptions = Omit<GraphViewOptions, 'local' | 'current'>

/** Open the graph of the whole vault in a large window, or show the one already open. */
export function openGlobalGraph(options: GlobalGraphOptions): HTMLDialogElement {
  const doc = options.environment?.document ?? globalThis.document
  const existing = doc.querySelector<HTMLDialogElement>('dialog.ardoisix-graph-dialog')
  if (existing) { existing.showModal?.(); return existing }
  const close = Object.assign(doc.createElement('button'), {type: 'button', className: 'ardoisix-graph-close', textContent: '✕'})
  close.setAttribute('aria-label', 'Fermer le graphe')
  const title = Object.assign(doc.createElement('h2'), {textContent: 'Graphe des notes'})
  const dialog = Object.assign(doc.createElement('dialog'), {className: 'ardoisix-graph-dialog'})
  const view = mountGraphView({...options, open: path => { dialog.close(); options.open(path) }})
  const header = doc.createElement('header')
  header.append(title, close)
  dialog.append(header, view.element)
  dialog.setAttribute('aria-label', 'Graphe des notes')
  close.addEventListener('click', () => dialog.close())
  dialog.addEventListener('close', () => { view.stop(); dialog.remove() })
  doc.body.append(dialog)
  dialog.showModal()
  view.start()
  view.focusCanvas()
  return dialog
}
