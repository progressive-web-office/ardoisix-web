// SPDX-License-Identifier: AGPL-3.0-or-later
import {mountNoteMenu} from './ardoisix-note-menu.js'
import {configureFormatBars} from './ardoisix-format-bar.js'
import {mountPhone} from './ardoisix-phone.js'
import {mountRibbon} from './ardoisix-shared-ribbon.js'
import {openStartDocument} from './ardoisix-start-documents.mjs'
import {DEVICE_DEFAULTS,VAULT_DEFAULTS} from './ardoisix-settings-core.mjs'
import {mountStartPage} from './ardoisix-shared-start.js'
import {createSettingsWindow} from './ardoisix-shared-settings.js'
import {createAboutWindow} from './ardoisix-shared-about.js'
import {iconizeDeskbar} from './ardoisix-icons.js'
import {shortcutLabel} from './ardoisix-settings-core.mjs'
import {THEMES, themeCss} from './ardoisix-themes.mjs'
import {createNotePicker} from './ardoisix-note-picker.js'
import {insertTemplate} from './ardoisix-template-insert.mjs'
import {templateChooser} from './ardoisix-template-dialog.mjs'
import {newNoteText} from './ardoisix-daily-model.mjs'
import {t} from './ardoisix-i18n.js'

const source = 'https://github.com/progressive-web-office/ardoisix-web'
const pwo = 'https://github.com/progressive-web-office/progressive-web-office.github.io'


