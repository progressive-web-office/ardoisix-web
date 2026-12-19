// SPDX-FileCopyrightText: 2026 Progressive Web Office contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import {mountDrawingActions} from './ardoisix-drawing-actions.mjs'
import {wikiRanges} from './wiki-panel.js'
import {mountFormatBar} from './ardoisix-format-bar.js'
import {annotateCode, captureDailyEditor} from './ardoisix-code.js'
import {EMPTY_INK} from './ardoisix-ink-model.mjs'
import {mountRecordedInkReplay} from './ardoisix-recorded-replay.mjs'
import {mountInkReplay} from './ardoisix-ink-replay.mjs'
import {mountInkCommonsPreview} from './ardoisix-inkcommons.mjs'
import {t} from './ardoisix-i18n.js'

const drawingLanguages = new Set(['inkml','svg'])
const maxBytes = 2 * 1024 * 1024
const raster = new Set(['image/png','image/jpeg','image/gif','image/webp'])
const textOf = node => node.textBetween(0,node.content.size,'\n','\n')

/** Browser notes own their media. All views and mutations belong to this unlocked document. */
export function createBrowserNoteMedia(embed, host, active, say) {
  const urls = new Set()
  const editors = new WeakMap()
  function blobUrl(bytes, type) {
    const url = URL.createObjectURL(new Blob([bytes],{type}))
    urls.add(url)
    return url
  }
  function release(url) {
    if (urls.delete(url)) URL.revokeObjectURL(url)
  }

  function preview(source, language, edit, linked) {
    const box=document.createElement('figure')
    box.className='ardoisix-drawing-preview'
    box.contentEditable='false'
    const image=new Image()
    image.alt=language==='inkml' ? 'Croquis' : 'Schéma SVG'
    const tools=document.createElement('span')
    tools.className='drawing-tools'
    box.append(image,tools)
    async function render() {
      if (new Blob([source]).size>maxBytes) throw Error()
      const svg=await embed.drawingSvg(source)
      if (!svg) throw Error()
      if (!active() || !box.isConnected) return
      const url=blobUrl(svg,'image/svg+xml')
      try { image.src=url; await image.decode() } finally {release(url)}
      if (!active() || !box.isConnected) return
      if (linked) {
        const button=document.createElement('button')
        button.type='button'
        button.className='drawing-surface'
        button.setAttribute('aria-label','Actions du dessin')
        image.replaceWith(button)
        button.append(image)
        linked(button)
      }
      if (language==='inkml') {
        const replay=await embed.prepareInkReplay(source)
        if (!active() || !box.isConnected) return
        const options={replay,pressurePath:embed.inkPressurePath,svg,image,parent:tools,active}
        if (!mountRecordedInkReplay(options)) mountInkReplay({...options,source})
        if (tools.firstElementChild?.matches('[data-edit-drawing]')) tools.append(tools.firstElementChild)
      }
    }
    if (edit) {
      const button=document.createElement('button')
      button.type='button';button.textContent='✎';button.dataset.editDrawing=''
      button.title=language==='inkml' ? 'Modifier le croquis' : 'Modifier le schéma'
      button.setAttribute('aria-label',button.title)
      button.onclick=edit
      tools.append(button)
    }
    void render().catch(()=>{
      if (!image.complete || !image.naturalWidth) image.replaceWith(document.createTextNode('Aperçu indisponible.'))
    })
    return box
  }

  function linkedPath(href,from) {
    if (!active() || typeof from!=='string' || typeof href!=='string' || !/\.(inkml|svg)$/i.test(href)) return
    const parts=href.split('/')
    try {
      for(let i=0;i<parts.length;i++) {
        parts[i]=decodeURIComponent(parts[i])
        if (!parts[i] || ['.','..'].includes(parts[i]) || /[/:\\?#\p{Cc}]/u.test(parts[i])) return
      }
    } catch {return}
    const path=from.slice(0,from.lastIndexOf('/')+1)+parts.join('/')
    return globalThis.ardoisixShell?.idOf(path) ? path : undefined
  }

  /** Asks before a file is deleted from the vault; resolves to true when the user agrees. */
  function confirmDelete(name) {
    return new Promise(resolve => {
      const dialog=document.createElement('dialog')
      dialog.className='ardoisix-inkcommons-confirm'
      dialog.setAttribute('aria-label',t('Supprimer le fichier'))
      const text=document.createElement('p')
      text.textContent=t('Supprimer définitivement « {0} » du coffre ? Le lien sera retiré de cette note ; les liens des autres notes seront conservés.',[name])
      const actions=document.createElement('div')
      actions.className='dialog-actions'
      const answer=value=>()=>{ dialog.close(); dialog.remove(); resolve(value) }
      const cancel=Object.assign(document.createElement('button'),{type:'button',textContent:t('Annuler')})
      const agree=Object.assign(document.createElement('button'),{type:'button',textContent:t('Supprimer le fichier'),className:'primary danger'})
      cancel.onclick=answer(false); agree.onclick=answer(true)
      dialog.addEventListener('cancel',event=>{ event.preventDefault(); answer(false)() })
      actions.append(cancel,agree)
      dialog.append(text,actions)
      document.body.append(dialog)
      dialog.showModal()
      cancel.focus()
    })
  }

  /**
   * Shows a linked InkML drawing with the InkCommons plugin, as the desktop application does:
   * the plugin may not save over the file here, so its edit button opens the drawing's own
   * editor. Answers false when the plugin cannot show it, to show the PWO preview instead.
   */
  async function inkCommonsPreview({holder,path,href,id,read,remove,valid,open,edit}) {
    const shell=globalThis.ardoisixShell
    const current=async ()=>{
      if (!valid()) return null
      const now=await host.read(id)
      return now.kind==='opened' && now.noteId===id ? now : null
    }
    const ready=now=>({kind:'ready',path,source:now.source,generation:String(now.revision)})
    const linked={
      isCurrent:async given=>String((await current())?.revision)===given?.generation,
      load:async ()=>{ const now=await current(); return now ? ready(now) : {kind:'refused'} },
      replace:async ()=>({kind:'refused'}),
    }
    const deleteFile=typeof host.deleteDrawingFile==='function' && remove ? async ()=>{
      const now=await current()
      if (!now || !await confirmDelete(path.split('/').at(-1))) return 'cancelled'
      const deleted=await shell.run('delete',path,{noteId:id,baseRevision:now.revision})
      if (!deleted.ok) { say(t('Impossible de supprimer le fichier.')); return 'failed' }
      for (const element of document.querySelectorAll('.ardoisix-linked-drawing')) {
        if (element.dataset.drawingPath!==path || element===holder) continue
        delete element.dataset.hideLabel
        element.replaceChildren()
      }
      return 'deleted'
    } : undefined
    const actions=[{label:'Ouvrir',run:open},{label:'Copier l’adresse',run:async ()=>{
      try { await navigator.clipboard.writeText(href) } catch { say(t('Action refusée.')) }
    }}]
    const mounted=await mountInkCommonsPreview({holder,loaded:ready(read),target:href,notePath:shell.current?.() ?? null,linked,
      format:text=>embed.drawingFormat(text),canReplace:false,edit:async ()=>({status:'cancelled'}),
      remove,deleteFile,say:text=>{ if (active()) say(text) },translate:t,readOnly:false,actions,
      otherEdit:{label:'Modifier le tracé',run:edit}})
    return Boolean(mounted)
  }

  function linkedPreview({path,href,label,remove,version}) {
    const holder=document.createElement('span')
    holder.className='ardoisix-linked-drawing'
    holder.dataset.drawingPath=path
    holder.contentEditable='false'
    queueMicrotask(async ()=>{
      if (!active() || !holder.isConnected) return
      try {
        const shell=globalThis.ardoisixShell
        const id=shell.idOf(path)
        if (!id) return
        const result=await host.read(id)
        const valid=()=>active() && holder.isConnected && shell.idOf(path)===id
        if (!valid() || result.kind!=='opened' || result.noteId!==id) return
        const open=()=>shell.open(path)
        const edit=async ()=>{
          if (!await open() || !active() || shell.current()!==path) return
          const button=document.querySelector('#view .ardoisix-drawing-preview [data-edit-drawing]')
          if (!button) return say('Édition indisponible.')
          button.click()
        }
        if (path.toLowerCase().endsWith('.inkml')) {
          const name=path.split('/').at(-1)
          if (await inkCommonsPreview({holder,path,href,id,read:result,remove,valid,open,edit})) {
            if (['Croquis','Dessin',name,name.replace(/\.inkml$/i,'')].includes(label)) holder.dataset.hideLabel=''
            return
          }
          if (!valid()) return
        }
        holder.append(preview(result.source,path.toLowerCase().endsWith('.inkml')?'inkml':'svg',edit,trigger=>{
          const name=path.split('/').at(-1)
          if (['Croquis','Dessin','Schéma',name,name.replace(/\.(inkml|svg)$/i,'')].includes(label))
            holder.dataset.hideLabel=''
          mountDrawingActions({trigger,address:href,open,edit,remove,version,valid,say,
            deleteFile:typeof host.deleteDrawingFile==='function' && (async ()=>{
              const deleted=await shell.run('delete',path,{noteId:id,baseRevision:result.revision})
              if (deleted.ok && active()) {
                for (const element of document.querySelectorAll('.ardoisix-linked-drawing')) {
                  if (element.dataset.drawingPath!==path) continue
                  delete element.dataset.hideLabel
                  element.replaceChildren()
                }
                say('Fichier supprimé du coffre.')
              }
              return deleted
            })
          })
        }))
      } catch { /* Leave the authored link visible if the file cannot be read. */ }
    })
    return holder
  }
  async function saveLinked(editor,target,text,origin,from) {
    const kind = embed.drawingFormat(text)
    if (!target.valid()) return say('La note a changé. Insertion annulée.')
    if (!drawingLanguages.has(kind)) return say('Format de dessin indisponible.')
    const title = kind === 'inkml' ? 'Croquis' : 'Schéma'
    const href = 'Dessins/' + (kind === 'inkml' ? 'Croquis-' : 'Schema-') + crypto.randomUUID() + '.' + kind
    const path = from.slice(0,from.lastIndexOf('/') + 1) + href
    const result = await host.createDrawingFile(path,text,origin)
    if (!active()) return
    if (result.kind !== 'created') return say('Création du dessin refusée. La note est conservée.')
    await globalThis.ardoisixShell.sync()
    if (!target.valid()) return say('Le dessin est enregistré dans Dessins. La note a changé depuis son ouverture.')
    const {state} = editor.view
    const link = state.schema.marks.link.create({href})
    const tr = state.tr.setSelection(target.selection).replaceSelectionWith(state.schema.text(title,[link]),false)
    editor.view.dispatch(tr.removeStoredMark(link.type).scrollIntoView())
    editor.view.focus()
  }

  function working(editor) {
    return active() && !editor.view.isDestroyed && editor.view.editable && editor.element.isConnected
  }
  function capture(editor) {
    const {doc,selection} = editor.view.state
    return {selection, valid:() => working(editor) && editor.view.state.doc === doc}
  }
  function storeDrawing(editor, target, original, pos, text) {
    if (!target.valid()) return say('La note a changé. Insertion annulée.')
    const {state} = editor.view
    const language = embed.drawingFormat(text)
    if (!drawingLanguages.has(language) || new Blob([text]).size > maxBytes) return say('Dessin non pris en charge ou supérieur à 2 Mio.')
    const content = []
    text.split('\n').forEach((line,i) => {
      if (i) content.push(state.schema.nodes.hard_break.create())
      if (line) content.push(state.schema.text(line))
    })
    const block = state.schema.nodes.paragraph.create({style:'code',codeInfo:language},content)
    const tr = state.tr
    if (original) tr.replaceWith(pos,pos + original.nodeSize,block)
    else tr.setSelection(target.selection).replaceSelectionWith(block)
    editor.view.dispatch(tr.scrollIntoView())
    editor.view.focus()
  }
  async function draw(editor, kind, original, pos, file) {
    const target = capture(editor)
    try {
      const options = {full:true,ink:'full',title:kind === 'inkml' ? 'Croquis à main levée' : 'Dessin ou schéma'}
      let text
      if (original) {
        const result = await embed.editDrawingResult(document.body,textOf(original),options)
        if (result.status === 'emptied' && target.valid()) {
          editor.view.dispatch(editor.view.state.tr.delete(pos,pos + original.nodeSize))
        }
        if (result.status !== 'saved') return
        text = result.text
      } else {
        text = await embed.editDrawing(document.body,kind === 'inkml' ? EMPTY_INK : null,
          {...options,...(kind === 'inkml' ? {tool:'free',sketch:true} : {})})
      }
      if (!text || (!original && embed.drawingContent(text) === 'empty')) return
      if (file) await saveLinked(editor,target,text,file.origin,file.from)
      else storeDrawing(editor,target,original,pos,text)
    } catch { if (active()) say('Édition indisponible pour ce dessin. La source est conservée.') }
  }

  function importImage(editor) {
    const target = capture(editor)
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = [...raster,'image/svg+xml','.inkml'].join(',')
    input.onchange = async () => {
      const file = input.files[0]
      if (!file || !target.valid()) return
      if (file.size > maxBytes) return say('Choisissez un fichier de 2 Mio maximum.')
      try {
        if (raster.has(file.type)) {
          await editor.insertImageFile(file,target.selection.from,false,{valid:target.valid})
        } else {
          const text = await file.text()
          storeDrawing(editor,target,null,null,text)
        }
      } catch { if (active()) say('Impossible d’insérer ce fichier.') }
    }
    input.click()
  }

  function editorMounted(editor,notePath,origin) {
    const {view} = editor
    editors.set(editor.element,editor)
    captureDailyEditor(editor)
    const keys = new WeakMap()
    let nextKey = 0
    const plugin = new embed.Plugin({props:{decorations(state) {
      const items = []
      const links=[]
      state.doc.descendants((node,pos)=>{
        if (!node.isText) return
        const link=node.marks.find(mark=>mark.type.name==='link')
        if (!link) return
        const last=links.at(-1)
        if (last?.end===pos && last.link.eq(link)) last.end+=node.nodeSize
        else links.push({start:pos,end:pos+node.nodeSize,link})
      })
      const from=notePath()
      for (const {start,end,link} of links) {
        const href=link.attrs.href,path=linkedPath(href,from)
        if (!path) continue
        const label=state.doc.textBetween(start,end)
        items.push(embed.Decoration.widget(start,(_view,getPos)=>linkedPreview({path,href,label,
          version:()=>view.state.doc,
          remove:()=>{
            if (!working(editor)) return {ok:false}
            const range=wikiRanges(view,href).find(match=>match.from===getPos() && match.mark.eq(link))
            if (!range || view.state.doc.textBetween(range.from,range.to)!==label) return {ok:false,message:'Le lien a changé.'}
            view.dispatch(view.state.tr.delete(range.from,range.to).scrollIntoView())
            view.focus()
            return {ok:true}
          }
        }),{side:-1,marks:[],key:JSON.stringify([path,href,label,start]),stopEvent:()=>true,ignoreSelection:true}))
      }
      state.doc.forEach((node,pos) => {
        if (node.attrs.style !== 'code' || !drawingLanguages.has(node.attrs.codeInfo)) return
        if (!keys.has(node)) keys.set(node,++nextKey)
        items.push(embed.Decoration.node(pos,pos+node.nodeSize,{class:'ardoisix-drawing-source'}))
        items.push(embed.Decoration.widget(pos+node.nodeSize,() => preview(textOf(node),node.attrs.codeInfo,() => {
          if (working(editor) && view.state.doc.nodeAt(pos) === node) void draw(editor,node.attrs.codeInfo,node,pos)
        }),{key:'drawing-'+keys.get(node)+'-'+pos,stopEvent:()=>true,ignoreSelection:true}))
      })
      return embed.DecorationSet.create(state.doc,items)
    }}})
    view.updateState(view.state.reconfigure({plugins:[...view.state.plugins,plugin]}))
    const equation = [...editor.element.querySelectorAll('.toolbar button')].find(b => b.getAttribute('aria-label') === embed.t('doc.insertEquation'))
    const preferred = host.createDrawingFile ? 'file' : 'note'
    const fileTarget = () => ({origin:origin(),from:notePath()})
    void mountFormatBar(editor,{
      equation:equation && (()=>equation.click()),
      drawing:where=>draw(editor,'inkml',null,null,(where ?? preferred) === 'file' && fileTarget()),
      drawingPlaces:typeof host.createDrawingFile === 'function', drawingPlace:()=>preferred,
      diagram:()=>draw(editor,'svg',null,null,preferred === 'file' && fileTarget()), image:()=>importImage(editor),
    })
  }
  return {
    showFile(container,source,language,update) {
      function show(text) {
        const picture = preview(text,language,async () => {
          try {
            const result = await embed.editDrawingResult(document.body,text,{full:true,ink:'full'})
            if (!active() || !picture.isConnected) return
            if (result.status === 'emptied') return say('Le dessin serait vide. Le fichier original a été conservé.')
            if (result.status !== 'saved') return
            update(result.text)
            show(result.text)
          } catch { if (active()) say('Édition indisponible pour ce dessin. La source est conservée.') }
        })
        container.replaceChildren(picture)
      }
      show(source)
    },
    hooks:{editorMounted,findInEditor(replace) {
      const mode = document.querySelector('#note-modes [data-mode=visual]')
      if (mode && !mode.disabled && mode.getAttribute('aria-pressed') !== 'true') mode.click()
      const editor = editors.get(document.querySelector('#view .doc-editor'))
      if (editor) editor.findBar.open(replace)
      else say('La recherche dans l’éditeur nécessite une note ouverte en mode visuel.')
    }, linkedDrawing:linkedPath,openLink(href) {
      const shell = globalThis.ardoisixShell
      const path = linkedPath(href,shell?.current())
      if (!path) return false
      void shell.open(path)
      return true
    },codeRendered(root,languages) {
      annotateCode(root,languages)
      for (const pre of root.querySelectorAll('pre[data-code-info]')) {
        const language = pre.dataset.codeInfo
        if (drawingLanguages.has(language)) pre.replaceWith(preview(pre.textContent,language))
      }
    },readerRendered(root,from) {
      for (const link of root.querySelectorAll('a[href]')) {
        const path = linkedPath(link.getAttribute('href'),from)
        if (path) link.before(linkedPreview({path,href:link.getAttribute('href'),label:link.textContent}))
      }
      for (const img of root.querySelectorAll('img[src]')) {
        const url = img.src
        if (!urls.has(url)) continue
        img.onload = img.onerror = () => release(url)
      }
    },readerImages(doc) {
      return id => {
        const resource = doc.resources.get(id)
        if (resource && raster.has(resource.mediaType)) return {url:blobUrl(resource.data,resource.mediaType)}
      }
    }},
    dispose() { for (const url of urls) release(url) },
  }
}
