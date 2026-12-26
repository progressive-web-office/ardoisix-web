// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later

/** Windows this narrow get the phone layout: no ribbon, a menu button and bars that hide. */
export const PHONE_QUERY = '(max-width: 700px)'

const NEAR_TOP = 24
const MOVEMENT = 12

/**
 * Whether the bars above a note are hidden after it scrolled by `delta` pixels to `top`:
 * hidden when it scrolls down, shown when it scrolls up or reaches its top.
 */
export function barsAfterScroll(hidden: boolean, {top, delta}: {top: number, delta: number}): boolean {
  if (top < NEAR_TOP) return false
  if (delta > MOVEMENT) return true
  if (delta < -MOVEMENT) return false
  return hidden
}

/** Height the screen loses, at the least, when the on-screen keyboard shows. */
const KEYBOARD = 150

/**
 * Where the on-screen keyboard is, from the tallest window seen at this width, the window
 * height `inner` and the visible part (`height` from `top`): the page offset `top`, the
 * height `covered` at the bottom of the window, and whether a keyboard is `shown`. The
 * system may pan the page (the visible part shrinks) or resize the window (nothing is
 * covered, the window is shorter).
 */
export function keyboardOf({tallest, inner, height, top}: {tallest: number, inner: number, height: number, top: number}): {top: number, covered: number, shown: boolean} {
  const offset = Math.max(0, Math.round(top))
  const covered = Math.max(0, Math.round(inner - height - offset))
  return {top: offset, covered, shown: covered > 0 || offset > 0 || tallest - height >= KEYBOARD}
}

/**
 * Height of the on-screen keyboard, measured against the tallest window seen at this width
 * (Android makes the window shorter, nothing is then covered), or 0 when the visible part is
 * not shorter by a keyboard (the address bar showing or hiding).
 */
export function keyboardHeight({tallest, height}: {tallest: number, height: number}): number {
  const lost = Math.round(tallest - height)
  return lost >= KEYBOARD ? lost : 0
}

/** Height of the panel shown in place of the keyboard: the last keyboard's, or 40% of the visible part. */
export function panelHeight(keyboard: number, visible: number): number {
  return keyboard > 0 ? keyboard : Math.round(visible * 0.4)
}

/** The translation of the interface: a French text, and the values of its {0}, {1}… */
export type Translate = (text: string, values?: unknown[]) => string

/** Label of the button listing the open tabs. */
export function tabsLabel(count: number, t: Translate): string {
  return count === 1 ? t('1 onglet ouvert') : t('{0} onglets ouverts', [count])
}

/** Saving states shown all the time on a wide window, not worth a notice on a phone. */
const ROUTINE_STATUSES = ['Enregistré dans le coffre', 'Enregistré en mémoire', 'Brouillon non enregistré',
  'Brouillon en mémoire', 'Sauvegarde en cours', 'Modifications en cours', 'Autres modifications à enregistrer']

/**
 * The status to announce on a phone, where the status bar is gone: anything but the
 * routine saving states (failures, conflicts, read-only vaults…), or null.
 */
export function noticeOf(text: unknown, t: Translate): string | null {
  const status = String(text ?? '').trim()
  if (!status) return null
  return ROUTINE_STATUSES.some(routine => routine === status || t(routine) === status) ? null : status
}

/** Names of the ribbon commands in the phone menu, where the full ones do not fit. */
const SHORT_LABELS: Readonly<Record<string, string>> = Object.freeze({
  search: 'Rechercher', today: 'Note du jour', events: 'Événements', graph: 'Graphe', newNote: 'Nouvelle note', template: 'Modèle',
  palette: 'Commandes', left: 'Panneau gauche', right: 'Panneau droit', lock: 'Verrouiller',
  close: 'Changer de coffre', settings: 'Paramètres',
})

/** The name shown in the phone menu for the ribbon button `id` named `label`. */
export function shortLabel(id: string, label: string): string {
  return Object.hasOwn(SHORT_LABELS, id) ? SHORT_LABELS[id]! : label
}

/** Width of the band along each edge where a swipe opens a side panel. */
export const EDGE = 48
/** Shortest swipe across that counts. */
const SWIPE = 56

/**
 * What a swipe from `start` to `end` ({x, y}) does on a screen `width` pixels wide, the
 * sides `open` ({left, right}) being open: a swipe mostly across, from the band along an
 * edge inwards, opens the side of that edge while none is open; one starting in an open
 * side (`start.inside`) towards its edge closes it. `{side, open}` or null.
 */
/** A point of a swipe; the start says which open side it began in. */
export type Point = {x: number, y: number, inside?: 'left' | 'right'}

export function sideSwipe(start: Point, end: Point, width: number, open: {left?: boolean, right?: boolean} = {}): {side: 'left' | 'right', open: boolean} | null {
  const across = end.x - start.x
  if (Math.abs(across) < SWIPE || Math.abs(across) < 1.5 * Math.abs(end.y - start.y)) return null
  if (!open.left && !open.right) {
    if (start.x <= EDGE && across > 0) return {side: 'left', open: true}
    if (start.x >= width - EDGE && across < 0) return {side: 'right', open: true}
    return null
  }
  if (open.left && start.inside === 'left' && across < 0) return {side: 'left', open: false}
  if (open.right && start.inside === 'right' && across > 0) return {side: 'right', open: false}
  return null
}
