// SPDX-FileCopyrightText: 2026 Progressive Web Office contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import {mountFormatBar} from './ardoisix-format-bar.js'
import {annotateCode} from './ardoisix-code.js'
import {EMPTY_INK} from './ardoisix-ink-model.mjs'
import {mountRecordedInkReplay} from './ardoisix-recorded-replay.mjs'
import {mountInkReplay} from './ardoisix-ink-replay.mjs'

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

  function preview(source, language, edit) {
    const box = document.createElement('figure')
    box.className = 'ardoisix-drawing-preview'
    box.contentEditable = 'false'
    const image = new Image()
    image.alt = language === 'inkml' ? 'Croquis' : 'Schéma SVG'
    box.append(image)
    if (edit) {
      const button = document.createElement('button')
      button.type = 'button'
      button.textContent = language === 'inkml' ? 'Modifier le croquis' : 'Modifier le schéma'
      button.onclick = edit
      box.append(button)
    }
    async function render() {
      if (new Blob([source]).size > maxBytes) throw Error()
      const svg = await embed.drawingSvg(source)
      if (!svg) throw Error()
      if (!active() || !box.isConnected) return
      const url = blobUrl(svg,'image/svg+xml')
      image.onload = image.onerror = () => release(url)
      image.src = url
      if (language === 'inkml') {
        const replay = await embed.prepareInkReplay(source)
        if (!active() || !box.isConnected) return
        const options = {replay,pressurePath:embed.inkPressurePath,svg,image,parent:box,active}
        if (!mountRecordedInkReplay(options)) mountInkReplay({...options,source})
      }
    }
    void render().catch(() => {image.replaceWith(document.createTextNode('Aperçu indisponible. Le code source est conservé.'))})
    return box
  }

  function linkedPath(href,from) {
    if (!active() || typeof from !== 'string' || typeof href !== 'string' ||
        !/^Dessins\/[A-Za-z0-9-]+\.(inkml|svg)$/.test(href)) return undefined
    const path = from.slice(0,from.lastIndexOf('/') + 1) + href
    return globalThis.ardoisixShell?.idOf(path) ? path : undefined
  }

  // Keep the authored Markdown link editable. The preview is a view of the
  // drawing file in this notebook and never becomes part of the note model.
  function linkedPreview(path) {
    const holder = document.createElement('span')
    holder.contentEditable = 'false'
    queueMicrotask(async () => {
      if (!active() || !holder.isConnected) return
      try {
        const shell = globalThis.ardoisixShell
        const id = shell.idOf(path)
        if (!id) return
        const result = await host.read(id)
        if (!active() || !holder.isConnected || result.kind !== 'opened' ||
            result.noteId !== id || shell.idOf(path) !== id) return
        const language = path.endsWith('.inkml') ? 'inkml' : 'svg'
        holder.append(preview(result.source,language,() => {
          if (active() && holder.isConnected && shell.idOf(path) === id) void shell.open(path)
        }))
      } catch { /* The original link stays accessible when the file is unavailable. */ }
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
    const keys = new WeakMap()
    let nextKey = 0
    const plugin = new embed.Plugin({props:{decorations(state) {
      const items = []
      state.doc.descendants((node,pos) => {
        if (!node.isText) return
        const link = node.marks.find(mark => mark.type.name === 'link')
        const path = linkedPath(link?.attrs.href,notePath())
        if (!path) return
        const end = pos + node.nodeSize
        const next = state.doc.resolve(end).nodeAfter
        if (next?.marks.some(mark => mark.eq(link))) return
        items.push(embed.Decoration.widget(end,() => linkedPreview(path),
          {key:'linked-drawing:'+path,stopEvent:()=>true,ignoreSelection:true}))
      })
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
        if (path) link.after(linkedPreview(path))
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
