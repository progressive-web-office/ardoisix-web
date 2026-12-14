// SPDX-FileCopyrightText: 2026 Progressive Web Office contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

const node = (tag, text) => {
  const result = document.createElement(tag)
  if (text !== undefined) result.textContent = text
  return result
}
function button(label, action) {
  const b = node('button',label)
  b.type = 'button'
  b.onclick = action
  return b
}
export function validWikiTarget(value) {
  return typeof value === 'string' && !!value.trim() && !/[\[\]|\r\n\u0000]/.test(value)
}

/** A single dialog owns inspect, edit, copy fallback and error states for one note pane. */
export function mountWikiPanel({inspectWiki,activateWiki,previewWiki},renderPreview) {
  const dialog = node('dialog')
  dialog.className = 'wiki-panel'
  dialog.setAttribute('aria-label','Lien vers une note')
  const heading = node('h2','Lien vers une note')
  const targetText = node('p')
  const feedback = node('p')
  feedback.className = 'wiki-panel-feedback'
  feedback.setAttribute('role','status')
  const preview = node('div')
  preview.className='wiki-panel-preview'
  const actions = node('div')
  actions.className = 'wiki-panel-actions'
  const detail = node('div')
  const cancel = button('Annuler', ()=>close(true))
  dialog.append(heading,targetText,preview,feedback,actions,detail,cancel)
  let active, generation=0, busy=false, destroyed=false

  function place() {
    const anchor=active?.anchor
    if (!dialog.open || !anchor?.isConnected || matchMedia('(pointer: coarse)').matches) {
      for (const prop of ['inset','margin','position']) dialog.style.removeProperty(prop)
      return
    }
    const rect=anchor.getBoundingClientRect(), gap=6
    const width=document.documentElement.clientWidth, height=document.documentElement.clientHeight
    const left=Math.max(gap,Math.min(rect.left,width-dialog.offsetWidth-gap))
    const y=rect.bottom+gap+dialog.offsetHeight<=height ? rect.bottom+gap : rect.top-dialog.offsetHeight-gap
    const top=Math.max(gap,Math.min(y,height-dialog.offsetHeight-gap))
    dialog.style.position='fixed'
    dialog.style.margin='0'
    dialog.style.inset=`${top}px auto auto ${left}px`
  }
  const resize=new ResizeObserver(place)

  function close(focus=false) {
    ++generation
    resize.disconnect()
    window.removeEventListener('resize', place)
    const saved = active
    active = undefined
    busy = false
    if (dialog.open) dialog.close()
    dialog.remove()
    preview.replaceChildren()
    detail.replaceChildren()
    actions.replaceChildren()
    targetText.textContent = feedback.textContent = ''
    if (focus && saved) {
      if (saved.restoreFocus) saved.restoreFocus()
      else if (saved.anchor?.isConnected) saved.anchor.focus()
    }
  }
  dialog.addEventListener('cancel', event=>{
    event.preventDefault()
    if (!busy) close(true)
  })

  async function open(spec) {
    if (destroyed || !spec.href?.startsWith('wiki:')) return
    if (active && dialog.open) return
    const mine=++generation
    active=spec
    const valid=()=>!destroyed && mine===generation && dialog.open
    const address=spec.href.slice(5).replace(/^!/,'')
    targetText.textContent=address
    feedback.textContent='Vérification de la cible…'
    preview.replaceChildren()
    detail.replaceChildren()
    actions.replaceChildren()
    cancel.disabled=false
    document.body.append(dialog)
    dialog.showModal()
    resize.observe(dialog)
    window.addEventListener('resize',place)
    place()

    async function perform(task, fallback, restore=false) {
      if (!valid() || busy) return
      busy=true
      cancel.disabled=true
      const controls=[...dialog.querySelectorAll('button:not(:disabled), input:not(:disabled)')]
      for(const control of controls) control.disabled=true
      try {
        const result=await task()
        if (!valid()) return
        if (result?.ok) { close(restore); return }
        feedback.textContent=result?.message || fallback
      } catch {
        if (valid()) feedback.textContent=fallback
      } finally {
        if (valid()) {
          busy=false
          cancel.disabled=false
          for(const control of controls) control.disabled=false
        }
      }
    }

    async function copy() {
      if (!valid() || busy) return
      try {
        if (typeof navigator.clipboard?.writeText === 'function') {
          await navigator.clipboard.writeText(address)
          if (valid()) feedback.textContent='Adresse copiée.'
          return
        }
      } catch { /* The same panel offers native copy in a sandbox. */ }
      if (!valid()) return
      const label=node('label','Adresse à copier')
      const input=node('input')
      input.className='wiki-panel-address'
      input.readOnly=true
      input.value=address
      label.append(input)
      detail.replaceChildren(label)
      feedback.textContent='Utilisez Ctrl+C ou ⌘C pour copier. Sur écran tactile, choisissez Copier dans le menu du texte sélectionné.'
      input.focus()
      input.select()
    }
    function editAddress() {
      if (!valid() || busy) return
      const label=node('label','Cible du lien')
      const input=node('input')
      input.value=address
      input.spellcheck=false
      input.autocomplete='off'
      label.append(input)
      const apply=button('Appliquer',()=>{
        const target=input.value.trim()
        if (!validWikiTarget(target)) {
          feedback.textContent='Saisissez un nom de note ou une ancre sans crochets ni barre verticale.'
          input.focus()
          return
        }
        void perform(()=>spec.edit(target),'Modification du lien impossible.',true)
      })
      input.addEventListener('keydown',e=>{
        if(e.key==='Enter' && !e.isComposing){e.preventDefault();apply.click()}
      })
      const fields=node('div')
      fields.className='wiki-panel-edit'
      fields.append(label,apply)
      detail.replaceChildren(fields)
      feedback.textContent=''
      input.focus()
      input.select()
    }

    let result
    try { result=spec.inspection ?? await inspectWiki(spec.href) } catch { result={kind:'unavailable'} }
    if (!valid()) return
    const primary=result?.kind==='existing' ? 'Ouvrir la note' : result?.kind==='missing' ? 'Créer la note' : null
    if (primary) {
      actions.append(button(primary,()=>void perform(
        ()=>activateWiki(spec.href,result.kind),
        result.kind==='missing' ? 'Création de la note refusée.' : 'Ouverture refusée.',
      )))
      feedback.textContent=result.kind==='missing' ? 'Note à créer' : 'Note existante'
      if (result.path) targetText.textContent=result.path
    } else feedback.textContent='Cette cible est indisponible.'
    if(spec.edit) actions.append(button('Modifier',editAddress))
    actions.append(button('Copier l’adresse',()=>void copy()))
    if(spec.unlink) actions.append(button('Retirer le lien',()=>void perform(spec.unlink,'Retrait du lien impossible.',true)))
    if (result?.kind==='existing' && previewWiki && renderPreview) {
      void (async()=>{
        try {
          const info=await previewWiki(spec.href)
          if (!valid()) return
          const body=renderPreview(info)
          if (body) {preview.replaceChildren(body);place()}
        } catch { /* An unreadable target has no preview. */ }
      })()
    }
    if (spec.initialMessage) feedback.textContent=spec.initialMessage
    if (document.activeElement===cancel) actions.querySelector('button')?.focus()
    place()
  }

  return {open,close,busy:()=>busy,destroy(){destroyed=true;close()}}
}

