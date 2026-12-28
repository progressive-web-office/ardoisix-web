// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// Notes edited last in a vault, kept in its settings (encrypted with an encrypted vault):
// the latest first, each once, within the limits the settings accept. Pure functions.

/** Most notes remembered; the settings show at most this many. */
export const MAX_RECENT = 100
/** Characters of paths kept, well within the size of a settings document. */
const MAX_RECENT_CHARS = 24_000

function bounded(list: readonly string[]): string[] {
  const kept: string[] = []
  let size = 0
  for (const path of list) {
    size += path.length + 3
    if (kept.length === MAX_RECENT || size > MAX_RECENT_CHARS) break
    kept.push(path)
  }
  return kept
}

/** The paths of a stored list; anything else counts as no list. */
const listOf = (list: unknown): string[] =>
  Array.isArray(list) ? list.filter((path): path is string => typeof path === 'string') : []

/** The list after an edit of `path`: it comes first. */
export function recordRecent(list: unknown, path: string): string[] {
  return bounded([path, ...listOf(list).filter(other => other !== path)])
}

/** The list after `from` was renamed or moved to `to`. */
export function renameRecent(list: unknown, from: string, to: string): string[] {
  const current = listOf(list)
  if (!current.includes(from)) return current
  return bounded([...new Set(current.map(path => path === from ? to : path))])
}

/** The list without `path`, after its note was deleted. */
export function forgetRecent(list: unknown, path: string): string[] {
  return listOf(list).filter(other => other !== path)
}

/** At most `count` recent notes that still exist, the latest first. */
export function recentNotes(list: unknown, existing: Iterable<string>, count: number): string[] {
  const present = new Set(existing)
  return listOf(list).filter(path => present.has(path)).slice(0, Math.max(0, count | 0))
}
