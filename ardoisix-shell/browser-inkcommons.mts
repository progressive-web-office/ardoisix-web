// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// WEB-017: linked InkML drawings of a browser vault shown by the shared InkCommons preview.
import {mountInkCommonsPreview, type InkPreview, type InkPreviewSettings} from './ardoisix-inkcommons.mjs'

/** Translates a French text of the interface, filling `{0}`… with `values`. */
export type Translate = (text: string, values?: unknown[]) => string
/** What a reading of the drawing file gives: its source and the revision read. */
export interface DrawingRead {kind: string, noteId?: string, source?: string, revision?: unknown}
/** The vault of the browser notebook, as far as drawings need it. */
export interface DrawingVault {
  read(id: string): Promise<DrawingRead>
  /** Present when the vault can delete a drawing file against the revision read. */
  deleteDrawingFile?: unknown
}
/** The shared shell of the notebook, as far as drawings need it. */
export interface DrawingShell {
  current?(): string | null
  run(action: 'delete', path: string, args: {noteId: string, baseRevision: unknown}): Promise<{ok?: boolean}>
}
export interface BrowserInkDeps {
  format(source: string): string
  vault: DrawingVault
  shell(): DrawingShell
  /** Whether this document is still the one shown: messages of an earlier one are dropped. */
  active(): boolean
  say(text: string): void
  translate: Translate
  /** Asks before the file `name` is deleted; true when the user agrees. */
  confirm(name: string): Promise<boolean>
  copy(text: string): Promise<void>
  /** Called with the path of a deleted drawing, to empty the other previews of it. */
  deleted(path: string, kept: Element): void
  mount?: (settings: InkPreviewSettings) => Promise<InkPreview | null>
}
/** One link to a drawing, as the notebook found it in a note. */
export interface DrawingLink {
  holder: HTMLElement
  path: string
  href: string
  id: string
  read: DrawingRead
  /** Takes the link out of the note, in the visual editor only. */
  remove?: () => {ok?: boolean} | null | undefined
  /** Whether the link, the document and the file are still the ones read. */
  valid(): boolean
  open(): unknown
  /** Opens the drawing's own editor. */
  edit(): unknown
}

/** The deletion question as a dialog of the page: there is no native dialog in a browser. */
export function askDelete(translate: Translate, document: Document = globalThis.document): (name: string) => Promise<boolean> {
  return name => new Promise(resolve => {
    const dialog = document.createElement('dialog')
    dialog.className = 'ardoisix-inkcommons-confirm'
    dialog.setAttribute('aria-label', translate('Supprimer le fichier'))
    const text = document.createElement('p')
    text.textContent = translate('Supprimer définitivement « {0} » du coffre ? Le lien sera retiré de cette note ; les liens des autres notes seront conservés.', [name])
    const actions = document.createElement('div')
    actions.className = 'dialog-actions'
    const answer = (value: boolean) => () => { dialog.close(); dialog.remove(); resolve(value) }
    const cancel = Object.assign(document.createElement('button'), {type: 'button', textContent: translate('Annuler')})
    const agree = Object.assign(document.createElement('button'), {type: 'button', textContent: translate('Supprimer le fichier'), className: 'primary danger'})
    cancel.addEventListener('click', answer(false))
    agree.addEventListener('click', answer(true))
    dialog.addEventListener('cancel', event => { event.preventDefault(); answer(false)() })
    actions.append(cancel, agree)
    dialog.append(text, actions)
    document.body.append(dialog)
    dialog.showModal()
    cancel.focus()
  })
}

/**
 * Shows linked InkML drawings with the InkCommons plugin, as the desktop application does. The
 * plugin may not save over the file here, so its edit button opens the drawing's own editor.
 * Each call answers false when the plugin cannot show the drawing, to show the other preview.
 */
export function createBrowserInkCommons({format, vault, shell, active, say, translate, confirm, copy, deleted,
  mount = mountInkCommonsPreview}: BrowserInkDeps): (link: DrawingLink) => Promise<boolean> {
  return async ({holder, path, href, id, read, remove, valid, open, edit}) => {
    const current = async (): Promise<DrawingRead | null> => {
      if (!valid()) return null
      const now = await vault.read(id)
      return now.kind === 'opened' && now.noteId === id ? now : null
    }
    const ready = (now: DrawingRead) => ({kind: 'ready', path, source: now.source ?? '', generation: String(now.revision)})
    const linked = {
      isCurrent: async (given: {generation: unknown}) => String((await current())?.revision) === given?.generation,
      load: async () => { const now = await current(); return now ? ready(now) : {kind: 'refused'} },
      replace: async () => ({kind: 'refused'}),
    }
    const deleteFile = typeof vault.deleteDrawingFile === 'function' && remove ? async (): Promise<string> => {
      const now = await current()
      if (!now || !await confirm(path.split('/').at(-1) ?? path)) return 'cancelled'
      const result = await shell().run('delete', path, {noteId: id, baseRevision: now.revision})
      if (!result.ok) { say(translate('Impossible de supprimer le fichier.')); return 'failed' }
      deleted(path, holder)
      return 'deleted'
    } : undefined
    const actions = [{label: 'Ouvrir', run: open}, {label: 'Copier l’adresse', run: async () => {
      try { await copy(href) } catch { say(translate('Action refusée.')) }
    }}]
    const mounted = await mount({holder, loaded: ready(read), target: href, notePath: shell().current?.() ?? '', linked,
      format, canReplace: false, edit: async () => ({status: 'cancelled'}), remove, deleteFile,
      say: text => { if (active()) say(text) }, translate, readOnly: false, actions,
      otherEdit: {label: 'Modifier le tracé', run: edit}})
    return mounted !== null
  }
}
