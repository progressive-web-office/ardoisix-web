// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later

/** Add opt-in replay controls for simple InkML strokes, leaving the full image visible. */
export function mountInkReplay({source, svg, image, parent, active = () => true, translate = text => text}) {
  if (typeof source !== 'string' || typeof svg !== 'string' || source.length > 4_000_000 || /<!DOCTYPE/i.test(source)) return false
  const parser = new DOMParser()
  const ink = parser.parseFromString(source, 'application/xml')
  const drawing = parser.parseFromString(svg, 'image/svg+xml')
  if (ink.querySelector('parsererror') || drawing.querySelector('parsererror') || ink.documentElement.localName !== 'ink') return false
  const traces = [...ink.getElementsByTagNameNS('*', 'trace')]
  const paths = [...drawing.querySelectorAll('path')]
  if (!traces.length || traces.length > 512 || paths.length !== traces.length) return false
  if (traces.some(trace => trace.parentElement !== ink.documentElement)) return false
  if (paths.some(path => path.getAttribute('fill') !== 'none' || !path.getAttribute('stroke') || path.hasAttribute('stroke-dasharray'))) return false

  let position = 1000
  let timer = null
  let expanded = false
  const controls = document.createElement('div')
  controls.className = 'ardoisix-ink-replay'
  controls.contentEditable = 'false'
  const button = (label, caption, action) => {
    const element = document.createElement('button')
    element.type = 'button'; element.textContent = caption; element.setAttribute('aria-label', translate(label)); element.title = translate(label)
    element.addEventListener('click', action)
    return element
  }
  const seek = document.createElement('input')
  seek.type = 'range'; seek.min = '0'; seek.max = '1000'; seek.step = '1'; seek.value = '1000'
  seek.setAttribute('aria-label', translate('Position du tracé'))
  const pause = () => {
    if (timer !== null) clearInterval(timer)
    timer = null
    play.textContent = '▶'; play.setAttribute('aria-label', translate('Lire le tracé')); play.title = translate('Lire le tracé')
  }
  const show = value => {
    position = Math.max(0, Math.min(1000, Math.round(value)))
    seek.value = String(position)
    const progress = position * paths.length / 1000
    paths.forEach((path, index) => {
      const visible = Math.max(0, Math.min(1, progress - index))
      path.setAttribute('pathLength', '1')
      path.setAttribute('stroke-dasharray', '1 1')
      path.setAttribute('stroke-dashoffset', String(1 - visible))
    })
    const next = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(drawing)], {type: 'image/svg+xml'}))
    image.addEventListener('load', () => URL.revokeObjectURL(next), {once: true})
    image.addEventListener('error', () => URL.revokeObjectURL(next), {once: true})
    image.src = next
  }
  const start = button('Revenir au début', '|‹', () => { pause(); show(0) })
  const back = button('Reculer', '‹', () => { pause(); show(position - 50) })
  const play = button('Lire le tracé', '▶', () => {
    if (timer !== null) return pause()
    setExpanded(true)
    if (position === 1000) show(0)
    play.textContent = 'Ⅱ'; play.setAttribute('aria-label', translate('Mettre en pause')); play.title = translate('Mettre en pause')
    timer = setInterval(() => {
      if (!active() || !controls.isConnected) return pause()
      show(position + 20)
      if (position === 1000) pause()
    }, 80)
  })
  const forward = button('Avancer', '›', () => { pause(); show(position + 50) })
  seek.addEventListener('input', () => { pause(); show(Number(seek.value)) })
  const description = document.createElement('span')
  description.textContent = translate('Vitesse reconstituée')
  const extra = [start, back, forward, seek, description]
  const toggle = button('Afficher les commandes du tracé', '⋯', () => setExpanded(!expanded))
  function setExpanded(value) {
    expanded = value
    for (const element of extra) element.hidden = !value
    const label = value ? 'Masquer les commandes du tracé' : 'Afficher les commandes du tracé'
    toggle.setAttribute('aria-label', translate(label)); toggle.title = translate(label)
    toggle.setAttribute('aria-expanded', String(value))
  }
  setExpanded(false)
  controls.append(play, toggle, start, back, forward, seek, description)
  parent.append(controls)
  return true
}
