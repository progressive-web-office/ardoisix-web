// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later

const MAX_SOURCE_BYTES = 8 * 1024 * 1024
const MAX_PREVIEW_UNITS = 16384

/** PWO receives literal vault-relative paths, never operating-system paths or URLs. */
function validNotePath(value) {
  return typeof value === 'string' && value.length <= 1024 && /\.(?:md|markdown)$/i.test(value)
    && !/[\\\u0000-\u001f\u007f?#]/.test(value) && !/^[a-z][a-z0-9+.-]*:/i.test(value)
    && value.split('/').every(part => part && part !== '.' && part !== '..')
}

/** An explicit, revocable and revision-checked source of text previews for canvas cards. */
export function createCanvasFileHost({active, epoch, expectedEpoch, notes, noteId, read, choose, open}) {
  let revoked = false
  const lifetime = new AbortController()
  const live = async signal => !revoked && !signal?.aborted && active()
    && typeof expectedEpoch === 'string' && /^\d+$/.test(expectedEpoch)
    && await epoch() === expectedEpoch && !revoked && !signal?.aborted && active()
  const authorised = path => validNotePath(path) && notes().includes(path)
  const excerpt = text => {
    let end = Math.min(text.length, MAX_PREVIEW_UNITS)
    if (end < text.length && end > 0 && /[\uD800-\uDBFF]/.test(text[end - 1])) end--
    return text.slice(0, end)
  }
  return {
    revoke() { revoked = true; lifetime.abort() },
    async pickFile() {
      try {
        if (!await live()) return null
        const available = notes().filter(validNotePath).sort((a, b) => a.localeCompare(b))
        if (!available.length) return null
        const selected = await choose(available, lifetime.signal)
        return await live() && authorised(selected) ? selected : null
      } catch { return null }
    },
    async openFile(ref) {
      try {
        if (!await live() || !authorised(ref?.path) || !await live()) return
        await open(ref.path)
      } catch { /* a refused or removed file is never disclosed here */ }
    },
    async readPreview(ref, {signal} = {}) {
      try {
        if (!await live(signal) || !authorised(ref?.path)) return null
        const id = noteId(ref.path)
        if (typeof id !== 'string' || !id) return null
        const first = await read(id)
        if (!await live(signal) || !authorised(ref.path) || noteId(ref.path) !== id
          || first?.kind !== 'opened' || first.noteId !== id || typeof first.source !== 'string'
          || typeof first.revision !== 'string' || !first.revision
          || first.source.length > MAX_SOURCE_BYTES || new TextEncoder().encode(first.source).length > MAX_SOURCE_BYTES) return null
        const second = await read(id)
        if (!await live(signal) || !authorised(ref.path) || noteId(ref.path) !== id
          || second?.kind !== 'opened' || second.noteId !== id || second.revision !== first.revision || second.source !== first.source) return null
        return {kind: 'text', text: excerpt(first.source)}
      } catch { return null }
    },
  }
}
