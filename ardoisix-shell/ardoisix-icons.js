// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * Line icons of the toolbars, drawn in the colour of the text. A button showing only
 * an icon keeps its name for screen readers (aria-label) and on hover (title).
 */

const PATHS = {
  sort: 'M7 4v16M3 8l4-4 4 4M17 20V4M13 16l4 4 4-4',
  group: 'M12 3 2 8l10 5 10-5zM2 13l10 5 10-5M2 18l10 5 10-5',
  filter: 'M3 4h18l-7 8.5V19l-4 2v-8.5z',
  columns: 'M3 4h18v16H3zM9 4v16M15 4v16',
  reset: 'M3 12a9 9 0 1 0 2.6-6.4L3 8M3 3v5h5',
  save: 'M5 3h11l3 3v15H5zM8 3v5h7V3M8 21v-7h8v7',
  newFile: 'M14 3H6v18h12V7zM14 3v4h4M12 11v6M9 14h6',
  visual: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4',
  source: 'M8 6l-6 6 6 6M16 6l6 6-6 6',
  reading: 'M2 5h7a3 3 0 0 1 3 3v12a2 2 0 0 0-2-2H2zM22 5h-7a3 3 0 0 0-3 3v12a2 2 0 0 1 2-2h8z',
  side: 'M3 4h18v16H3zM12 4v16',
  commands: 'M9 6a3 3 0 1 0-3 3h12a3 3 0 1 0-3-3v12a3 3 0 1 0 3-3H6a3 3 0 1 0 3 3z',
}

const SVG = 'http://www.w3.org/2000/svg'

/** The icon `name` as an SVG element, hidden from screen readers. */
export function icon(name) {
  const svg = document.createElementNS(SVG, 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  svg.setAttribute('class', 'ardoisix-icon')
  const path = document.createElementNS(SVG, 'path')
  path.setAttribute('d', PATHS[name] ?? '')
  svg.append(path)
  return svg
}

/** Turn `button` into an icon button named `label`, its name shown on hover. */
export function iconButton(button, name, label) {
  button.replaceChildren(icon(name))
  button.setAttribute('aria-label', label)
  button.title = label
  button.classList.add('ardoisix-icon-button')
  return button
}

/** The note bar: modes, reading aside, commands and save as icon buttons. */
export function iconizeDeskbar(deskbar, commands = 'Commandes') {
  const set = (selector, name, label, title = label) => {
    const button = deskbar.querySelector(selector)
    if (!button || button.querySelector('svg')) return
    iconButton(button, name, label)
    button.title = title
  }
  set('#note-modes [data-mode=visual]', 'visual', 'Visuel', 'Visuel · édition visuelle')
  // The source mode keeps the language it was named after (Markdown, JSON, YAML).
  const format = deskbar.querySelector('#note-modes [data-mode=code]')?.getAttribute('aria-label') ?? 'Markdown'
  set('#note-modes [data-mode=code]', 'source', format, `${format} · modifier le code`)
  set('#note-modes [data-mode=reading]', 'reading', 'Lecture', 'Lecture · lire la note')
  set('#split-reading', 'side', 'Lire à côté')
  const palette = deskbar.querySelector('.ardoisix-commands')
  if (palette && !palette.querySelector('svg')) {
    const title = palette.title
    iconButton(palette, 'commands', commands)
    palette.title = title || commands
  }
  set('#save', 'save', 'Enregistrer')
}
