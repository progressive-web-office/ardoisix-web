// SPDX-FileCopyrightText: 2026 Progressive Web Office contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** Each note has one editor node. Docking moves that same node between panes. */
export function createDockLayout(primaryTabs,primaryView,activate) {
  const toolbar=primaryTabs.nextElementSibling
  const grid=document.createElement('div')
  grid.className='dock-layout'
  primaryView.before(grid)
  const groups={}
  for (const [id,label] of [['main','Volet principal'],['secondary','Deuxième volet']]) {
    const group=document.createElement('section')
    group.className='dock-group'
    group.setAttribute('aria-label',label)
    const tabs=id==='main' ? primaryTabs : document.createElement('div')
    const view=id==='main' ? primaryView : document.createElement('div')
    if (id==='secondary') {
      view.id='dock-view';tabs.id='dock-tabs'
      group.append(tabs)
    }
    group.append(view)
    grid.append(group)
    groups[id]={group,tabs,view}
    const select=()=>{
      // Only a pane already visible after an authorized open can receive focus.
      const id=view.firstElementChild?.dataset.notePath
      if (id) activate(id)
    }
    view.addEventListener('focusin',select)
    view.addEventListener('pointerdown',select,true)
  }
  groups.secondary.group.hidden=true
  let side='right'
  return {
    groups,
    visible(group) {return groups[group].view.firstElementChild?.dataset.notePath},
    place(entry) {
      const view=groups[entry.group].view
      if (view.firstElementChild!==entry.pane.element) view.replaceChildren(entry.pane.element)
    },
    direction() {return side},
    orient(value) {if (['right','bottom'].includes(value)) side=value},
    refresh(visible,activeGroup) {
      groups.secondary.group.hidden=!visible
      grid.dataset.dock=visible ? side : 'single'
      for (const [id,{group}] of Object.entries(groups)) group.classList.toggle('dock-active',activeGroup===id)
      if (visible && primaryTabs.parentElement!==groups.main.group) groups.main.group.prepend(primaryTabs)
      if (!visible && primaryTabs.parentElement===groups.main.group) toolbar.before(primaryTabs)
    },
  }
}
