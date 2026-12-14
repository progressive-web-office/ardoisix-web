// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * Lists of notes shown by chunks: a folder of the notes tree shows its first entries
 * and the next ones when its end scrolls into view (or on its button), so a vault of
 * thousands of notes never builds thousands of rows at once.
 */

/** Entries shown at first, and added at each step. */
export const CHUNK = 200

/**
 * Append the items of `entries` to `list` by chunks of `size`, rendering each with
 * `render(entry)` (which may be async). At least `first` items are shown at once.
 * The end of a partial list holds a button that shows the next chunk, pressed
 * automatically when it scrolls into view.
 */
export async function appendByChunks(list, entries, render, {size = CHUNK, first = size, label = remaining => `Afficher ${Math.min(size, remaining)} de plus (${remaining} restantes)`, rendered, holder} = {}) {
  const more = async from => {
    const end = from === 0 ? Math.max(first, size) : from + size
    for (const entry of entries.slice(from, end)) list.append(await render(entry))
    rendered?.()
    const remaining = entries.length - end
    if (remaining <= 0) return
    // The row holding the button: a list item, or what `holder(button)` builds.
    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = label(remaining)
    const item = holder ? holder(button) : Object.assign(document.createElement('li'), {className: 'ardoisix-chunk-more'})
    if (!holder) item.append(button)
    let busy = false
    const next = async () => {
      if (busy) return
      busy = true
      observer?.disconnect()
      item.remove()
      await more(end)
    }
    button.addEventListener('click', event => { event.stopPropagation(); void next() })
    const observer = typeof IntersectionObserver === 'function'
      ? new IntersectionObserver(seen => { if (seen.some(entry => entry.isIntersecting)) void next() })
      : null
    list.append(item)
    observer?.observe(item)
  }
  await more(0)
}

/**
 * Make the notes tree (the files explorer of the notes interface) render each folder
 * by chunks. The sort order of the explorer is kept: it is read by running its own
 * folder rendering with placeholder rows.
 */
export function chunkExplorer(Explorer) {
  const proto = Explorer?.prototype
  if (!proto || typeof proto.renderDir !== 'function' || typeof proto.renderEntry !== 'function' || proto.renderDir.ardoisixChunked) return false
  const original = proto.renderDir
  const renderDir = async function (path) {
    const order = []
    const probe = Object.create(this, {renderEntry: {value: async entry => { order.push(entry); return document.createComment('') }}})
    const list = await original.call(probe, path)
    for (const node of [...list.childNodes]) if (node.nodeType === Node.COMMENT_NODE) node.remove()
    // Keep the selected note (or the folder holding it) within the first chunk.
    const selected = typeof this.selected === 'string' ? this.selected : ''
    const wanted = selected ? order.findIndex(entry => entry.path === selected || selected.startsWith(`${entry.path}/`)) : -1
    await appendByChunks(list, order, entry => this.renderEntry(entry), {first: wanted + 1, rendered: () => this.paint?.()})
    return list
  }
  renderDir.ardoisixChunked = true
  proto.renderDir = renderDir
  return true
}