/** Use the actual ProseMirror link marks, including separately styled text in one link. */
export function wikiRanges(view, href) {
  const ranges=[]
  view.state.doc.descendants((child,pos)=>{
    if (!child.isInline) return
    const mark=view.state.schema.marks.link.isInSet(child.marks)
    if(mark?.attrs.href!==href) return
    const last=ranges.at(-1), to=pos+child.nodeSize
    if(last && last.to===pos && last.mark.eq(mark)) last.to=to
    else ranges.push({from:pos,to,mark})
  })
  return ranges
}

export function changeWikiMark(view, {href,occurrence,label}, change) {
  if (!view || view.isDestroyed || !view.editable || !href?.startsWith('wiki:')) return {ok:false,message:'Lien indisponible.'}
  const range=wikiRanges(view,href)[occurrence]
  if (!range || (label !== undefined && view.state.doc.textBetween(range.from,range.to)!==label))
    return {ok:false,message:'Le lien a changé.'}
  let tr=view.state.tr
  if (change.kind==='edit' && validWikiTarget(change.target)) {
    const target=change.target.trim(), prefix=href.startsWith('wiki:!') ? 'wiki:!' : 'wiki:'
    if (href===prefix+target) return {ok:true}
    const mark=range.mark.type.create({...range.mark.attrs,href:prefix+target})
    tr=tr.removeMark(range.from,range.to,range.mark).addMark(range.from,range.to,mark)
  } else if (change.kind==='unlink') tr=tr.removeMark(range.from,range.to,range.mark)
  else return {ok:false,message:'Cible de lien invalide.'}
  view.dispatch(tr)
  return {ok:true}
}
