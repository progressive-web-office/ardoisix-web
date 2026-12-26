// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later

// The graph of the notes: which notes and links a graph view shows (filters, search,
// local neighbourhood, tags, colour groups) and where it draws them (a force layout).
// Pure functions without the DOM, so that the rules can be tested in Node.

/** A node of the graph of the vault: a note, an attachment or a missing target. */
export interface VaultNode {path: string, kind?: string, tags?: unknown}
/** The graph of the vault: its nodes, and its links as `[from, to]` node indexes. */
export interface VaultGraph {nodes?: unknown, edges?: unknown}
export type Direction = 'both' | 'out' | 'in'
export type LayoutKind = 'force' | 'radial'
/** A colour group: the notes matching its search get its colour. */
export interface ColourGroup {query: string, colour: string}
/** Settings of a graph view. */
export interface GraphView {
  search: string, tags: boolean, attachments: boolean, missing: boolean, orphans: boolean, groups: readonly ColourGroup[],
  arrows: boolean, labels: number, nodeSize: number, linkWidth: number, centre: number, repel: number, attract: number,
  distance: number, depth: number, direction: Direction, layout: LayoutKind, meaning: boolean, meaningNeighbours: number,
}
/** A term of a search. */
export interface Term {field: string, value: string, negate: boolean}
/** A node a view shows. */
export interface ShownNode {path: string, kind: string | undefined, tags: string[], source: number, focus: boolean, degree?: number, label?: string, colour?: string | null}
/** A link a view shows, between indexes of its nodes. */
export interface ShownLink {source: number, target: number, both: boolean, meaning?: true}
export interface Graph {nodes: ShownNode[], links: ShownLink[], total: number}
type Pair = [number, number]

/**
 * Whether a link target names a file other than a note, such as `schema.png`: its name
 * ends with an extension of at most five letters or digits that a note, base or canvas
 * does not use (`Note 1.2` names a note).
 */
export function namesFile(path: unknown): boolean {
  const name = String(path).split('/').pop() ?? ''
  const dot = name.lastIndexOf('.')
  if (dot < 0) return false
  const extension = name.slice(dot + 1).toLowerCase()
  return /^[a-z0-9]{1,5}$/.test(extension) && !/^\d+$/.test(extension) && !['md', 'base', 'canvas'].includes(extension)
}

/** Settings of a graph view, as the Rust side validates them (sizes and forces in percent). */
export const GRAPH_DEFAULTS: Readonly<GraphView> = Object.freeze({
  search: '',
  tags: false,
  attachments: false,
  missing: true,
  orphans: true,
  groups: Object.freeze([]),
  arrows: false,
  labels: 120,
  nodeSize: 100,
  linkWidth: 100,
  centre: 10,
  repel: 50,
  attract: 50,
  distance: 60,
  depth: 1,
  direction: 'both',
  layout: 'force',
  meaning: false,
  meaningNeighbours: 3,
})

const BOUNDS: Readonly<Record<string, readonly [number, number]>> = {
  labels: [0, 400], nodeSize: [20, 500], linkWidth: [20, 500], centre: [0, 100], repel: [0, 100],
  attract: [0, 100], distance: [10, 500], depth: [1, 5], meaningNeighbours: [1, 10],
}
const MAX_GROUPS = 16
const MAX_SEARCH = 500
const MAX_QUERY = 200
const DIRECTIONS: readonly Direction[] = ['both', 'out', 'in']
const LAYOUTS: readonly LayoutKind[] = ['force', 'radial']

/** Colours offered for new groups, readable on light and dark pages. */
export const GROUP_COLOURS: readonly string[] = ['#d1495b', '#2e86ab', '#3d9a50', '#e08e0b', '#8e5ec9', '#00a6a6', '#c2577a', '#7a8b2e']

