// SPDX-FileCopyrightText: 2026 Progressive Web Office contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import {createNotePane} from './note-pane.js'

export function mountReadingSplit({modules, activePath, draft, tabDraft, read, resolve, inspectWiki, previewWiki, changeWikiInEditor, say}) {
  const panel = document.getElementById('reading-side')
  const view = document.getElementById('reader-view')
  const toggle = document.getElementById('split-reading')
  const follow = document.getElementById('reader-follow')
  let reader, path, pinned = false, timer, request = 0

  function display(next, source) {
    if (reader && path === next) return reader.updateReading(source)
    reader?.destroy()
    path = next
    reader = createNotePane(source,modules,{
      changed() {}, statusChanged() {}, fileName:()=>next, choose:async()=>null, notify:say,
      inspectWiki:href=>inspectWiki(href,next),
      previewWiki:previewWiki ? href=>previewWiki(href,next) : undefined,
      activateWiki:(href,kind)=>openLink(href,kind),
      changeWikiFromReader:(locator,change)=>changeWikiInEditor(next,locator,change),
      openLink:href=>{ void openLink(href); return true },
    })
    view.replaceChildren(reader.element)
    reader.setMode('reading')
  }

  function sync() {
    clearTimeout(timer)
    if (panel.hidden || !activePath() || (pinned && path !== activePath())) return
    display(activePath(),draft())
  }

  async function openLink(href,expected) {
    const mine = ++request
    try {
      const target = await resolve(href,path,expected)
      if (mine !== request || panel.hidden || !target) return {ok:false,message:'Lien indisponible.'}
      return await show(target.id,target.anchor,mine)
    } catch (error) {
      const message = error?.message==='create-refused' ? 'Création de la note refusée.'
        : error?.message==='unavailable' ? 'Note introuvable ou inaccessible.' : 'Ouverture du lien impossible.'
      if (mine===request) say(message)
      return {ok:false,message}
    }
  }

  async function show(id,anchor='',mine=++request) {
    // Check access even for a draft already on screen before showing a second copy.
    const acknowledged=await read(id)
    if (mine!==request || acknowledged===undefined) return {ok:false,message:'Ouverture refusée.'}
    const source=tabDraft(id) ?? acknowledged
    panel.hidden=false
    toggle.setAttribute('aria-pressed','true')
    pinned=id!==activePath()
    follow.hidden=!pinned
    display(id,source)
    if (anchor) reader.find(anchor)
    return {ok:true}
  }

  view.addEventListener('click',event=>{
    const link = event.target.closest('a[href]')
    if (link && !link.matches('[href^="wiki:"]')) {
      event.preventDefault()
      void openLink(link.getAttribute('href'))
    }
  })
  function close() {
    ++request
    clearTimeout(timer)
    reader?.destroy()
    reader = path = undefined
    follow.hidden = panel.hidden = true
    pinned = false
    toggle.setAttribute('aria-pressed','false')
    toggle.focus()
  }
  toggle.onclick = () => {
    if (!panel.hidden) return close()
    panel.hidden = false
    toggle.setAttribute('aria-pressed','true')
    sync()
  }
  document.getElementById('reader-close').onclick = close
  follow.onclick = () => { ++request; pinned = false; follow.hidden = true; sync() }

  return {
    show,
    async catalogChanged(oldPath,newPath) {
      ++request
      if (panel.hidden || path!==oldPath) return
      if (newPath && (await show(newPath)).ok) return
      close()
    },
    reset() {if (!panel.hidden) close();toggle.disabled=true},
    noteOpened() { ++request; toggle.disabled = false; sync() },
    draftChanged() {
      if (panel.hidden || path !== activePath()) return
      clearTimeout(timer)
      timer = setTimeout(sync,150)
    },
    pause() { clearTimeout(timer) },
  }
}
