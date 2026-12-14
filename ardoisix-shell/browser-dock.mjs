// SPDX-License-Identifier: AGPL-3.0-or-later
import {mountDock} from './ardoisix-dock.mjs'
import {sideOf} from './ardoisix-dock-model.mjs'

/** One document per unlocked notebook. Only the arrangement of panels lives here. */
export function mountBrowserDock(panel) {
  const notebook = document.getElementById('notebook')
  const sources = [['library','Bibliothèque',notebook.querySelector('.library')], ...panel.dockPanels]
  for (const [, , node] of panel.dockPanels) node.classList.add('ardoisix-shared-right-panel')
  const group = id => ({panels:[id],active:id,size:id==='calendar' ? 220 : 100})
  const side = (width,ids) => ({open:true,width,columns:[{size:100,groups:ids.map(group)}]})
  const layout = {left:side(270,['library']),right:side(290,panel.dockPanels.map(([id])=>id))}
  // On small screens the host's three navigation buttons choose a full-width side.
  const dock = mountDock({layout,sources,save(){},narrow:()=>false})
  panel.element.remove()

  const chooser = document.createElement('details')
  chooser.className = 'browser-panel-picker'
  const summary = document.createElement('summary')
  summary.textContent = 'Panneaux'
  chooser.append(summary)
  function showPanel(id) {
    dock.show(id)
    const side = sideOf(dock.layout(),id)
    const area = side === 'left' ? 'library' : 'context'
    const nav = document.getElementById('mobile-areas')
    if (getComputedStyle(nav).display !== 'none') nav.querySelector(`[data-area="${area}"]`).click()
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
  return {...dock,dispose(){chooser.remove();dock.dispose()}}
}