const text = (value: unknown, max: number): string => String(value ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').slice(0, max)

/** Settings of a graph view completed with defaults and kept within their bounds. */
export function graphView(raw: unknown): GraphView {
  const source = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const view: GraphView = {...GRAPH_DEFAULTS, groups: []}
  const flags = view as unknown as Record<string, unknown>
  for (const key of ['tags', 'attachments', 'missing', 'orphans', 'arrows', 'meaning']) {
    if (typeof source[key] === 'boolean') flags[key] = source[key]
  }
  for (const [key, [min, max]] of Object.entries(BOUNDS)) {
    const number = Number(source[key])
    if (source[key] !== undefined && source[key] !== null && Number.isFinite(number)) flags[key] = Math.min(max, Math.max(min, Math.round(number)))
  }
  const direction = DIRECTIONS.find(item => item === source['direction'])
  if (direction) view.direction = direction
  const layout = LAYOUTS.find(item => item === source['layout'])
  if (layout) view.layout = layout
  if (typeof source['search'] === 'string') view.search = text(source['search'], MAX_SEARCH)
  const groups = source['groups']
  if (Array.isArray(groups)) {
    view.groups = (groups as ({query?: unknown, colour?: unknown} | null)[])
      .map(group => ({query: text(group?.query, MAX_QUERY), colour: String(group?.colour ?? '').toLowerCase()}))
      .filter(group => group.query.trim() && /^#[0-9a-f]{6}$/.test(group.colour))
      .slice(0, MAX_GROUPS)
  }
  return view
}

/** Lower case without accents, for searches. */
export const normalize = (value: unknown): string => String(value ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/**
 * Terms of a search: words and "quoted phrases" anywhere in the path or tags, or
 * restricted with `tag:`, `path:` or `file:`; a leading `-` excludes.
 */
export function parseSearch(search: unknown): Term[] {
  const terms: Term[] = []
  for (const match of String(search ?? '').matchAll(/(-?)(?:(tag|path|file):)?(?:"([^"]*)"|(\S+))/gi)) {
    const field = match[2] ? match[2].toLowerCase() : 'any'
    let value = normalize(match[3] ?? match[4] ?? '').trim()
    if (field === 'tag') value = value.replace(/^#/, '')
    if (value) terms.push({field, value, negate: match[1] === '-'})
  }
  return terms
}

const basename = (path: string): string => path.split('/').pop() ?? ''

/** Whether a node of the graph matches every term of a search. */
export function matches(node: {path: string, tags?: unknown}, terms: readonly Term[]): boolean {
  if (!terms.length) return true
  const path = normalize(node.path)
  const tags = (Array.isArray(node.tags) ? node.tags : []).map(normalize)
  return terms.every(({field, value, negate}) => {
    let found: boolean
    if (field === 'tag') found = tags.some(tag => tag === value || tag.startsWith(value + '/'))
    else if (field === 'path') found = path.includes(value)
    else if (field === 'file') found = normalize(basename(node.path)).includes(value)
    else found = path.includes(value) || tags.some(tag => tag.includes(value))
    return found !== negate
  })
}

function label(node: ShownNode): string {
  if (node.kind === 'tag') return node.path
  if (node.kind === 'missing') return node.path
  const name = basename(node.path)
  return node.kind === 'note' ? name.replace(/\.md$/i, '') : name
}

/**
 * Pairs of notes of `data` nearest by meaning, as `[a, b]` node indexes once per pair,
 * from the answer of an extension: `[path, [{path, score}…]]` for each note, nearest
 * first. At most `limit` neighbours of each note are kept; whatever does not name two
 * different notes of the graph is left out, the answer coming from an extension.
 */
export function meaningPairs(data: VaultGraph | null | undefined, answer: unknown, limit: number): Pair[] {
  if (!Array.isArray(answer) || !Array.isArray(data?.nodes)) return []
  const notes = new Map<unknown, number>()
  ;(data.nodes as (VaultNode | null)[]).forEach((node, i) => { if (node?.kind === 'note') notes.set(node.path, i) })
  const seen = new Set<string>()
  const pairs: Pair[] = []
  for (const entry of answer) {
    if (!Array.isArray(entry) || !Array.isArray(entry[1])) continue
    const from = notes.get(entry[0])
    if (from === undefined) continue
    let taken = 0
    for (const near of entry[1] as ({path?: unknown} | null)[]) {
      if (taken >= limit) break
      const to = notes.get(near?.path)
      if (to === undefined || to === from) continue
      taken++
      const pair: Pair = from < to ? [from, to] : [to, from]
      const key = pair.join()
      if (!seen.has(key)) { seen.add(key); pairs.push(pair) }
    }
  }
  return pairs
}

/**
 * The nodes and links a view shows. `data` is the graph of the vault (`nodes` with
 * `path`, `kind` and `tags`; `edges` as `[from, to]` indexes). With `focus`, the path of
 * the open note, only the notes reached from it within `depth` links in `direction` are
 * kept, and the open note always is. With `view.meaning`, the pairs of `meaning` (from
 * `meaningPairs`) link notes too, in both directions, unless a written link does.
 */
export function buildGraph(data: VaultGraph | null | undefined, view: GraphView, {focus = null, meaning = []}: {focus?: string | null, meaning?: unknown} = {}): Graph {
  const source = (Array.isArray(data?.nodes) ? data.nodes : []) as VaultNode[]
  const count = source.length
  const empty: Graph = {nodes: [], links: [], total: count}
  const terms = parseSearch(view.search)
  // A missing file is shown with the attachments and the missing targets.
  const shownKind = (node: VaultNode): boolean => node.kind === 'attachment' ? view.attachments
    : node.kind === 'missing' ? view.missing && (view.attachments || !namesFile(node.path)) : true
  const focusIndex = focus === null ? -1 : source.findIndex(node => node.path === focus)
  if (focus !== null && focusIndex < 0) return empty

  let kept = new Uint8Array(count)
  for (let i = 0; i < count; i++) kept[i] = shownKind(source[i]!) && matches(source[i]!, terms) ? 1 : 0
  if (focusIndex >= 0) kept[focusIndex] = 1
  const edges = ((Array.isArray(data?.edges) ? data.edges : []) as Pair[])
    .filter(([a, b]) => Number.isInteger(a) && Number.isInteger(b) && a !== b && a >= 0 && b >= 0 && a < count && b < count)
  const near = view.meaning && Array.isArray(meaning)
    ? (meaning as Pair[]).filter(([a, b]) => Number.isInteger(a) && Number.isInteger(b) && a !== b && a >= 0 && b >= 0 && a < count && b < count)
    : []

  if (focusIndex >= 0) {
    const out = Array.from({length: count}, (): number[] => [])
    const into = Array.from({length: count}, (): number[] => [])
    for (const [a, b] of edges) {
      if (!kept[a] || !kept[b]) continue
      out[a]!.push(b)
      into[b]!.push(a)
    }
    for (const [a, b] of near) {
      if (!kept[a] || !kept[b]) continue
      out[a]!.push(b); into[a]!.push(b)
      out[b]!.push(a); into[b]!.push(a)
    }
    const reached = new Uint8Array(count)
    reached[focusIndex] = 1
    let frontier = [focusIndex]
    for (let level = 0; level < view.depth && frontier.length; level++) {
      const next: number[] = []
      for (const at of frontier) {
        const around = [...(view.direction !== 'in' ? out[at]! : []), ...(view.direction !== 'out' ? into[at]! : [])]
        for (const other of around) if (!reached[other]) { reached[other] = 1; next.push(other) }
      }
      frontier = next
    }
    kept = reached
  }

  // Nodes kept, then tags of the notes kept as nodes of their own.
  const nodes: ShownNode[] = []
  const position = new Int32Array(count).fill(-1)
  for (let i = 0; i < count; i++) {
    if (!kept[i]) continue
    position[i] = nodes.length
    const node = source[i]!
    nodes.push({path: String(node.path), kind: node.kind, tags: Array.isArray(node.tags) ? node.tags : [], source: i, focus: i === focusIndex})
  }
  const pairs = new Map<number, ShownLink>()
  const link = (a: number, b: number): void => {
    const key = a < b ? a * 0x200000 + b : b * 0x200000 + a
    const known = pairs.get(key)
    if (known) { if (known.source !== a) known.both = true; return }
    pairs.set(key, {source: a, target: b, both: false})
  }
  for (const [a, b] of edges) if (position[a]! >= 0 && position[b]! >= 0) link(position[a]!, position[b]!)
  for (const [a, b] of near) {
    if (position[a]! < 0 || position[b]! < 0) continue
    const [x, y] = [position[a]!, position[b]!]
    const key = x < y ? x * 0x200000 + y : y * 0x200000 + x
    if (!pairs.has(key)) pairs.set(key, {source: x, target: y, both: true, meaning: true})
  }
  if (view.tags) {
    const tagNodes = new Map<string, number>()
    for (let i = 0, notes = nodes.length; i < notes; i++) {
      for (const tag of nodes[i]!.tags) {
        const key = normalize(tag)
        if (!tagNodes.has(key)) {
          tagNodes.set(key, nodes.length)
          nodes.push({path: '#' + tag, kind: 'tag', tags: [], source: -1, focus: false})
        }
        link(i, tagNodes.get(key)!)
      }
    }
  }
  let links = [...pairs.values()]
  const degrees = new Uint32Array(nodes.length)
  for (const {source, target} of links) { degrees[source]!++; degrees[target]!++ }

  // Notes without links are left out on request, except the open note.
  nodes.forEach((node, i) => { node.degree = degrees[i] })
  let finalNodes = nodes
  if (!view.orphans) {
    const renumber = new Int32Array(nodes.length).fill(-1)
    finalNodes = []
    nodes.forEach((node, i) => {
      if (node.degree! > 0 || node.focus) { renumber[i] = finalNodes.length; finalNodes.push(node) }
    })
    links = links.map(item => ({...item, source: renumber[item.source]!, target: renumber[item.target]!}))
  }
  const groups = view.groups.map(group => ({terms: parseSearch(group.query), colour: group.colour}))
  for (const node of finalNodes) {
    node.label = label(node)
    node.colour = node.kind === 'tag' ? null : groups.find(group => matches(node, group.terms))?.colour ?? null
  }
  return {nodes: finalNodes, links, total: count}
}

/** Radius of a node, growing with its links. */
export const nodeRadius = (node: {degree?: number}, size: number): number => (3 + Math.sqrt(node.degree ?? 0) * 1.5) * size / 100

const ALPHA_MIN = 0.001
const ALPHA_DECAY = 1 - Math.pow(ALPHA_MIN, 1 / 300)
const VELOCITY_DECAY = 0.4

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5))
/** Order of the nodes by path, independent of the order the vault listed them in. */
const byPath = (nodes: readonly {path: string}[]): number[] => nodes.map((_, i) => i).sort((a, b) => nodes[a]!.path < nodes[b]!.path ? -1 : nodes[a]!.path > nodes[b]!.path ? 1 : a - b)
const folderOf = (node: ShownNode): string => node.kind === 'tag' ? '\u0001tags' : node.path.includes('/') ? node.path.slice(0, node.path.indexOf('/')) : ''

/**
 * Fixed places of a radial layout. Around an open note, each ring holds the notes at one
 * more link from it; otherwise the points of a sunflower are shared out by angle, each
 * top folder taking one side by side, so that notes never overlap.
 */
function radialPlaces(graph: Graph, view: GraphView, x: Float64Array, y: Float64Array): void {
  const nodes = graph.nodes
  const count = nodes.length
  const sorted = byPath(nodes).sort((a, b) => {
    const fa = folderOf(nodes[a]!), fb = folderOf(nodes[b]!)
    return fa < fb ? -1 : fa > fb ? 1 : 0
  })
  const focus = nodes.findIndex(node => node.focus)
  const gap = Math.max(20, view.distance * 0.6)
  if (focus < 0) {
    const points = Array.from({length: count}, (_, k): [number, number, number] => {
      const radius = gap * Math.sqrt(k + 0.5)
      const angle = k * GOLDEN_ANGLE
      return [radius * Math.cos(angle), radius * Math.sin(angle), ((angle % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)]
    }).sort((a, b) => a[2] - b[2])
    sorted.forEach((node, k) => { x[node] = points[k]![0]; y[node] = points[k]![1] })
    return
  }
  const around = nodes.map((): number[] => [])
  for (const {source, target} of graph.links) { around[source]!.push(target); around[target]!.push(source) }
  const level = new Int32Array(count).fill(-1)
  level[focus] = 0
  let frontier = [focus]
  for (let depth = 1; frontier.length; depth++) {
    const next: number[] = []
    for (const at of frontier) for (const other of around[at]!) if (level[other]! < 0) { level[other] = depth; next.push(other) }
    frontier = next
  }
  const deepest = Math.max(0, ...level)
  for (let i = 0; i < count; i++) if (level[i]! < 0) level[i] = deepest + 1
  const rings = new Map<number, number[]>()
  for (const node of sorted) {
    const at = level[node]!
    if (!rings.has(at)) rings.set(at, [])
    rings.get(at)!.push(node)
  }
  let radius = 0
  for (const depth of [...rings.keys()].sort((a, b) => a - b)) {
    const ring = rings.get(depth)!
    if (depth === 0) { for (const node of ring) { x[node] = 0; y[node] = 0 } continue }
    // Each ring is far enough from the last one and long enough for its notes.
    radius = Math.max(radius + view.distance * 1.2, ring.length * gap * 1.5 / (2 * Math.PI))
    ring.forEach((node, k) => {
      const angle = 2 * Math.PI * k / ring.length + depth * 0.4
      x[node] = radius * Math.cos(angle)
      y[node] = radius * Math.sin(angle)
    })
  }
}

/**
 * A layout of a graph built by `buildGraph`. With the `force` layout, notes push each
 * other away (within a neighbourhood, found with a grid), links pull their ends to their
 * length and the centre holds the whole: `tick()` advances one step and the layout cools
 * down in about 300 steps, starting from places given by the paths of the notes, or from
 * `previous` positions. The `radial` layout gives fixed places and does not move.
 */
/** A layout of a graph: places of its nodes, by index, and what moves them. */
export interface GraphLayout {
  x: Float64Array, y: Float64Array, tick(): void, alpha(): number, settled(): boolean, reheat(value?: number): void,
  freeze(): void, settle(limit?: number): number, pin(i: number, px: number, py: number): void, unpin(i: number): void,
  positions(): Map<string, {x: number, y: number}>,
}

export function createLayout(graph: Graph, view: GraphView, {previous = null}: {previous?: ReadonlyMap<string, {x: number, y: number}> | null} = {}): GraphLayout {
  const count = graph.nodes.length
  const x = new Float64Array(count)
  const y = new Float64Array(count)
  const vx = new Float64Array(count)
  const vy = new Float64Array(count)
  const fixed = new Uint8Array(count)
  const fx = new Float64Array(count)
  const fy = new Float64Array(count)
  const radial = view.layout === 'radial'
  if (radial) radialPlaces(graph, view, x, y)
  else {
    byPath(graph.nodes).forEach((i, rank) => {
      const known = previous?.get(graph.nodes[i]!.path)
      if (known) { x[i] = known.x; y[i] = known.y; return }
      const radius = 12 * Math.sqrt(rank + 0.5)
      const angle = rank * GOLDEN_ANGLE
      x[i] = radius * Math.cos(angle)
      y[i] = radius * Math.sin(angle)
    })
  }
  const sources = Int32Array.from(graph.links, item => item.source)
  const targets = Int32Array.from(graph.links, item => item.target)
  const degree = new Uint32Array(count)
  for (let i = 0; i < sources.length; i++) { degree[sources[i]!]!++; degree[targets[i]!]!++ }
  const bias = Float64Array.from(sources, (s, i) => degree[s]! / (degree[s]! + degree[targets[i]!]!))
  const linkStrength = Float64Array.from(sources, (s, i) => (view.attract / 50) / Math.max(1, Math.min(degree[s]!, degree[targets[i]!]!)))
  // Push scaled to the length of links, so that changing it keeps the same shape.
  const charge = -(view.distance * view.distance / 30) * view.repel / 50
  const distance = view.distance
  const centre = view.centre / 1000
  const cell = Math.max(40, distance * 2)
  let alpha = radial ? 0 : previous ? 0.3 : 1

  function repel() {
    const grid = new Map<number, number[]>()
    for (let i = 0; i < count; i++) {
      const key = (Math.floor(x[i]! / cell) + 32768) * 65536 + (Math.floor(y[i]! / cell) + 32768)
      const bucket = grid.get(key)
      if (bucket) bucket.push(i)
      else grid.set(key, [i])
    }
    const reach = cell * cell
    for (let i = 0; i < count; i++) {
      const cx = Math.floor(x[i]! / cell) + 32768
      const cy = Math.floor(y[i]! / cell) + 32768
      for (let ox = -1; ox <= 1; ox++) {
        for (let oy = -1; oy <= 1; oy++) {
          const bucket = grid.get((cx + ox) * 65536 + cy + oy)
          if (!bucket) continue
          for (const j of bucket) {
            if (j <= i) continue
            let dx = x[j]! - x[i]!
            let dy = y[j]! - y[i]!
            let d2 = dx * dx + dy * dy
            if (d2 > reach) continue
            if (d2 < 1) {
              // Two nodes at the same place part in a direction set by their indexes.
              dx = Math.cos(i + j); dy = Math.sin(i + j); d2 = 1
            }
            const force = charge * alpha / d2
            vx[i]! += dx * force; vy[i]! += dy * force
            vx[j]! -= dx * force; vy[j]! -= dy * force
          }
        }
      }
    }
  }

  function tick() {
    if (radial) return
    alpha += (0 - alpha) * ALPHA_DECAY
    for (let k = 0; k < sources.length; k++) {
      const s = sources[k]!
      const t = targets[k]!
      let dx = x[t]! + vx[t]! - x[s]! - vx[s]!
      let dy = y[t]! + vy[t]! - y[s]! - vy[s]!
      const length = Math.hypot(dx, dy) || 1
      const pull = (length - distance) / length * alpha * linkStrength[k]!
      dx *= pull; dy *= pull
      const b = bias[k]!
      vx[t]! -= dx * b; vy[t]! -= dy * b
      vx[s]! += dx * (1 - b); vy[s]! += dy * (1 - b)
    }
    repel()
    for (let i = 0; i < count; i++) {
      if (fixed[i]) { x[i] = fx[i]!; y[i] = fy[i]!; vx[i] = 0; vy[i] = 0; continue }
      vx[i]! -= x[i]! * centre * alpha
      vy[i]! -= y[i]! * centre * alpha
      vx[i]! *= 1 - VELOCITY_DECAY
      vy[i]! *= 1 - VELOCITY_DECAY
      x[i]! += vx[i]!
      y[i]! += vy[i]!
    }
  }

  return {
    x, y, tick,
    alpha: () => alpha,
    settled: () => alpha < ALPHA_MIN,
    reheat(value = 0.3) { if (!radial) alpha = Math.max(alpha, value) },
    /** Stop moving where the notes are. */
    freeze() { alpha = 0 },
    /** Run to rest at once, in at most `limit` steps; gives the steps run. */
    settle(limit = 5000) {
      let steps = 0
      while (alpha >= ALPHA_MIN && steps < limit) { tick(); steps++ }
      return steps
    },
    pin(i: number, px: number, py: number) { fixed[i] = 1; fx[i] = px; fy[i] = py; x[i] = px; y[i] = py },
    unpin(i: number) { fixed[i] = 0 },
    positions: () => new Map(graph.nodes.map((node, i) => [node.path, {x: x[i]!, y: y[i]!}])),
  }
}
