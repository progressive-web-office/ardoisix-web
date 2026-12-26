// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later

// The toolbar of a base view: sort, grouping, filters, shown properties and search,
// kept for display without changing the base until they are saved in the view or in a
// new base. The Rust process writes them into the YAML of the base and checks them.

/** A sort of a view, by property. */
export type Sort = {property: string, descending: boolean}[]
/** What the toolbar changed in a view. */
export interface Adjustment {sort?: unknown, groupBy?: unknown, order?: unknown, filters?: readonly unknown[]}
/** A filter operator. */
export type Operator = 'contains' | 'notContains' | 'equals' | 'differs' | 'greater' | 'less' | 'empty' | 'filled'
/** A cell of a base view, as the Rust process gives it. */
export interface Cell {kind?: string, items?: Cell[], text?: string, src?: string, name?: string}
/** A result of a base view, its rows grouped. */
export interface Result {total: number, groups: {rows: {cells: Cell[]}[]}[]}

/** File properties offered besides the properties of the notes. */
export const FILE_PROPERTIES: readonly string[] = ['file.name', 'file.folder', 'file.path', 'file.ctime', 'file.mtime', 'file.size', 'file.tags', 'file.links']

/** Filter operators, with their French labels. */
export const OPERATORS: readonly (readonly [Operator, string])[] = [
  ['contains', 'contient'], ['notContains', 'ne contient pas'], ['equals', 'est égal à'], ['differs', 'est différent de'],
  ['greater', 'est supérieur à'], ['less', 'est inférieur à'], ['empty', 'est vide'], ['filled', 'n’est pas vide'],
]

/** Whether the toolbar changed anything a view says. */
export function isAdjusted(adjustment: Adjustment | null | undefined): boolean {
  return Boolean(adjustment && (adjustment.sort || adjustment.groupBy !== undefined || adjustment.order || adjustment.filters?.length))
}

/** The sort after a click on the header of `property`: ascending, then descending, then none. */
export function nextSort(sort: Sort | null | undefined, property: string): Sort {
  const first = sort?.[0]
  if (first?.property !== property) return [{property, descending: false}]
  return first.descending ? [] : [{property, descending: true}]
}

/** How a property is read in an expression: `name`, or `note["with space"]`. */
export function propertyExpression(property: unknown): string {
  const name = String(property)
  return /^(?:(?:file|note|formula)\.)?[\p{L}_][\p{L}\p{N}_]*$/u.test(name) ? name : `note[${JSON.stringify(name)}]`
}

const literal = (value: unknown): string => {
  const text = String(value ?? '').trim()
  return /^-?\d+(?:\.\d+)?$/.test(text) ? text : JSON.stringify(text)
}

/** The expression of a filter built from a property, an operator and a value. */
export function filterExpression(property: unknown, operator: string, value?: unknown): string | null {
  const read = propertyExpression(property)
  const lower = JSON.stringify(String(value ?? '').trim().toLowerCase())
  switch (operator) {
    case 'contains': return `${read}.toString().lower().contains(${lower})`
    case 'notContains': return `!${read}.toString().lower().contains(${lower})`
    case 'equals': return `${read} == ${literal(value)}`
    case 'differs': return `${read} != ${literal(value)}`
    case 'greater': return `${read} > ${literal(value)}`
    case 'less': return `${read} < ${literal(value)}`
    case 'empty': return `${read}.isEmpty()`
    case 'filled': return `!${read}.isEmpty()`
    default: return null
  }
}

const fold = (text: unknown): string => String(text ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()

/** The text of a cell, its items joined, for the search. */
export function cellText(cell: Cell | null | undefined): string {
  if (!cell) return ''
  if (cell.kind === 'list') return (cell.items ?? []).map(cellText).join(' ')
  return cell.text ?? cell.src ?? cell.name ?? ''
}

/** The result with only the rows whose cells contain every word of `query`. */
export function searchResult<R extends Result>(result: R, query: unknown): R {
  const words = fold(query).split(/\s+/).filter(Boolean)
  if (!words.length) return result
  const keep = (row: {cells: Cell[]}): boolean => {
    const text = fold(row.cells.map(cellText).join(' '))
    return words.every(word => text.includes(word))
  }
  const groups = result.groups.map(group => ({...group, rows: group.rows.filter(keep)})).filter(group => group.rows.length)
  return {...result, groups, total: groups.reduce((sum, group) => sum + group.rows.length, 0)}
}

/** A path for a new base named `name` in `folder`, numbered when taken. */
export function freeBasePath(paths: readonly string[], folder: string, name: unknown): string {
  const taken = new Set(paths.map(path => path.toLowerCase()))
  const stem = String(name ?? '').replace(/[\\/:*?"<>|#^[\]]/g, '-').replace(/\.base$/i, '').trim() || 'Sans titre'
  const at = (stem: string): string => [folder, `${stem}.base`].filter(Boolean).join('/')
  let path = at(stem)
  for (let index = 2; taken.has(path.toLowerCase()); index++) path = at(`${stem} ${index}`)
  return path
}

/** The base a link of reading mode embeds (`![[X.base]]`, `![[X.base#View]]`), if any. */
export function embeddedBase(href: unknown): {file: string, view: string | null} | null {
  if (!String(href ?? '').startsWith('wiki:!')) return null
  let target = String(href).slice(6)
  try { target = decodeURIComponent(target) } catch { /* kept as written */ }
  const hash = target.indexOf('#')
  const file = hash < 0 ? target : target.slice(0, hash)
  return /\.base$/i.test(file.trim()) ? {file: file.trim(), view: hash < 0 ? null : target.slice(hash + 1).trim() || null} : null
}
