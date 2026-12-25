// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later

// The title shown above a note is the name of its file: typed over, it renames the note,
// or, written with folders (`Projets/Idées`), moves it there. Pure functions, tested in
// tests/unit/note-title-model.test.ts.

/** What typing over the title asks: a new name, or a move to `folder` (`''` for the top). */
export type TitleChange = {kind: 'rename', name: string} | {kind: 'move', folder: string, name: string}

/** The title of the note at `path`: its file name, without `.md` or `.markdown`. */
export function titleOf(path: unknown): string {
  return (String(path).split('/').at(-1) ?? '').replace(/\.(md|markdown)$/i, '')
}

const folderOf = (path: unknown): string => String(path).split('/').slice(0, -1).join('/')

/**
 * What typing `typed` over the title of the note at `path` asks: `{kind: 'rename', name}`,
 * `{kind: 'move', folder, name}` (`''` for the top of the vault), or null for nothing.
 */
export function titleChange(path: unknown, typed: unknown): TitleChange | null {
  const text = String(typed ?? '').trim()
  if (!text.includes('/')) return text && text !== titleOf(path) ? {kind: 'rename', name: text} : null
  const parts = text.replace(/^\//, '').split('/').map(part => part.trim())
  const name = parts.pop()
  if (!name || parts.some(part => !part || part === '.' || part === '..') || name === '.' || name === '..') return null
  const folder = parts.join('/')
  if (folder === folderOf(path)) return name !== titleOf(path) ? {kind: 'rename', name} : null
  return {kind: 'move', folder, name}
}

/** The place of the note at `path` as the user edits it: its vault path without `.md`. */
export function placeOf(path: unknown): string {
  return String(path).replace(/\.(md|markdown)$/i, '')
}

/**
 * What the notebook host is given for `change`: the new name, or for a move the vault path
 * of the note without extension, `/Name` for the top of the vault.
 */
export function renameArgument(change: TitleChange | null | undefined): string | null {
  if (change?.kind === 'rename') return change.name
  if (change?.kind === 'move') return change.folder ? `${change.folder}/${change.name}` : `/${change.name}`
  return null
}

/** What typing `typed`, a vault path without extension, over the place of the note asks. */
export function placeChange(path: unknown, typed: unknown): TitleChange | null {
  const text = String(typed ?? '').trim()
  return text ? titleChange(path, text.includes('/') ? text : `/${text}`) : null
}