export function mountBrowserWorkbench({shell,vault,dock,panel,preferences,build,openPalette,editor=()=>null,recent}) {
  const apple = /Mac|iPad|iPhone/.test(navigator.platform)
  const shortcutText = key => shortcutLabel(key === 'N' ? 'Alt+N' : key,apple)
  const click = selector => document.querySelector(selector)?.click()
  const editable = new Set(['theme','style','sort','autoReveal','showWikiBrackets'])
  const runtimeLabel = 'Application web · navigateur'
  const storageLabel = vault.protection === 'encrypted' ? 'KDBX chiffré dans ce navigateur' : 'Coffre non chiffré dans ce navigateur'
  const meta = document.documentElement.dataset
  const provenance = {ardoisixCommit:meta.moduleCommit,pwoDistributionCommit:build.commit,assembled:build.date}
  const details = {about:{version:meta.moduleVersion,os:navigator.platform},build,provenance,runtimeLabel,vaultLabel:storageLabel}
  const theme = document.createElement('style')
  theme.textContent = THEMES.map(item=>themeCss(item)).join('\n')
  document.head.append(theme)
  document.body.dataset.ardoisixTheme = shell.settings().style
  const supports=kind=>shell.host.documentKinds?.includes(kind)===true
  let opening=false
  async function createSpecial(action) {
    if (opening) return
    opening=true
    try {
      await openStartDocument(shell,action)
    } catch {
      const status=document.getElementById('status')
      if (status) status.textContent='Création ou ouverture refusée. Le document précédent est conservé.'
    } finally {opening=false}
  }
  const say=text=>{document.getElementById('status').textContent=text}
  // Insert a template into the open note (WEB-018); the notes of the templates folder come first.
  const chooseTemplate=templateChooser({createNotePicker,translate:t,folder:()=>String(preferences.templatesFolder ?? '')})
  const addTemplate=()=>insertTemplate({editor,current:shell.current,notes:shell.notes,say,translate:t,choose:chooseTemplate,
    async read(path) {
      const id=shell.idOf(path)
      const read=id && await shell.host.read(id)
      return read?.kind==='opened' && typeof read.source==='string' ? read.source : null
    },
    fill:(source,title)=>newNoteText(source,title,new Date(),document.documentElement.lang || 'fr')})
  const commands = [
    {id:'newNote',label:'Nouvelle note',key:'n',run:()=>click('#new')},
    ...(supports('md') ? [{id:'insertTemplate',label:'Insérer un modèle…',run:()=>void addTemplate()}] : []),
    ...(supports('md') ? [{id:'dailyNote',label:'Note du jour',run:()=>panel.today()},
      {id:'calendarEvents',label:'Calendrier des événements',run:()=>panel.openEvents()}] : []),
    ...(supports('base') ? [{id:'newBase',label:'Nouvelle base',run:()=>createSpecial('newBase')}] : []),
    ...(supports('canvas') ? [{id:'newCanvas',label:'Nouveau canevas',run:()=>createSpecial('newCanvas')}] : []),
    // The graphs of the notes (WEB-023): the whole vault in a window, the open note's in its panel.
    ...(panel.openGraph ? [{id:'graphGlobal',label:'Ouvrir le graphe des notes',run:()=>panel.openGraph()},
      {id:'graphLocal',label:'Afficher le graphe local de la note',run:()=>dock.showPanel('graph')}] : []),
    {id:'goToFile',label:'Aller au fichier',key:'o',run:()=>click('#find')},
    {id:'findNote',label:'Rechercher une note',key:'k',run:()=>click('#find')},
    {id:'search',label:'Chercher dans le contenu',run:()=>click('#body-find')},
    {id:'saveNote',label:'Enregistrer la note',key:'s',run:()=>click('#save')},
    {id:'openSettings',label:'Paramètres',key:',',run:()=>settings.open()},
    {id:'about',label:'À propos d’Ardoisix',run:()=>about.open()},
    {id:'commandPalette',label:'Palette de commandes',key:'p',run:()=>palette()},
  ]
  function palette() {
    void openPalette(document.body,commands.filter(command=>command.id!=='commandPalette' && (command.id!=='saveNote' || !document.getElementById('save').disabled)),{label:'Palette de commandes',placeholder:'Rechercher une commande…'})
  }
  const run=id=>commands.find(command=>command.id===id)?.run()
  // The recent notes (WEB-020): their number and list are vault settings the host keeps;
  // showing them on the start page is a preference of the session.
  const keepsRecent=recent?.kept===true
  const commonPrefs=new Set(['formatBar','formatBarItems','ribbon','ribbonLayout','ribbonHidden','backlinksInNote','manyuiTags',...(keepsRecent ? ['startRecent'] : []),...(supports('md') ? ['dailyFolder','dailyFormat','dailyHeading','dailyTemplate','templatesFolder','newNoteTemplate'] : [])])
  // The browser turns no core module off: the settings of a module always show.
  const read=row=>row.type==='module' ? true : row.id==='attachmentOpen' ? shell.host.getAttachmentMode?.() ?? 'tab' : row.id==='recentCount' ? recent.count() : commonPrefs.has(row.id) ? preferences[row.id] ?? DEVICE_DEFAULTS[row.id] ?? VAULT_DEFAULTS[row.id] : shell.settings()[row.id]
  const visible = new Set(['attachmentOpen','bundledTitleFilter','version','buildCommit','buildInterface','assembledAt','vaultName','vaultKind',...editable,...commonPrefs,...(keepsRecent ? ['recentCount','clearRecent'] : []),...commands.filter(c=>c.key).map(c=>c.id)])
  const showRecent=()=>document.body.classList.toggle('ardoisix-start-recent-off',keepsRecent && read({id:'startRecent'})===false)
  // The settings the vault keeps say where; the others last for the session.
  const keptLabel=vault.protection==='encrypted' ? 'Enregistré chiffré dans le coffre' : 'Enregistré dans le coffre'
  const scopeLabel=rows=>rows.some(row=>row.id==='recentCount') ? keptLabel : 'Pour cette session du carnet'
  const settings = createSettingsWindow({
    apple,shortcutText,context:{attachmentModes:shell.host.attachmentModes,bundledTitleFilter:typeof vault.openTitleFilter === 'function',name:vault.name,version:meta.moduleVersion,build,provenance,runtimeLabel,storageLabel,scopeLabel},
    inline:{openTitleFilter() {
      const dialog=document.getElementById('ardoisix-settings')
      dialog.addEventListener('close',()=>vault.openTitleFilter(),{once:true})
      settings.close()
    },
    // Run inside the window, which stays open; only the list is forgotten, not the notes.
    clearRecent:async()=>await recent.clear() ? 'La liste des notes récentes est vide.' : 'Réglage non enregistré.'},
    includeRow:row=>visible.has(row.id),read,ribbonItems:()=>ribbon.items(),
    listFolders:async()=>{
      const folders=new Set()
      for (const path of shell.notes()) {
        const parts=path.split('/')
        for (let depth=1;depth<parts.length;depth++) folders.add(parts.slice(0,depth).join('/'))
      }
      return [...folders].sort()
    },
    write:async(row,value)=>{
      if (row.id==='attachmentOpen') return shell.host.setAttachmentMode?.(value) === true
      if (row.id==='recentCount') return keepsRecent && recent.setCount(value)
      if (commonPrefs.has(row.id)) {
        preferences[row.id]=value
        if (row.id === 'formatBar' || row.id === 'formatBarItems') {
          configureFormatBars({mode:preferences.formatBar,items:preferences.formatBarItems})
        } else if (row.id.startsWith('ribbon')) {
          ribbon.setVisible(read({id:'ribbon'}));ribbon.render()
          document.body.classList.toggle('ardoisix-ribbon-hidden',!read({id:'ribbon'}))
        } else if (row.id==='backlinksInNote') panel.refresh()
        else if (row.id==='startRecent') showRecent()
        else document.dispatchEvent(new CustomEvent('ardoisix:settings'))
        return true
      }
      if (!editable.has(row.id)) return false
      return (await shell.configure({[row.id]:value})).ok
    },run:()=>{},
  })
  const about = createAboutWindow({
    details, links:{source,pwo,author:['Sébastien Celles','https://github.com/s-celles'],specification:source+'#readme',license:source+'/blob/main/LICENSE',changelog:source+'/commits/main/',issues:source+'/issues/new',pwoCommit:sha=>pwo+'/commit/'+sha},
    iconSrc:meta.iconSrc,appLabel:'Ardoisix Web · expérimental',
    description:'Le carnet Ardoisix dans Progressive Web Office.',
    privacyText:'Les notes de ce coffre sont enregistrées dans ce navigateur.',
    componentsText:'Cette édition utilise le carnet partagé d’Ardoisix et l’éditeur de Progressive Web Office.',
    openExternal:vault.openExternal,
  })
  const start = mountStartPage({
    workspace:document.querySelector('.note-workspace'),apple,shortcutText,current:shell.current,openNote:shell.open,
    recent:()=>vault.recentNotes?.() ?? [],click,openCommands:palette,
    hideRecent() {
      preferences.startRecent=false
      showRecent()
      say('Notes modifiées récemment masquées : Paramètres › Interface › Page d’accueil les réaffiche.')
    },hasCalendar:supports('md'),supports:id=>['newNote','find','searchContent','palette'].includes(id) || commands.some(command=>command.id===id),run,
  })
  showRecent()
  const available=new Set(['goto','search','newNote','palette','left','right','settings',...(supports('md') ? ['today','events','template'] : []),...(panel.openGraph ? ['graph'] : [])])
  const ribbon=mountRibbon({notebook:document.getElementById('notebook'),kind:vault.protection,apple,dock,
    arrangement:()=>({layout:read({id:'ribbonLayout'}),hidden:read({id:'ribbonHidden'})}),
    supports:id=>available.has(id),openCommands:palette,openSettings:()=>settings.open(),run,click})
  if (shell.host.openVaultActions) {
    const actions=document.createElement('button')
    actions.type='button'
    actions.className='ardoisix-ribbon-button browser-vault-menu'
    actions.textContent='Actions du coffre'
    actions.onclick=()=>shell.host.openVaultActions()
    ribbon.element.lastElementChild.append(actions)
  }
  mountPhone({sides:{isOpen:side=>dock.layout()[side].open,setOpen:dock.setOpen}})
  const button = document.createElement('button')
  button.type='button'
  button.className='ardoisix-commands'
  button.title='Palette de commandes'
  button.onclick=palette
  document.querySelector('.deskbar').insertBefore(button,document.getElementById('save'))
  iconizeDeskbar(document.querySelector('.deskbar'),'Palette de commandes')
  const lifetime = new AbortController()
  function handleShortcut(event) {
    if (lifetime.signal.aborted || !event.cancelable || event.defaultPrevented || event.isComposing || event.getModifierState('AltGraph') || (event.shiftKey && event.code!=='KeyF') ||
        !(apple ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey) ||
        document.querySelector('dialog[open], [role="menu"]:not([hidden])')) return false
    // Chromium can reserve Mod+N before dispatch. The displayed alternative is
    // Mod+Alt+N; Option on a Mac may report a dead key, so use its physical code.
    const newNote = event.altKey && event.code === 'KeyN'
    if (event.altKey && !newNote) return false
    const action = event.shiftKey ? commands.find(command=>command.id==='search') : commands.find(command=>command.key === (newNote ? 'n' : event.key.toLowerCase()))
    if (!action) return false
    event.preventDefault()
    event.stopPropagation()
    if (!event.repeat) action.run()
    return true
  }
  document.addEventListener('keydown',handleShortcut,{capture:true,signal:lifetime.signal})
  const noteMenu=mountNoteMenu({shell,kind:'web',allowTitleRename:typeof shell.host.renameNote === 'function',
    find:replace=>vault.findInEditor(replace),
    ...(supports('md') ? {insertTemplate:()=>void addTemplate()} : {}),say})
  return {settings,about,start,handleShortcut,openCommands:palette,dispose(){
    noteMenu?.dispose()
    lifetime.abort();ribbon.dispose();button.remove();start.dispose();settings.dispose();about.dispose();theme.remove()
    document.body.classList.remove('ardoisix-start-recent-off')
  }}
}
