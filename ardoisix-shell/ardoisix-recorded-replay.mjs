// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later

/** Count samples reached on the recorded playback clock. */
export function samplesAt(times, at) {
  let low = 0, high = times.length
  while (low < high) { const mid = Math.floor((low + high) / 2); if (times[mid] <= at) low = mid + 1; else high = mid }
  return low
}

/** Validate bounded replay data and require the precise PWO pressure renderer when needed. */
export function validReplay(replay, pressurePath) {
  if (!replay || !['recorded', 'stroke-local'].includes(replay.timing) || !Number.isFinite(replay.width) || replay.width <= 0
    || !Number.isFinite(replay.height) || replay.height <= 0 || !Number.isFinite(replay.durationMs) || replay.durationMs <= 0
    || !Array.isArray(replay.strokes) || !replay.strokes.length || replay.strokes.length > 4096) return false
  let total = 0
  return replay.strokes.every(stroke => {
    if (!Array.isArray(stroke.points) || !stroke.points.length || !Array.isArray(stroke.timesMs)
      || stroke.timesMs.length !== stroke.points.length || (total += stroke.points.length) > 50000
      || !/^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.test(stroke.color)
      || !Number.isFinite(stroke.width) || stroke.width < 0 || stroke.width > 10000
      || (stroke.opacity !== undefined && (!Number.isFinite(stroke.opacity) || stroke.opacity < 0 || stroke.opacity > 1))) return false
    if (!stroke.points.every(point => Array.isArray(point) && point.length === 2 && point.every(value => Number.isFinite(value) && Math.abs(value) <= 1_000_000))) return false
    if (!stroke.timesMs.every((time, index) => Number.isFinite(time) && time >= 0 && time <= replay.durationMs && (!index || time >= stroke.timesMs[index - 1]))) return false
    if (stroke.pressure !== undefined) {
      if (typeof pressurePath !== 'function' || stroke.points.length > 4096 || !Array.isArray(stroke.pressure)
        || stroke.pressure.length !== stroke.points.length || !stroke.pressure.every(value => Number.isFinite(value) && value >= 0 && value <= 1)) return false
      try { if (typeof pressurePath(stroke.points, stroke.pressure, stroke.width) !== 'string') return false } catch { return false }
    }
    return true
  })
}

/** Replay only the recorded ink layer; the complete original drawing is shown at rest. */
export function mountRecordedInkReplay({replay, pressurePath, svg, image, parent, active = () => true, translate = text => text}) {
  if (!validReplay(replay, pressurePath) || typeof svg !== 'string') return false
  const ns = 'http://www.w3.org/2000/svg', controls = document.createElement('div')
  controls.className = 'ardoisix-ink-replay'; controls.contentEditable = 'false'
  let position = replay.durationMs, timer = null, expanded = false, startedAt = 0
  const showImage = markup => {
    const url = URL.createObjectURL(new Blob([markup], {type:'image/svg+xml'}))
    image.addEventListener('load', () => URL.revokeObjectURL(url), {once:true})
    image.addEventListener('error', () => URL.revokeObjectURL(url), {once:true})
    image.src = url
  }
  const paint = ms => {
    position = Math.max(0, Math.min(replay.durationMs, ms)); seek.value = String(position)
    if (position === replay.durationMs) return showImage(svg)
    const frame = document.createElementNS(ns, 'svg')
    frame.setAttribute('xmlns', ns); frame.setAttribute('viewBox', `0 0 ${replay.width} ${replay.height}`)
    frame.setAttribute('width', String(replay.width)); frame.setAttribute('height', String(replay.height))
    for (const stroke of replay.strokes) {
      const count = samplesAt(stroke.timesMs, position)
      if (!count) continue
      const points = stroke.points.slice(0, count), line = document.createElementNS(ns, 'path')
      let path
      if (stroke.pressure) {
        path = pressurePath(points, stroke.pressure.slice(0, count), stroke.width)
        if (typeof path !== 'string') { pause(); showImage(svg); return }
        line.setAttribute('fill', stroke.color); line.setAttribute('stroke', 'none')
      } else {
        path = count === 1 ? `M${points[0].join(' ')}l0 0` : `M${points.map(point => point.join(' ')).join('L')}`
        line.setAttribute('fill', 'none'); line.setAttribute('stroke', stroke.color); line.setAttribute('stroke-width', String(stroke.width))
        line.setAttribute('stroke-linecap', 'round'); line.setAttribute('stroke-linejoin', 'round')
      }
      line.setAttribute('d', path); line.setAttribute('opacity', String(stroke.opacity ?? 1)); frame.append(line)
    }
    showImage(new XMLSerializer().serializeToString(frame))
  }
  const button = (label, caption, action) => {
    const element = document.createElement('button'); element.type = 'button'; element.textContent = caption
    element.setAttribute('aria-label', translate(label)); element.title = translate(label); element.addEventListener('click', action); return element
  }
  const pause = () => { if (timer !== null) clearInterval(timer); timer = null; play.textContent = '▶'; play.setAttribute('aria-label', translate('Lire le tracé')); play.title = translate('Lire le tracé') }
  const seek = document.createElement('input'); seek.type = 'range'; seek.min = '0'; seek.max = String(replay.durationMs); seek.step = 'any'; seek.value = String(position)
  seek.setAttribute('aria-label', translate('Position du tracé'))
  const start = button('Revenir au début', '|‹', () => { pause(); paint(0) })
  const back = button('Reculer', '‹', () => { pause(); paint(position - replay.durationMs / 20) })
  const play = button('Lire le tracé', '▶', () => {
    if (timer !== null) return pause()
    setExpanded(true); if (position >= replay.durationMs) paint(0)
    startedAt = performance.now() - position; play.textContent = 'Ⅱ'; play.setAttribute('aria-label', translate('Mettre en pause')); play.title = translate('Mettre en pause')
    timer = setInterval(() => { if (!active() || !controls.isConnected) return pause(); paint(performance.now() - startedAt); if (position >= replay.durationMs) pause() }, 40)
  })
  const forward = button('Avancer', '›', () => { pause(); paint(position + replay.durationMs / 20) })
  seek.addEventListener('input', () => { pause(); paint(Number(seek.value)) })
  const description = document.createElement('span')
  description.textContent = translate(replay.timing === 'recorded' ? 'Temps enregistré' : 'Temps de chaque trait ; pauses inconnues')
  const extra = [start, back, forward, seek, description]
  const toggle = button('Afficher les commandes du tracé', '⋯', () => setExpanded(!expanded))
  function setExpanded(value) {
    expanded = value; for (const element of extra) element.hidden = !value
    const label = value ? 'Masquer les commandes du tracé' : 'Afficher les commandes du tracé'
    toggle.setAttribute('aria-label', translate(label)); toggle.title = translate(label); toggle.setAttribute('aria-expanded', String(value))
  }
  setExpanded(false); controls.append(play, toggle, start, back, forward, seek, description); parent.append(controls)
  return true
}
