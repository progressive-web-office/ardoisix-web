// SPDX-FileCopyrightText: 2026 Progressive Web Office contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Host-neutral adapter for a ProseMirror table. All visible text comes from the host.
export function mountTableControls({view,root,addAfter,labels,closeHistory}) {
  const d=root.ownerDocument, w=d.defaultView
  const owner=new AbortController(), {signal}=owner
  const layer=d.createElement('div')
  layer.className='pwo-table-edges'
  layer.setAttribute('data-pwo-table-controls','')
  root.append(layer)
  const buttons={}
  const line=d.createElement('div')
  line.className='pwo-table-drop'
  const dialog=d.createElement('dialog')
  dialog.className='pwo-table-dialog'
  layer.append(line,dialog)
  let cell,drag,frame,suppressClick=false,hovered=false
  const editable=()=>!view.isDestroyed && view.editable
  function button(key,symbol) {
    const b=d.createElement('button')
    b.type='button';b.className='pwo-table-handle '+key;b.hidden=true
    b.textContent=symbol;b.setAttribute('aria-label',labels[key]);b.title=labels[key]
    layer.append(b);buttons[key]=b
    return b
  }
  function modelAt(td) {
    if (!editable() || !td || !view.dom.contains(td)) return
    const table=td.closest('table'), row=td.parentElement
    if (!table || !row || row.closest('table')!==table) return
    const pos=view.state.doc.resolve(view.posAtDOM(td,0))
    let depth=pos.depth
    while(depth>0 && pos.node(depth).type.spec.tableRole!=='table') depth--
    if (!depth) return
    return {table,node:pos.node(depth),pos:pos.before(depth),row:row.rowIndex,col:td.cellIndex}
  }
  const children=n=>Array.from({length:n.childCount},(_,i)=>n.child(i))
  function regular(m) {
    return m && m.node.childCount===m.table.rows.length && m.node.firstChild?.childCount>0 &&
      children(m.node).every(r=>r.childCount===m.node.firstChild.childCount && children(r).every(
        c=>['cell','header_cell'].includes(c.type.spec.tableRole) && c.attrs.colspan===1 && c.attrs.rowspan===1))
  }
  function current(m) {return editable() && m.table.isConnected && m.pos<view.state.doc.content.size && view.state.doc.nodeAt(m.pos)===m.node}
  function selectIn(tr,m,r,c) {
    let pos=m.pos+2
    for(let i=0;i<r;i++) pos+=m.node.child(i).nodeSize
    for(let i=0;i<c;i++) pos+=m.node.child(r).child(i).nodeSize
    const selection=view.state.selection.constructor.near(tr.doc.resolve(pos+2),1)
    return tr.setSelection(selection)
  }
  function hide() {for(const b of Object.values(buttons)) b.hidden=true}
  function paint() {
    frame=0
    if (!cell?.isConnected || !view.dom.contains(cell) || !editable()) {hide();return}
    const table=cell.closest('table'), t=table.getBoundingClientRect(), c=cell.getBoundingClientRect()
    const clip=(view.dom.closest('.doc-scroll') ?? root).getBoundingClientRect()
    const touch=w.matchMedia('(pointer:coarse)').matches, size=touch?44:23
    const loX=Math.max(0,clip.left),hiX=Math.min(w.innerWidth,clip.right)
    const loY=Math.max(0,clip.top),hiY=Math.min(w.innerHeight,clip.bottom)
    const layerBox=layer.getBoundingClientRect()
    function place(key,x,y) {
      const b=buttons[key]
      b.hidden=x<loX-size || x>hiX+size || y<loY-size || y>hiY+size
      if (b.hidden) return
      b.style.width=size+'px';b.style.height=size+'px'
      b.style.left=(Math.max(loX,Math.min(x-size/2,hiX-size))-layerBox.left)+'px'
      b.style.top=(Math.max(loY,Math.min(y-size/2,hiY-size))-layerBox.top)+'px'
    }
    place('moveRow',t.left-size/2,c.top+c.height/2)
    place('moveColumn',c.left+c.width/2,t.top-size/2)
    place('addRow',t.left+t.width/2,t.bottom+size/2)
    place('addColumn',t.right+size/2,t.top+t.height/2)
    if (!touch) {
      // The centre mark remains clickable along the visible table edge.
      const left=Math.max(t.left,loX),right=Math.min(t.right,hiX)
      const top=Math.max(t.top,loY),bottom=Math.min(t.bottom,hiY)
      if(right>left && t.bottom>=loY && t.bottom<hiY) {
        const b=buttons.addRow;b.hidden=false;b.style.left=(left-layerBox.left)+'px'
        b.style.width=(right-left)+'px'
      }
      if(bottom>top && t.right>=loX && t.right<hiX) {
        const b=buttons.addColumn;b.hidden=false;b.style.top=(top-layerBox.top)+'px'
        b.style.height=(bottom-top)+'px'
      }
    }
  }
  function refresh(){if (!frame) frame=w.requestAnimationFrame(paint)}
  function show(td){if(td && view.dom.contains(td)){cell=td;refresh()}}
  function selectedCell() {
    const selection=d.getSelection(), node=selection?.anchorNode
    return node && (node.nodeType===1?node:node.parentElement)?.closest('td,th')
  }
  function close() {if(dialog.open)dialog.close();dialog.replaceChildren()}
  function modal(title) {
    close()
    dialog.setAttribute('aria-label',title)
    const h=d.createElement('h3');h.textContent=title;dialog.append(h)
  }
  function action(label,fn) {
    const b=d.createElement('button');b.type='button';b.textContent=label;b.onclick=fn
    dialog.append(b);return b
  }
  function message(text,title=text) {
    modal(title)
    if (text!==title) {const p=d.createElement('p');p.setAttribute('role','status');p.textContent=text;dialog.append(p)}
    action(labels.cancel,close)
    dialog.showModal()
  }
  function add(axis) {
    const m=modelAt(cell), title=axis==='row'?labels.addRow:labels.addColumn
    if (!regular(m)) {message(labels.unsupported,title);return}
    const r=axis==='row'?m.node.childCount-1:m.row
    const c=axis==='column'?m.node.firstChild.childCount-1:m.col
    const tr=selectIn(view.state.tr,m,r,c)
    view.dispatch(closeHistory?closeHistory(tr):tr)
    const before=view.state.doc
    if (!addAfter(axis) || view.state.doc===before) {message(labels.failed,title);return}
    view.focus();refresh()
  }
  function blockedHeader(m,from,to) {
    const row=m.node.child(from)
    for (let i=Math.min(from,to);i<=Math.max(from,to);i++)
      if (children(m.node.child(i)).some((c,j)=>c.type!==row.child(j).type)) return true
    return false
  }
  function reordered(items,from,to) {
    const [item]=items.splice(from,1);items.splice(to,0,item);return items
  }
  function move(m,axis,to) {
    const title=axis==='row'?labels.moveRow:labels.moveColumn, from=axis==='row'?m.row:m.col
    if (!current(m)) {message(labels.changed,title);return}
    if (!regular(m)) {message(labels.unsupported,title);return}
    if (axis==='row' && blockedHeader(m,from,to)) {message(labels.headerLocked,title);return}
    close()
    if (from===to) return
    const rows=children(m.node)
    const ordered=axis==='row'?reordered(rows,from,to):rows.map(row=>
      row.type.create(row.attrs,reordered(children(row),from,to),row.marks))
    const node=m.node.type.create(m.node.attrs,ordered,m.node.marks)
    const tr=view.state.tr.replaceWith(m.pos,m.pos+m.node.nodeSize,node)
    selectIn(tr,{...m,node},axis==='row'?to:m.row,axis==='column'?to:m.col)
    view.dispatch(closeHistory?closeHistory(tr):tr)
    view.focus();show(selectedCell())
  }
  function choose(axis) {
    const m=modelAt(cell), title=axis==='row'?labels.moveRow:labels.moveColumn
    if (!regular(m)) {message(labels.unsupported,title);return}
    const count=axis==='row'?m.node.childCount:m.node.firstChild.childCount, from=axis==='row'?m.row:m.col
    modal(title)
    const label=d.createElement('label'), select=d.createElement('select')
    label.textContent=axis==='row'?labels.rowDestination:labels.columnDestination
    for(let i=0;i<count;i++){
      const opt=d.createElement('option');opt.value=String(i);opt.textContent=String(i+1);select.append(opt)
    }
    select.value=String(from);label.append(select);dialog.append(label)
    action(labels.apply,()=>move(m,axis,Number(select.value)));action(labels.cancel,close)
    dialog.showModal();select.focus()
  }
  function dropAt(m,axis,e) {
    if (!current(m))return -1
    const box=m.table.getBoundingClientRect()
    // Include the grip rail itself but cancel a drop over a different table.
    const outside=axis==='row'
      ? e.clientX<box.left-44 || e.clientX>box.right
      : e.clientY<box.top-44 || e.clientY>box.bottom
    if(outside)return -1
    const entries=axis==='row'?Array.from(m.table.rows):Array.from(m.table.rows[m.row].cells)
    const value=axis==='row'?e.clientY:e.clientX
    return entries.findIndex(item=>{const r=item.getBoundingClientRect();return axis==='row'?value>=r.top&&value<=r.bottom:value>=r.left&&value<=r.right})
  }
  function resetDrag() {drag=undefined;line.hidden=true}
  line.hidden=true
  for(const [key,axis] of [['addRow','row'],['addColumn','column']]) button(key,'+').onclick=()=>add(axis)
  for(const [key,axis] of [['moveRow','row'],['moveColumn','column']]) {
    const b=button(key,axis==='row'?'⠿':'⠶')
    b.setAttribute('aria-haspopup','dialog')
    if(axis==='row')b.setAttribute('aria-keyshortcuts','Alt+F10')
    b.onclick=()=>{if(!suppressClick) choose(axis)}
    b.onpointerdown=e=>{
      if(e.button!==0) return
      const m=modelAt(cell)
      if(!m) return
      drag={m,axis,id:e.pointerId,x:e.clientX,y:e.clientY,moved:false}
      b.setPointerCapture(e.pointerId)
    }
    b.onpointermove=e=>{
      if(drag?.id!==e.pointerId || drag.axis!==axis) return
      if(Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<5 && !drag.moved) return
      drag.moved=true
      const m=drag.m, i=dropAt(m,axis,e)
      if(i<0){line.hidden=true;return}
      const target=axis==='row'?m.table.rows[i]:m.table.rows[m.row].cells[i]
      const rect=target.getBoundingClientRect(), table=m.table.getBoundingClientRect(), origin=layer.getBoundingClientRect()
      const after=i>(axis==='row'?m.row:m.col)
      line.hidden=false
      line.style.left=((axis==='row'?table.left:after?rect.right:rect.left)-origin.left)+'px'
      line.style.top=((axis==='row'?(after?rect.bottom:rect.top):table.top)-origin.top)+'px'
      line.style.width=(axis==='row'?table.width:3)+'px'
      line.style.height=(axis==='row'?3:table.height)+'px'
    }
    b.onpointerup=e=>{
      if(drag?.id!==e.pointerId) return
      const {m,moved}=drag;resetDrag()
      if(!moved)return
      suppressClick=true;w.setTimeout(()=>{suppressClick=false},0)
      const to=dropAt(m,axis,e)
      if(to>=0)move(m,axis,to)
    }
    b.onpointercancel=b.onlostpointercapture=resetDrag
  }

  function cellOf(target){return target?.closest?.('td,th')}
  function nearbyCell(x,y) {
    // Approach from outside without first placing a caret or crossing a cell.
    // Choose the closest table if adjacent edge detection areas overlap.
    let nearest, distance=17
    for(const table of view.dom.querySelectorAll('table')){
      const r=table.getBoundingClientRect()
      const delta=Math.hypot(Math.max(r.left-x,0,x-r.right),Math.max(r.top-y,0,y-r.bottom))
      if(delta>=distance || !r.width || !r.height)continue
      const row=Array.from(table.rows).find(row=>row.getBoundingClientRect().bottom>=y) ?? table.rows[table.rows.length-1]
      const td=row && (Array.from(row.cells).find(c=>c.getBoundingClientRect().right>=x) ?? row.cells[row.cells.length-1])
      if(td){distance=delta;nearest=td}
    }
    return nearest
  }
  root.addEventListener('pointermove',e=>{
    if(drag || dialog.open || e.pointerType==='touch' || layer.contains(e.target))return
    const td=cellOf(e.target) ?? nearbyCell(e.clientX,e.clientY)
    if(td && view.dom.contains(td)){hovered=true;show(td);return}
    hovered=false;cell=selectedCell();refresh()
  },{signal})
  root.addEventListener('pointerleave',()=>{
    if(!drag && !dialog.open){hovered=false;cell=selectedCell();refresh()}
  },{signal})
  view.dom.addEventListener('pointerdown',e=>{hovered=false;cell=cellOf(e.target);refresh()},{signal})
  d.addEventListener('selectionchange',()=>{
    if(hovered || drag || dialog.open || layer.contains(d.activeElement))return
    const td=selectedCell()
    if (td && view.dom.contains(td))show(td)
    else {cell=undefined;refresh()}
  },{signal})
  view.dom.addEventListener('keydown',e=>{
    if(e.altKey && e.key==='F10' && editable() && view.dom.contains(selectedCell())){
      e.preventDefault();e.stopPropagation();cell=selectedCell();paint();buttons.moveRow.focus()
    }
  },{capture:true,signal})
  root.addEventListener('scroll',refresh,{capture:true,signal})
  w.addEventListener('resize',refresh,{signal})
  const observer=new ResizeObserver(refresh)
  observer.observe(view.dom)
  return {refresh,destroy(){owner.abort();observer.disconnect();w.cancelAnimationFrame(frame);close();layer.remove()}}
}
