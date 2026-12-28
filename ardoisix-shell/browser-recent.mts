// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// WEB-020: the notes of the vault edited last, for the start page, the tab chooser and the
// settings of the browser notebook. The host keeps them in the vault settings and records
// each edit itself, in the same write as the note; this reads them and changes the number
// offered or clears them.
import {recentNotes} from './ardoisix-recent-model.mjs'

/** What the notebook host gives of the vault settings, when it keeps them. */
export interface RecentHost {
  vaultSettings?(): unknown
  setVaultSettings?(patch: {recentCount?: number, recentNotes?: string[]}): unknown
}

export interface BrowserRecent {
  /** True when the host keeps vault settings. */
  readonly kept: boolean
  /** The recent notes that still exist, the latest first, as many as the vault sets. */
  list(): string[]
  /** How many recent notes the vault offers. */
  count(): number
  setCount(count: number): Promise<boolean>
  /** Forget the list; the notes are kept. */
  clear(): Promise<boolean>
}

const DEFAULT_COUNT = 20

export function browserRecent({host, notes}: {host: RecentHost, notes: () => Iterable<string>}): BrowserRecent {
  const kept = typeof host.vaultSettings === 'function'
  function settings(): {recentCount?: unknown, recentNotes?: unknown} {
    try {
      const value = kept ? host.vaultSettings?.() : undefined
      return value !== null && typeof value === 'object' ? value : {}
    } catch {
      return {}
    }
  }
  const count = (): number => {
    const value = settings().recentCount
    return typeof value === 'number' && Number.isInteger(value) ? value : DEFAULT_COUNT
  }
  async function save(patch: {recentCount?: number, recentNotes?: string[]}): Promise<boolean> {
    if (typeof host.setVaultSettings !== 'function') return false
    try {
      const result = await host.setVaultSettings(patch) as {kind?: unknown} | null | undefined
      return result?.kind === 'saved'
    } catch {
      return false
    }
  }
  return {
    kept,
    list: () => kept ? recentNotes(settings().recentNotes, notes(), count()) : [],
    count,
    setCount: recentCount => save({recentCount}),
    clear: () => save({recentNotes: []}),
  }
}
