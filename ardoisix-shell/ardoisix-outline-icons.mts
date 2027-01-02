// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later

// Outline icons of the panels' small buttons, drawn on the 24-unit grid of the ribbon
// icons so that every button of the interface looks alike.

const circle = (x: number, y: number, r: number): string => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`

export const OUTLINE_ICONS = {
  settings: `${circle(12, 12, 3)} M12 2.5v3 M12 18.5v3 M2.5 12h3 M18.5 12h3 M5.3 5.3l2.1 2.1 M16.6 16.6l2.1 2.1 M5.3 18.7l2.1-2.1 M16.6 7.4l2.1-2.1 ${circle(12, 12, 6.5)}`,
  fit: 'M3 8V5a2 2 0 0 1 2-2h3 M16 3h3a2 2 0 0 1 2 2v3 M21 16v3a2 2 0 0 1-2 2h-3 M8 21H5a2 2 0 0 1-2-2v-3',
} as const

export type OutlineIconName = keyof typeof OUTLINE_ICONS

/** An outline icon, hidden from assistive technologies (its button carries the name). */
export function outlineIcon(name: OutlineIconName, document: Document = globalThis.document): SVGSVGElement {
  return outlinePath(OUTLINE_ICONS[name], 'ardoisix-outline-icon', document)
}

/**
 * An icon drawn by the path `d` on the 24-unit grid (the outline icon of an extension's
 * ribbon button), styled by the place showing it unless `className` is given.
 */
export function outlinePath(d: string, className = '', document: Document = globalThis.document): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns, 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  if (className) svg.setAttribute('class', className)
  const path = document.createElementNS(ns, 'path')
  path.setAttribute('d', d)
  svg.append(path)
  return svg
}
