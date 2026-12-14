// SPDX-FileCopyrightText: 2026 Progressive Web Office contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Adapted from the notebook prototype's notes-tabs.js. Each host owns its drafts.
export function mountNoteTabs(strip, {select, close}) {
  const entries = new Map()
  function add(id, title, panelId) {
    const group = document.createElement('div')
    group.className = 'note-tab-group'
    group.setAttribute('role','presentation')
    const tab = document.createElement('button')
    tab.type = 'button'
    tab.setAttribute('role','tab')
    tab.setAttribute('aria-controls',panelId)
    tab.id = panelId + '-tab'
    tab.textContent = title
    tab.title = title
    tab.onclick = () => select(id)
    tab.onkeydown = event => {
      if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
      const ids = [...entries.keys()]
      const index = ids.indexOf(id)
      let next
      switch (event.key) {
        case 'ArrowLeft': next = (index + ids.length - 1) % ids.length; break
        case 'ArrowRight': next = (index + 1) % ids.length; break
        case 'Home': next = 0; break
        case 'End': next = ids.length - 1; break
        case 'Delete': event.preventDefault(); close(id); return
        default: return
      }
      event.preventDefault()
      select(ids[next])
      entries.get(ids[next]).tab.focus()
    }
    const remove = document.createElement('button')
    remove.type = 'button'
    remove.className = 'aw-tab-close'
    remove.textContent = '×'
    remove.setAttribute('aria-label','Fermer ' + title)
    remove.tabIndex = -1
    remove.onclick = () => close(id)
    group.append(tab,remove)
    strip.append(group)
    entries.set(id,{group,tab})
  }
  return {
    add,
    remove(id) { entries.get(id).group.remove(); entries.delete(id) },
    select(id) {
      for (const [key,{tab}] of entries) {
        tab.setAttribute('aria-selected',String(key === id))
        tab.tabIndex = key === id ? 0 : -1
      }
      entries.get(id)?.tab.scrollIntoView({block:'nearest',inline:'nearest'})
    },
    changed(id, dirty) {
      const entry = entries.get(id)
      if (!entry) return
      entry.group.classList.toggle('aw-dirty',dirty)
      entry.tab.setAttribute('aria-description',dirty ? 'Modifications non enregistrées' : '')
    }
  }
}
