// SPDX-License-Identifier: AGPL-3.0-or-later
import {mountDock} from './ardoisix-dock.mjs'
import {PHONE_QUERY} from './ardoisix-phone-model.mjs'
import {sideOf} from './ardoisix-dock-model.mjs'

/** One document per unlocked notebook. Only the arrangement of panels lives here. */
export function mountBrowserDock(panel) {
  const notebook = document.getElementById('notebook')
  const sources = [['library','Bibliothèque',notebook.querySelector('.library')], ...panel.dockPanels]
  for (const [, , node] of panel.dockPanels) node.classList.add('ardoisix-shared-right-panel')
  // A panel may first sit behind another one, as a tab of its group: the outline behind the
  // incoming links, as on the desktop (WEB-022), the graphs behind them too, where the desktop
  // puts its later panels (WEB-023), and the properties behind the tags (WEB-019).
  const TABS = {outline:'backlinks',graph:'backlinks','graph-global':'backlinks',properties:'tags'}
  const group = (id,ids) => ({panels:[id,...ids.filter(other=>TABS[other]===id)],active:id,size:id==='calendar' ? 220 : 100})
  const side = (width,ids) => ({open:true,width,columns:[{size:100,groups:ids.filter(id=>!ids.includes(TABS[id])).map(id=>group(id,ids))}]})
  const layout = {left:side(270,['library']),right:side(290,panel.dockPanels.map(([id])=>id))}
  // On small screens the host's three navigation buttons choose a full-width side.
  const dock = mountDock({layout,sources,save(){},narrow:()=>false})
  panel.element.remove()

  const chooser = document.createElement('details')
  chooser.className = 'browser-panel-picker'
  const summary = document.createElement('summary')
  summary.textContent = 'Panneaux'
  summary.setAttribute('aria-label','Panneaux')
  chooser.append(summary)
  function showPanel(id) {
    dock.show(id)
    const side = sideOf(dock.layout(),id)
    const area = side === 'left' ? 'library' : 'context'
    const nav = document.getElementById('mobile-areas')
    if (matchMedia('(max-width:800px)').matches) nav.querySelector(`[data-area="${area}"]`).click()
  }
  for (const {id,label} of dock.panels()) {
    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = label
    button.onclick = () => {chooser.open=false;showPanel(id)}
    chooser.append(button)
  }
  const reset = document.createElement('button')
  reset.textContent = 'Rétablir la disposition'
  reset.onclick = () => {chooser.open=false;dock.restore(layout);summary.focus()}
  chooser.append(reset)
  chooser.onkeydown = event => {
    if (event.key === 'Escape') {chooser.open=false;summary.focus()}
  }
  notebook.querySelector('.deskbar').append(chooser)
  const phone=matchMedia(PHONE_QUERY)
  const areaFor=side=>side==='left' ? 'library' : 'context'
  return {...dock,
    layout() {
      const current=dock.layout()
      if (!phone.matches) return current
      return Object.fromEntries(['left','right'].map(side=>[side,{...current[side],open:notebook.dataset.mobileArea===areaFor(side)}]))
    },
    setOpen(side,open) {
      if (!phone.matches) return dock.setOpen(side,open)
      if (open) dock.setOpen(side,true)
      notebook.querySelector('#mobile-areas [data-area="'+(open ? areaFor(side) : 'editor')+'"]').click()
    },
    showPanel,
    dispose(){chooser.remove();dock.dispose()}}
}
