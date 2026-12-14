// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later

const RIBBON_ICONS = {
  goto: 'M12 15l-3-3c1.5-4.5 4.5-8 10-9c-1 5.5-4.5 8.5-9 10z M9 12H5.5l2.5-3.5h3.5 M12 15v3.5l3.5-2.5v-3.5 M7 16c-1.5.5-2.5 2-3 4.5c2.5-.5 4-1.5 4.5-3',
  search: 'M11 4a7 7 0 1 0 0 14a7 7 0 0 0 0-14z M16 16l4.5 4.5',
  content: 'M5 4h10l4 4v12H5z M8 10h8 M8 13h8 M8 16h5',
  today: 'M4 6h16v14H4z M4 10h16 M8 3v4 M16 3v4 M10.5 15h3',
  graph: 'M3.5 6a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0 M15.5 8a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0 M7.5 18a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0 M8.4 6.6l7.2 1 M7 8.3l2 7.4 M16.3 9.9l-4.6 6.3',
  events: 'M4 6h16v14H4z M4 10h16 M8 3v4 M16 3v4 M8 14h2 M12 14h2 M16 14h0 M8 17h2 M12 17h2',
  newNote: 'M6 3h8l4 4v14H6z M14 3v4h4 M12 11v6 M9 14h6',
  template: 'M6 3h8l4 4v14H6z M14 3v4h4 M10.5 11.5c-1.2 0-1.7.5-1.7 1.4v.6c0 .5-.3.8-.8.8.5 0 .8.3.8.8v.6c0 .9.5 1.4 1.7 1.4 M13.5 11.5c1.2 0 1.7.5 1.7 1.4v.6c0 .5.3.8.8.8-.5 0-.8.3-.8.8v.6c0 .9-.5 1.4-1.7 1.4',
  base: 'M4 5h16v14H4z M4 10h16 M4 14.5h16 M10 5v14',
  canvas: 'M3 4h7v5H3z M14 15h7v5h-7z M14 4h7v5h-7z M6.5 9v8.5H14 M10 6.5h4',
  palette: 'M4 7l5 5-5 5 M11 18h9',
  left: 'M4 4h16v16H4z M9 4v16',
  right: 'M4 4h16v16H4z M15 4v16',
  lock: 'M6 11h12v9H6z M8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  close: 'M4 7V5h6l2 2h8v12H4z M10 13l4 4 M14 13l-4 4',
  folder: 'M3 6.5V18a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1V8.5a1 1 0 0 0-1-1h-8.5L10 5H4a1 1 0 0 0-1 1.5z',
  settings: 'M12 9a3 3 0 1 0 0 6a3 3 0 0 0 0-6z M12 2v3 M12 19v3 M2 12h3 M19 12h3 M4.9 4.9l2.1 2.1 M17 17l2.1 2.1 M4.9 19.1L7 17 M17 7l2.1-2.1',
}

export function ribbonIcon(name) {
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns, 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  const path = document.createElementNS(ns, 'path')
  path.setAttribute('d', RIBBON_ICONS[name])
  svg.append(path)
  return svg
}

