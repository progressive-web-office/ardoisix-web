// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * WEB-020: the settings a browser vault keeps with its notes: how many recent notes to
 * offer and the notes edited last. A clear vault keeps them in its record, an encrypted
 * vault in the custom data of its KDBX file, so the names of its notes stay encrypted.
 * Every value read is checked; an unreadable one falls back to its default.
 */
import {MAX_RECENT, forgetRecent, recordRecent, renameRecent} from '../ardoisix-shell/ardoisix-recent-model.mjs'

export interface VaultSettings {
  /** Recent notes offered by the start page and a new tab, 0 for none. */
  recentCount: number
  /** The notes edited last, the latest first. */
  recentNotes: string[]
}

/** An edit of the vault, as the recent notes follow it. */
export type NoteChange =
  | {kind: 'saved' | 'created' | 'deleted', path: string}
  | {kind: 'renamed', from: string, to: string}

/** The key of the settings in the custom data of a KDBX file. */
export const SETTINGS_KEY = 'Ardoisix.Settings'
const DEFAULT_COUNT = 20
const MAX_PATH = 1024

const validCount = (value: unknown): value is number =>
  Number.isInteger(value) && (value as number) >= 0 && (value as number) <= MAX_RECENT
const validPath = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= MAX_PATH
const validList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.length <= MAX_RECENT && value.every(validPath)
// Drawings belong to the notes that show them: they are not offered as notes.
const listed = (path: string): boolean => !/\.(svg|inkml)$/i.test(path)

const fields = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}

/** The settings of a stored value, each one checked. */
export function readSettings(value: unknown): VaultSettings {
  const {recentCount, recentNotes} = fields(value)
  const paths = Array.isArray(recentNotes) ? [...new Set(recentNotes.filter(validPath))].slice(0, MAX_RECENT) : []
  return {recentCount: validCount(recentCount) ? recentCount : DEFAULT_COUNT, recentNotes: paths}
}

/** The settings after `patch`, or null when it changes what the vault does not keep or gives an invalid value. */
export function mergeSettings(current: VaultSettings, patch: unknown): VaultSettings | null {
  if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) return null
  const changes = patch as Record<string, unknown>
  const next = {...current}
  for (const key of Object.keys(changes)) {
    const value = changes[key]
    if (key === 'recentCount' && validCount(value)) next.recentCount = value
    else if (key === 'recentNotes' && validList(value)) next.recentNotes = [...new Set(value)]
    else return null
  }
  return next
}

/** The settings after an edit of the vault: the note edited comes first, a renamed one follows, a deleted one leaves. */
export function afterChange(settings: VaultSettings, change: NoteChange): VaultSettings {
  const list = settings.recentNotes
  let next = list
  if (change.kind === 'renamed') next = renameRecent(list, change.from, change.to)
  else if (change.kind === 'deleted') next = forgetRecent(list, change.path)
  else if (listed(change.path)) next = recordRecent(list, change.path)
  return next === list ? settings : {...settings, recentNotes: next}
}

/** What to store: nothing while every setting has its default. */
export function storedSettings(settings: VaultSettings): VaultSettings | undefined {
  return settings.recentCount === DEFAULT_COUNT && !settings.recentNotes.length
    ? undefined : {recentCount: settings.recentCount, recentNotes: [...settings.recentNotes]}
}

/** The custom data of a KDBX file, as kdbxweb gives it. */
export interface CustomData {
  get(key: string): {value?: string | undefined} | undefined
  set(key: string, item: {value: string}): unknown
  delete(key: string): unknown
}

/** The settings kept in the custom data of a KDBX file. */
export function kdbxSettings(data: CustomData): VaultSettings {
  const text = data.get(SETTINGS_KEY)?.value
  if (typeof text !== 'string') return readSettings(undefined)
  try {
    return readSettings(JSON.parse(text))
  } catch {
    return readSettings(undefined)
  }
}

/** Keep `settings` in the custom data of a KDBX file, which then has none while they are the defaults. */
export function storeKdbxSettings(data: CustomData, settings: VaultSettings): void {
  const stored = storedSettings(settings)
  if (stored) data.set(SETTINGS_KEY, {value: JSON.stringify(stored)})
  else data.delete(SETTINGS_KEY)
}
