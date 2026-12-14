// SPDX-FileCopyrightText: 2026 Progressive Web Office contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

const commands = [
  ['open','Ouvrir'], ['right','Ouvrir à droite'], ['duplicate','Dupliquer'],
  ['rename','Renommer'], ['delete','Supprimer'], ['copy','Copier le chemin'],
]
const fileSelector = '.fs-entry.fs-file[data-path]'
const triggerClass = 'tree-note-actions-trigger'
const basename = path => path.split('/').at(-1)
const isNote = row => row?.matches(fileSelector) && /\.(?:md|markdown)$/i.test(row.dataset.path)

function make(tag, text, className) {
  const node=document.createElement(tag)
  if (text !== undefined) node.textContent=text
  if (className) node.className=className
  return node
}
function button(label, action) {
  const result=make('button',label)
  result.type='button'
  result.onclick=action
  return result
}

/** Decorate file rows after each tree refresh without changing the existing row buttons. */
export function mountTreeActions(tree, {inspect,run}) {
  const dialog=make('dialog',undefined,'tree-note-actions')
  dialog.setAttribute('aria-label','Actions de la note')
  const heading=make('h2','Actions de la note')
  const pathLabel=make('p',undefined,'tree-action-path')
  const feedback=make('p',undefined,'tree-action-feedback')
  feedback.setAttribute('role','status')
  const choices=make('div',undefined,'tree-action-choices')
  const details=make('div',undefined,'tree-action-details')
  const cancel=button('Annuler',()=>close(true))
  dialog.append(heading,pathLabel,feedback,choices,details,cancel)
  let current, version=0, busy=false, destroyed=false

  function rows() {return [...tree.querySelectorAll(fileSelector)].filter(isNote)}
  function showTrigger(row) {
    if (!isNote(row) || row.nextElementSibling?.classList.contains(triggerClass)) return
    const path=row.dataset.path
    const more=make('button','…',triggerClass)
    more.type='button'
    more.title='Actions pour '+path
    more.setAttribute('aria-label','Actions pour '+basename(path))
    more.setAttribute('aria-haspopup','dialog')
    row.parentElement.classList.add('tree-note-actions-row')
    row.after(more)
  }
  function decorate(root) {
    if (root.nodeType!==1) return
    if (root.matches(fileSelector)) showTrigger(root)
    root.querySelectorAll(fileSelector).forEach(showTrigger)
  }
  const observer=new MutationObserver(records=>{
    for(const record of records) for(const node of record.addedNodes) decorate(node)
  })
  decorate(tree)
  observer.observe(tree,{subtree:true,childList:true})

  function restore(s, focusPath) {
    if ((!focusPath || focusPath===s.path) && s.origin.isConnected) {s.origin.focus();return}
    const files=rows(), row=files.find(r=>r.dataset.path===(focusPath ?? s.path)) ?? files[Math.min(s.index,files.length-1)]
    const next=s.more && row?.nextElementSibling?.classList.contains(triggerClass) ? row.nextElementSibling : row
    const target=next ?? tree.querySelector('.fs-root, .fs-directory')
    target?.focus()
  }
  function close(focus=false,focusPath) {
    ++version
    const s=current
    current=undefined
    busy=false
    if (dialog.open) dialog.close()
    dialog.remove()
    choices.replaceChildren()
    details.replaceChildren()
    feedback.textContent=pathLabel.textContent=''
    if (focus && s) restore(s,focusPath)
  }
  function place() {
    if (!dialog.open || matchMedia('(pointer:coarse)').matches) {
      dialog.style.removeProperty('inset')
      return
    }
    const rect=current?.origin.getBoundingClientRect()
    if (!rect) return
    const gap=6
    const x=current.point?.x ?? rect.left, y=current.point?.y ?? rect.bottom
    const width=document.documentElement.clientWidth, height=document.documentElement.clientHeight
    const left=Math.max(gap,Math.min(x,width-dialog.offsetWidth-gap))
    const top=Math.max(gap,Math.min(y,height-dialog.offsetHeight-gap))
    dialog.style.inset=`${top}px auto auto ${left}px`
  }
  const resize=new ResizeObserver(place)
  resize.observe(dialog)
  window.addEventListener('resize',place)
  dialog.addEventListener('cancel',e=>{e.preventDefault();if(!busy)close(true)})
  dialog.addEventListener('keydown',e=>{
    if (busy || e.isComposing || choices.hidden || e.target.closest('input,textarea')) return
    const actions=[...choices.querySelectorAll('button:not(:disabled)')]
    if (!actions.length) return
    const index=actions.indexOf(document.activeElement)
    let target
    switch(e.key) {
      case 'Home': target=0; break
      case 'End': target=actions.length-1; break
      case 'ArrowDown': target=(index+1)%actions.length; break
      case 'ArrowUp': target=index<=0 ? actions.length-1 : index-1; break
      default: return
    }
    e.preventDefault()
    actions[target].focus()
  })

  async function open(row,origin,point) {
    if (destroyed || dialog.open || !isNote(row)) return
    const path=row.dataset.path, mine=++version
    current={path,origin,point,index:rows().indexOf(row),more:origin.classList.contains(triggerClass)}
    const active=()=>!destroyed && mine===version && dialog.open
    pathLabel.textContent=path
    feedback.textContent='Vérification des actions disponibles…'
    choices.hidden=false
    details.replaceChildren()
    choices.replaceChildren()
    cancel.disabled=false
    document.body.append(dialog)
    dialog.showModal()
    place()
    let info
    try {info=await inspect(path)} catch { /* Show a bounded failure below. */ }
    if (!active()) return
    if (!info?.ok || !Array.isArray(info.actions)) {
      feedback.textContent=info?.message || 'Actions indisponibles pour cette note.'
      return
    }

    async function perform(action,value) {
      if (!active() || busy || !info.actions.includes(action)) return
      busy=true
      cancel.disabled=true
      const controls=[...choices.querySelectorAll('button'),...details.querySelectorAll('button,input')]
      for(const control of controls) control.disabled=true
      let result
      try {result=await run(action,path,info.token,value)} catch { /* Keep the same dialog on refusal. */ }
      if (!active()) return
      busy=false
      cancel.disabled=false
      for(const control of controls) control.disabled=false
      if (!result?.ok) {
        feedback.textContent=result?.message || 'Cette action a été refusée.'
        return
      }
      if (action==='copy') {
        // The notebook runs in an opaque sandbox with clipboard-write denied.
        // Expose the authorized path for the user's native copy action.
        const label=make('label','Chemin à copier')
        const input=make('input')
        input.readOnly=true
        input.value=path
        label.append(input)
        choices.hidden=true
        details.replaceChildren(label)
        feedback.textContent='Utilisez Ctrl+C ou ⌘C, ou choisissez Copier dans le menu du texte sélectionné.'
        input.focus()
        input.select()
        place()
        return
      }
      close(true,result.focusPath)
    }

    function choose(action) {
      if (busy || !active()) return
      feedback.textContent=''
      if (action==='rename') {
        const label=make('label','Nouveau nom')
        const input=make('input')
        input.value=basename(path).replace(/\.(?:md|markdown)$/i,'')
        input.autocomplete='off'
        label.append(input)
        const apply=button('Confirmer le renommage',()=>{
          const name=input.value.trim()
          if (!name) {feedback.textContent='Saisissez un nom.';input.focus();return}
          void perform('rename',name)
        })
        input.onkeydown=e=>{
          if(e.key==='Enter'&&!e.isComposing){e.preventDefault();apply.click()}
        }
        choices.hidden=true
        details.replaceChildren(label,apply)
        input.focus()
        input.select()
      } else if (action==='delete') {
        choices.hidden=true
        details.replaceChildren(make('p',`Supprimer « ${path} » du carnet ?`),
          button('Confirmer la suppression',()=>void perform('delete')))
        cancel.focus()
      } else {
        void perform(action)
      }
      place()
    }
    for (const [action,label] of commands) {
      if (info.actions.includes(action)) choices.append(button(label,()=>choose(action)))
    }
    feedback.textContent=choices.childElementCount ? '' : 'Aucune action disponible.'
    choices.querySelector('button')?.focus()
    place()
  }

  function identify(target) {
    const more=target.closest?.('.'+triggerClass)
    const row=more?.previousElementSibling ?? target.closest?.(fileSelector)
    return isNote(row) ? {row,origin:more ?? row} : null
  }
  function intercept(e) {e.preventDefault();e.stopImmediatePropagation()}
  function click(e) {
    if (!e.target.closest?.('.'+triggerClass)) return
    const entry=identify(e.target)
    if (entry) {intercept(e);void open(entry.row,entry.origin)}
  }
  function menu(e) {
    // Suppress the file explorer's generic file/directory menu in this notebook.
    if (!e.target.closest?.('.fs-tree')) return
    intercept(e)
    const entry=identify(e.target)
    if (entry) void open(entry.row,entry.origin,e.clientX||e.clientY ? {x:e.clientX,y:e.clientY} : undefined)
  }
  function key(e) {
    if (e.key!=='ContextMenu' && !(e.key==='F10'&&e.shiftKey)) return
    if (!e.target.closest?.('.fs-tree')) return
    intercept(e)
    const entry=identify(e.target)
    if (entry) void open(entry.row,entry.origin)
  }
  tree.addEventListener('click',click,true)
  tree.addEventListener('contextmenu',menu,true)
  tree.addEventListener('keydown',key,true)
  return {destroy() {
    destroyed=true
    observer.disconnect()
    resize.disconnect()
    window.removeEventListener('resize',place)
    tree.removeEventListener('click',click,true)
    tree.removeEventListener('contextmenu',menu,true)
    tree.removeEventListener('keydown',key,true)
    close()
    for(const b of tree.querySelectorAll('.'+triggerClass)) {
      b.parentElement.classList.remove('tree-note-actions-row')
      b.remove()
    }
  }}
}
