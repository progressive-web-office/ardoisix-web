// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * Canvas files (JSON Canvas) of a vault: what a new one holds, which paths are canvases,
 * and which note of the vault a link of a card points to. Pure functions, without DOM.
 */

/** Text of a new, empty canvas. */
export const NEW_CANVAS = '{\n  "nodes": [],\n  "edges": []\n}\n'

export const isCanvasFile = (path: unknown): boolean => /\.canvas$/i.test(String(path ?? ''))

/** A free path for a new canvas among the paths of the vault (case-insensitive). */
export function freeCanvasPath(paths: Iterable<unknown>): string {
  const taken = new Set([...paths].map(path => String(path).toLowerCase()))
  let path = 'Sans titre.canvas'
  for (let index = 2; taken.has(path.toLowerCase()); index++) path = `Sans titre ${index}.canvas`
  return path
}

/** `a/./b/../c` → `a/c`; `null` when the path climbs above the vault. */
function normalise(path: string): string | null {
  const parts: string[] = []
  for (const part of path.split('/')) {
    if (!part || part === '.') continue
    if (part === '..') {
      if (!parts.length) return null
      parts.pop()
    } else parts.push(part)
  }
  return parts.join('/')
}

/**
 * The note of the vault a link of the canvas `from` names: relative to the canvas,
 * then from the root of the vault, then by its name, with or without `.md`. Web links,
 * other schemes and paths outside the vault give `null`.
 */
export function canvasTarget(from: unknown, href: unknown, notes: Iterable<unknown>): string | null {
  let target = (String(href ?? '').split('#')[0] ?? '').trim()
  try { target = decodeURI(target) } catch { return null }
  if (!target || /^[a-z][a-z0-9+.-]*:/i.test(target)) return null
  const known = new Map([...notes].map(path => [String(path).toLowerCase(), String(path)]))
  const find = (path: string | null): string | undefined => path === null ? undefined : known.get(path.toLowerCase()) ?? known.get(`${path}.md`.toLowerCase())
  const folder = String(from ?? '').split('/').slice(0, -1).join('/')
  const relative = target.startsWith('/') ? null : normalise(folder ? `${folder}/${target}` : target)
  const found = find(relative) ?? find(normalise(target))
  if (found) return found
  const name = (target.split('/').at(-1) ?? '').toLowerCase()
  const byName = [...known.entries()]
    .filter(([lower]) => [name, `${name}.md`].some(wanted => lower === wanted || lower.endsWith(`/${wanted}`)))
    .map(([, path]) => path)
    .sort((a, b) => a.length - b.length || a.localeCompare(b))
  return byName[0] ?? null
}
