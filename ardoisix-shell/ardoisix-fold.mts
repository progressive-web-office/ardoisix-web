// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * Folding case and accents, shared by the TypeScript models. Not an entry of its own: each
 * module importing it carries its own copy, so it stays pure, without any module state, and
 * only TypeScript modules import it. The JavaScript settings core keeps the same function
 * until it is converted (tests/unit/fold.test.ts checks that both agree).
 */

/** Fold case and accents so that « theme » finds « Thème ». */
export function fold(text: unknown): string {
  return String(text).normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
}

/**
 * Lower case without combining marks (U+0300 to U+036F), null read as nothing: the searches
 * of the graph and of the panels over the vault. Unlike `fold`, it keeps signs such as ^.
 */
export const foldMarks = (value: unknown): string => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
