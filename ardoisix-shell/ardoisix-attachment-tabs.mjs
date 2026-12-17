// SPDX-FileCopyrightText: 2026 Sébastien Celles and Progressive Web Office contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

// Both workbenches supply the same notebook entries, navigation lock and draft session.
// The caller owns a new pane until open succeeds. An existing tab keeps its original pane.
export function createAttachmentNavigation({entries, group, busy, navigating, session, save, show}) {
  const key = path => 'attachment:' + path
  const byPath = path => entries.get(key(path))
  async function activate(entry, candidate, valid) {
    if (busy() || !valid() || !entry.pane.alive()) return false
    navigating(true)
    try {
      if (session()?.state().dirty && !await save()) return false
      if (session()?.state().dirty || session()?.state().pending || !valid() || !entry.pane.alive()) return false
      const fresh = !entries.has(entry.id)
      if (fresh) entries.set(entry.id, entry)
      try {
        await show(entry)
      } catch (error) {
        if (fresh) entries.delete(entry.id)
        throw error
      }
      if (candidate && candidate !== entry.pane) candidate.destroy()
      return true
    } finally { navigating(false) }
  }
  return {
    byPath,
    select: (entry, valid) => activate(entry, null, valid),
    open(path, pane, valid = () => true) {
      if (!pane.alive()) return false
      const id = key(path)
      const existing = byPath(path)
      if (existing && !existing.attachment) return false
      const entry = existing ?? {id, path, group: group(), mode: 'reading', pinned: false, attachment: true, pane,
        session: {state: () => ({noteId:id, dirty:false, pending:false}), save: async () => ({kind:'clean'}), close() {}}}
      return activate(entry, pane, valid)
    }
  }
}

// A media pane is read-only. Clear note-only views before returning focus to the tab.
export function showAttachmentEntry(entry, {split, pathLabel, backlinks, explorer, plugins, refresh, say}) {
  split.reset()
  pathLabel.textContent = entry.path.split('/').join('  /  ')
  backlinks.replaceChildren()
  explorer.setCurrent(undefined)
  void plugins.select(undefined)
  refresh()
  say('Pièce jointe ouverte')
}
