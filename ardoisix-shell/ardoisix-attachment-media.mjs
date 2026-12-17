// SPDX-FileCopyrightText: 2026 Sébastien Celles and Progressive Web Office contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

const types = Object.freeze({png:'image/png', jpg:'image/jpeg', jpeg:'image/jpeg', gif:'image/gif',
  webp:'image/webp', avif:'image/avif', bmp:'image/bmp', mp3:'audio/mpeg', wav:'audio/wav',
  ogg:'audio/ogg', m4a:'audio/mp4', flac:'audio/flac', mp4:'video/mp4', webm:'video/webm', mov:'video/quicktime'})

export function attachmentMediaType(path) {
  const extension = /\.([a-z0-9]+)$/i.exec(path)?.[1].toLowerCase()
  return Object.hasOwn(types, extension) ? types[extension] : undefined
}

// Classification only. The host resolves the original reference against its authorised tree.
export function isAttachmentReference(reference) {
  if (typeof reference !== 'string' || /^(?:[a-z][a-z0-9+.-]*:|[/\\])/i.test(reference)) return false
  try { return !!attachmentMediaType(decodeURIComponent(reference.split(/[?#]/, 1)[0])) }
  catch { return false }
}

export function createAttachmentPane({path, mediaType, bytes}, active) {
  if (!active() || attachmentMediaType(path) !== mediaType || !mediaType) return null
  const kind = mediaType.split('/')[0]
  const element = document.createElement('div')
  element.className = 'ardoisix-attachment-tab'
  element.dataset.notePath = path
  const media = document.createElement(kind === 'image' ? 'img' : kind)
  const name = path.split('/').at(-1)
  if (kind === 'image') media.alt = name
  else {media.setAttribute('aria-label', name); media.controls = true; media.preload = 'metadata'}
  const url = URL.createObjectURL(new Blob([bytes], {type:mediaType}))
  media.src = url
  element.append(media)
  let closed = false
  return {
    element, setMode() {}, source: () => '', status: () => '', focus: () => media.focus(),
    alive: () => !closed && active(),
    suspend() { if (kind !== 'image') media.pause() },
    destroy() {
      if (closed) return
      closed = true
      if (kind !== 'image') media.pause()
      media.removeAttribute('src')
      if (kind !== 'image') media.load()
      URL.revokeObjectURL(url)
      element.remove()
    }
  }
}
