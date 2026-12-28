// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
import {TABS, defaultValue, pageRows, searchRows, settingsNavigation, shortcutLabel} from './ardoisix-settings-core.mjs'
import {THEMES} from './ardoisix-themes.mjs'
import {createNotePicker} from './ardoisix-note-picker.js'
import {generateTheme, importTheme, exportTheme, withAccent, withTheme} from './ardoisix-custom-themes-model.mjs'
import {FORMAT_TOOLS, formatBarItems, moveTool, toggleTool} from './ardoisix-format-bar-model.mjs'
import {validLayout, addFolder, completeLayout, foldersOf, moveInto, moveNode, nodeAt, removeFolder, renameFolder} from './ardoisix-ribbon-model.mjs'
const ACCENTS = [['#2f6fd6', 'Bleu'], ['#0f7c8c', 'Sarcelle'], ['#2f7d32', 'Vert'], ['#b25e09', 'Ambre'], ['#c0392b', 'Rouge'], ['#b0306b', 'Framboise'], ['#6b3fa0', 'Violet']]
function element(tag, properties = {}, ...children) {const node=Object.assign(document.createElement(tag), properties);node.append(...children.filter(child=>child!==undefined && child!==null));return node}

function ribbonEditor({id, labelledBy, items, layout, hidden, save, hide}) {
  const list = element('ul', {id, className: 'ardoisix-ribbon-editor'})
  list.setAttribute('aria-labelledby', labelledBy)
  const name = element('input', {type: 'text', maxLength: 64, placeholder: 'Nom du nouveau dossier', autocomplete: 'off'})
  name.setAttribute('aria-label', 'Nom du nouveau dossier')
  const create = element('button', {type: 'button', textContent: 'Créer le dossier'})
  create.dataset.plain = ''
  const element_ = element('div', {className: 'ardoisix-ribbon-editing'}, list,
    element('div', {className: 'ardoisix-ribbon-new'}, name, create))
  let nodes = []
  const change = next => { if (next !== nodes) void save(next) }
  create.addEventListener('click', () => {
    if (!name.value.trim()) { name.focus(); return }
    change(addFolder(nodes, name.value))
    name.value = ''
  })
  name.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); create.click() } })
  function row(node, path, labels, off) {
    const folders = foldersOf(nodes).filter(folder => !(folder.path.length >= path.length && path.every((index, at) => folder.path[at] === index)))
    const parent = path.slice(0, -1)
    const where = element('select', {className: 'ardoisix-ribbon-where'})
    where.append(new Option('Ruban', ''), ...folders.map(folder => new Option(folder.name, folder.path.join('.'))))
    where.value = parent.join('.')
    const title = node.folder ?? labels.get(node.item) ?? node.item
    where.setAttribute('aria-label', `Ranger « ${title} » dans`)
    where.addEventListener('change', () => change(moveInto(nodes, path, where.value ? where.value.split('.').map(Number) : [])))
    const move = (text, delta, verb) => {
      const siblings = parent.length ? nodeAt(nodes, parent).items : nodes
      const button = element('button', {type: 'button', className: 'ardoisix-tool-move', textContent: text,
        disabled: path.at(-1) + delta < 0 || path.at(-1) + delta >= siblings.length})
      button.dataset.plain = ''
      button.setAttribute('aria-label', `${verb} : ${title}`)
      button.addEventListener('click', () => change(moveNode(nodes, path, delta)))
      return button
    }
    const tools = [move('↑', -1, 'Monter'), move('↓', 1, 'Descendre'), where]
    if (node.folder === undefined) {
      const box = element('input', {type: 'checkbox', checked: !off.has(node.item)})
      box.addEventListener('change', () => hide(box.checked ? [...off].filter(item => item !== node.item) : [...off, node.item]))
      return element('li', {className: 'ardoisix-ribbon-entry'},
        element('label', {className: 'ardoisix-ribbon-entry-name'}, box, ` ${title}`), ...tools)
    }
    const rename = element('input', {type: 'text', value: node.folder, maxLength: 64})
    rename.setAttribute('aria-label', `Nom du dossier « ${node.folder} »`)
    const icon = element('input', {type: 'text', value: node.icon ?? '', maxLength: 8, placeholder: '📁', className: 'ardoisix-ribbon-icon'})
    icon.setAttribute('aria-label', `Icône du dossier « ${node.folder} »`)
    const apply = () => change(renameFolder(nodes, path, rename.value, icon.value))
    rename.addEventListener('change', apply)
    icon.addEventListener('change', apply)
    const undo = element('button', {type: 'button', textContent: 'Défaire'})
    undo.dataset.plain = ''
    undo.setAttribute('aria-label', `Défaire le dossier « ${node.folder} »`)
    undo.title = 'Retire le dossier ; ce qu’il contient prend sa place.'
    undo.addEventListener('click', () => change(removeFolder(nodes, path)))
    const children = element('ul', {}, ...node.items.map((child, index) => row(child, [...path, index], labels, off)))
    return element('li', {className: 'ardoisix-ribbon-entry folder'},
      element('span', {className: 'ardoisix-ribbon-entry-name'}, icon, rename), ...tools, undo, children)
  }
  return {
    element: element_,
    refresh() {
      const available = items()
      nodes = completeLayout(available, layout())
      const labels = new Map(available.map(item => [item.id, item.label]))
      const off = new Set(hidden())
      const focused = document.activeElement?.getAttribute('aria-label')
      list.replaceChildren(...nodes.map((node, index) => row(node, [index], labels, off)))
      // The control used keeps the focus when the list is drawn again.
      if (focused) [...list.querySelectorAll('[aria-label]')].find(node => node.getAttribute('aria-label') === focused)?.focus()
    },
  }
}


// Miniature of a theme in light and dark: side bar, page, text lines and accent.
function themePreview(theme) {
  const half = (mode, colours) => {
    const node = element('span', {className: `ardoisix-theme-half ${mode}`},
      element('span', {className: 'side'}),
      element('span', {className: 'page'}, element('span', {className: 'line'}), element('span', {className: 'line short'}), element('span', {className: 'dot'})))
    for (const [key, value] of Object.entries({library: colours.library, surface: colours.note, text: colours.muted, accent: colours.accent, border: colours.border}))
      node.style.setProperty(`--preview-${key}`, value)
    return node
  }
  const preview = element('span', {className: 'ardoisix-theme-preview'}, half('light', theme.light), half('dark', theme.dark))
  preview.setAttribute('aria-hidden', 'true')
  return preview
}

export function createSettingsWindow({context, read, write, run, inline = {}, views = {}, ribbonItems = () => [], exportTheme: saveTheme = async () => 'unsupported', accent = () => null, listFolders = async () => [], apple = false, includeRow = () => true, themes = THEMES, shortcutText = key => shortcutLabel(key, apple)}) {
  let dialog, nav, content, search, status, current = 'general', origin
  const lifetime = new AbortController()
  const backdrop = element('div', {className: 'ardoisix-settings-backdrop'})
  const inerted = []
  // The installed extensions shown now, which install from a folder inside the settings.
  let extensionsView = null
  // An action run here may answer with a message for the status line of the window.
  const inlineActions = {...inline, installExtensionFolder: () => extensionsView?.installFolder?.()}
  // Rows shown now; all are refreshed after a change, as one setting can alter another's display.
  const shown = new Set()

  function build() {
    search = element('input', {type: 'search', placeholder: 'Rechercher un réglage…', autocomplete: 'off', spellcheck: false})
    search.setAttribute('aria-label', 'Rechercher dans les paramètres')
    search.addEventListener('input', render)
    const close = element('button', {type: 'button', className: 'ardoisix-settings-close', textContent: '×'})
    close.setAttribute('aria-label', 'Fermer les paramètres')
    close.addEventListener('click', () => api.close())
    nav = element('nav', {className: 'ardoisix-settings-nav'})
    nav.setAttribute('aria-label', 'Rubriques des paramètres')
    content = element('div', {className: 'ardoisix-settings-content'})
    status = element('p', {className: 'ardoisix-settings-status', role: 'status'})
    dialog = element('dialog', {className: 'ardoisix-settings', id: 'ardoisix-settings'},
      element('header', {className: 'ardoisix-settings-head'},
        element('h2', {id: 'ardoisix-settings-title', textContent: 'Paramètres'}), search, close),
      element('div', {className: 'ardoisix-settings-main'}, nav, content),
      status)
    dialog.setAttribute('aria-labelledby', 'ardoisix-settings-title')
    dialog.setAttribute('aria-modal', 'true')
    dialog.addEventListener('close', () => {
      leavePage(); leavePage = () => {}
      backdrop.remove()
      for (const node of inerted.splice(0)) node.inert = false
      if (origin?.isConnected) origin.focus({preventScroll: true})
    })
    // Escape first clears the search, then closes, whichever control has the focus (the
    // body too, once the control that had it is gone); a menu over the window closes first.
    document.addEventListener('keydown', event => {
      if (!dialog.open || event.key !== 'Escape' || event.isComposing || event.defaultPrevented) return
      if (event.target !== document.body && !dialog.contains(event.target)) return
      event.preventDefault()
      if (event.target === search && search.value) { search.value = ''; render() } else api.close()
    }, {signal: lifetime.signal})
    document.body.append(dialog)
  }

  const extensions = () => views.installed?.() ?? []
  const allowedRow = row => includeRow(row) && !(['themes', 'themeTools'].includes(row.type) && !themes.length)
  const navigation = () => settingsNavigation(extensions()).map(group => ({...group,items:group.items.filter(tab => tab.id.startsWith('extension:') ? typeof views.extension === 'function' : pageRows(tab.id,context).some(allowedRow))})).filter(group => group.items.length)
  // Installing or removing an extension changes the entries; a removed one leaves its page.
  const unwatch = views.watch?.(() => {
    if (!dialog?.open) return
    if (current.startsWith('extension:') && !pageTitle(current)) { current = 'community'; render() } else renderNav()
  })

  /** Title of a page, or nothing for a page that no longer exists. */
  function pageTitle(page) {
    return navigation().flatMap(group => group.items).find(item => item.id === page)?.label
  }

  function renderNav() {
    nav.replaceChildren(...navigation().flatMap(group => [element('h3', {textContent: group.heading}), ...group.items.map(tab => {
      const button = element('button', {type: 'button', textContent: tab.label})
      button.dataset.tab = tab.id
      if (tab.id === current && !search.value.trim()) button.setAttribute('aria-current', 'page')
      button.addEventListener('click', () => {
        current = tab.id
        search.value = ''
        dialog.dataset.page = 'tab'
        render()
        content.querySelector('h3')?.focus()
      })
      button.addEventListener('keydown', event => {
        const buttons = [...nav.querySelectorAll('button')]
        const index = buttons.indexOf(button)
        const target = {ArrowDown: buttons[index + 1], ArrowUp: buttons[index - 1]}[event.key]
        if (target) { event.preventDefault(); target.focus(); target.click(); target.focus() }
      })
      return button
    })]))
  }

  function scopeNote(rows) {
    const scope = rows.some(row => row.scope === 'modules') ? 'vault'
      : rows.find(row => row.scope === 'device' || row.scope === 'vault')?.scope
    if (scope === 'device') return 'Propre à cet appareil'
    // A host may say, section by section, where it keeps the settings of the vault.
    if (scope === 'vault' && context.scopeLabel) return typeof context.scopeLabel === 'function' ? context.scopeLabel(rows) : context.scopeLabel
    if (scope === 'vault') return context.kind === 'folder'
      ? 'Mémorisé pour ce dossier sur cet appareil'
      : 'Enregistré chiffré dans le coffre'
    return undefined
  }

  // The page shown gives back what it borrowed (the page of an extension) when left.
  let leavePage = () => {}
  function render() {
    shown.clear()
    leavePage()
    leavePage = () => {}
    renderNav()
    const query = search.value.trim()
    const back = element('button', {type: 'button', className: 'ardoisix-settings-back', textContent: '‹ Rubriques'})
    back.addEventListener('click', () => { dialog.dataset.page = 'nav'; nav.querySelector('button')?.focus() })
    if (query) {
      const rows = searchRows(query, context).filter(allowedRow)
      const labels = new Map(TABS.map(tab => [tab.id, tab.label]))
      content.replaceChildren(back, element('h3', {tabIndex: -1, textContent: 'Résultats de recherche'}),
        rows.length
          ? element('div', {className: 'ardoisix-settings-card'}, ...rows.map(row => renderRow(row, `${labels.get(row.tab)} › ${row.section}`)))
          : element('p', {className: 'ardoisix-settings-empty', textContent: 'Aucun réglage ne correspond.'}))
      dialog.dataset.page = 'tab'
      return
    }
    if (!pageTitle(current)) current = navigation()[0]?.items[0]?.id ?? ''
    const tab = {label: pageTitle(current)}
    const extension = current.startsWith('extension:') && current.slice('extension:'.length)
    if (extension) {
      const view = views.extension?.({id: extension, leave: () => api.close()})
      if (view?.hide) leavePage = () => view.hide()
      content.replaceChildren(back, element('h3', {tabIndex: -1, textContent: tab.label}),
        element('section', {className: 'ardoisix-settings-card'},
          view?.element ?? element('p', {className: 'ardoisix-panel-empty', textContent: 'Indisponible pour ce coffre.'})))
      return
    }
    const rows = pageRows(current, context).filter(allowedRow)
    const sections = [...new Set(rows.map(row => row.section))]
    content.replaceChildren(back, element('h3', {tabIndex: -1, textContent: tab.label}), ...sections.map(section => {
      const members = rows.filter(row => row.section === section)
      const note = scopeNote(members)
      return element('section', {className: 'ardoisix-settings-card'},
        element('h4', {textContent: section}, note ? element('small', {textContent: note}) : undefined),
        ...members.map(row => renderRow(row)))
    }))
  }

  function renderRow(row, where) {
    const id = `ardoisix-setting-${row.id}`
    const label = element('label', {className: 'ardoisix-setting-name', htmlFor: id, textContent: row.label})
    const text = element('div', {className: 'ardoisix-setting-text'},
      where ? element('span', {className: 'ardoisix-setting-where', textContent: where}) : undefined,
      label,
      element('p', {className: row.warning ? 'ardoisix-setting-description warning' : 'ardoisix-setting-description', textContent: row.description}))
    const control = element('div', {className: 'ardoisix-setting-control'})
    const reset = element('button', {type: 'button', className: 'ardoisix-setting-reset', textContent: '↺'})
    reset.setAttribute('aria-label', `Rétablir la valeur par défaut : ${row.label}`)
    reset.title = 'Rétablir la valeur par défaut'
    const refreshReset = () => {
      const fallback = defaultValue(row)
      // The custom themes are removed one by one, never all at once.
      reset.hidden = fallback === undefined || row.type === 'themeTools' || read(row) === fallback
    }
    const commit = async value => {
      status.textContent = ''
      if (await write(row, value)) status.textContent = 'Enregistré.'
      for (const update of shown) update()
    }
    let refresh = () => {}
    let wide = false
    if (row.type === 'themes') {
      wide = true
      label.id = `${id}-label`
      const group = element('div', {id, className: 'ardoisix-theme-cards', role: 'radiogroup'})
      group.setAttribute('aria-labelledby', label.id)
      // The cards are drawn again only when the custom themes change, keeping the focus.
      let inputs = [], drawn = ''
      const draw = custom => {
        const key = JSON.stringify(custom.map(theme => [theme.id, theme.label, theme.light, theme.dark]))
        if (key === drawn) return
        drawn = key
        const focused = group.contains(document.activeElement)
        inputs = [...themes, ...custom].map(theme => {
          const input = element('input', {type: 'radio', name: id, value: theme.id})
          input.addEventListener('change', () => { if (input.checked) void commit(theme.id) })
          const mine = theme.id.startsWith('custom-')
          const description = theme.description || (mine ? 'Thème personnel.' : '')
          group.append(element('label', {className: mine ? 'ardoisix-theme-card custom' : 'ardoisix-theme-card', title: description},
            input, themePreview(theme),
            element('span', {className: 'ardoisix-theme-name', textContent: theme.label}),
            element('span', {className: 'ardoisix-theme-description', textContent: description})))
          return input
        })
        group.replaceChildren(...inputs.map(input => input.parentElement))
        if (focused) queueMicrotask(() => inputs.find(input => input.checked)?.focus())
      }
      refresh = () => {
        draw(read({id: 'customThemes', scope: 'device'}) ?? [])
        for (const input of inputs) input.checked = input.value === read(row)
      }
      control.append(group)
    } else if (row.type === 'themeTools') {
      wide = true
      const custom = () => read(row) ?? []
      const current = () => [...themes, ...custom()].find(theme => theme.id === read({id: 'style', scope: 'device'})) ?? themes[0]
      const button = (text, action, extra = {}) => {
        const node = element('button', {type: 'button', textContent: text, ...extra})
        node.addEventListener('click', action)
        return node
      }
      const keep = async (themes, chosen, message) => {
        status.textContent = ''
        if (await write(row, {customThemes: themes, customStyle: chosen})) status.textContent = message
        for (const update of shown) update()
      }
      const add = (theme, replacing, verb) => {
        const others = custom().filter(item => item.id !== replacing)
        const themes = withTheme(others, theme)
        if (!themes) { status.textContent = 'Trente-deux thèmes personnels au plus : supprimez-en un d’abord.'; return }
        const added = themes.find(item => item.label === theme.label || item.label === `${theme.label} (personnel)`) ?? theme
        void keep(themes, added.id, `Thème « ${added.label} » ${verb}.`)
      }
      const editor = existing => {
        const source = existing?.source ?? {base: '#36596f', accent: '#36596f'}
        const name = element('input', {type: 'text', maxLength: 64, required: true, value: existing?.label ?? '', autocomplete: 'off'})
        const base = element('input', {type: 'color', value: source.base})
        const accentField = element('input', {type: 'color', value: source.accent})
        const field = (text, input, hint) => element('label', {className: 'ardoisix-theme-field'},
          element('span', {textContent: text}), input, hint ? element('small', {textContent: hint}) : undefined)
        const preview = element('div', {className: 'ardoisix-theme-maker-preview'})
        const create = element('button', {type: 'submit', className: 'primary', textContent: existing ? 'Enregistrer' : 'Créer'})
        const form = element('form', {method: 'dialog', className: 'ardoisix-theme-maker'},
          element('h3', {textContent: existing ? `Modifier le thème « ${existing.label} »` : 'Nouveau thème'}),
          field('Nom', name),
          field('Couleur de base', base, 'Teinte les fonds, en clair comme en sombre.'),
          field('Couleur d’accent', accentField, 'Liens, boutons et sélection ; sa luminosité est ajustée pour rester lisible.'),
          preview,
          element('div', {className: 'ardoisix-dialog-buttons'},
            button('Annuler', () => maker.close()), create))
        const maker = element('dialog', {className: 'ardoisix-theme-maker-dialog'}, form)
        maker.setAttribute('aria-label', existing ? 'Modifier le thème' : 'Nouveau thème')
        const theme = () => generateTheme({name: name.value || 'Sans nom', base: base.value, accent: accentField.value, description: existing?.description})
        const show = () => preview.replaceChildren(themePreview(theme()))
        for (const input of [base, accentField]) input.addEventListener('input', show)
        form.addEventListener('submit', event => {
          event.preventDefault()
          if (!name.value.trim()) { name.focus(); return }
          maker.close()
          add(theme(), existing?.id, existing ? 'enregistré' : 'créé')
        })
        maker.addEventListener('close', () => maker.remove())
        show()
        dialog.append(maker)
        maker.showModal()
        name.focus()
      }
      const file = element('input', {type: 'file', accept: '.json,application/json', hidden: true})
      file.addEventListener('change', async () => {
        const chosen = file.files?.[0]
        file.value = ''
        if (!chosen) return
        const result = chosen.size > 64 * 1024 ? {error: 'Ce fichier est trop grand pour un thème.'} : importTheme(await chosen.text())
        if (result.error) { status.textContent = result.error; return }
        const replaced = custom().some(item => item.id === result.theme.id)
        add(result.theme, undefined, replaced ? 'remplacé' : 'importé')
      })
      const exportCurrent = async () => {
        status.textContent = ''
        const theme = withAccent(current(), accent())
        const text = exportTheme(theme)
        const outcome = await saveTheme(theme.label, text)
        if (outcome === 'saved') status.textContent = `Thème « ${theme.label} » exporté.`
        else if (outcome === 'unsupported') {
          try {
            await navigator.clipboard.writeText(text)
            status.textContent = `Thème « ${theme.label} » copié dans le presse-papiers : collez-le dans un fichier .ardoisix-theme.json.`
          } catch { status.textContent = 'Impossible d’exporter le thème.' }
        } else if (outcome === 'failed') status.textContent = 'Impossible d’exporter le thème.'
      }
      let confirming = null
      const remove = button('Supprimer ce thème', () => {
        const theme = current()
        if (!theme.id.startsWith('custom-')) return
        if (confirming !== theme.id) {
          confirming = theme.id
          remove.textContent = `Confirmer la suppression de « ${theme.label} »`
          setTimeout(() => { confirming = null; refresh() }, 6000)
          return
        }
        confirming = null
        void keep(custom().filter(item => item.id !== theme.id), null, `Thème « ${theme.label} » supprimé.`)
      }, {className: 'warning'})
      const change = button('Modifier…', () => editor(current()))
      control.append(element('div', {id, className: 'ardoisix-theme-tools'},
        button('Créer un thème…', () => editor(null)),
        button('Importer un thème…', () => file.click()),
        button('Exporter le thème…', () => void exportCurrent()),
        change, remove, file))
      refresh = () => {
        const theme = current()
        const mine = theme.id.startsWith('custom-')
        change.hidden = !mine || !theme.source
        remove.hidden = !mine
        if (confirming !== theme.id) remove.textContent = 'Supprimer ce thème'
      }
    } else if (row.type === 'accent') {
      label.id = `${id}-label`
      const group = element('div', {id, className: 'ardoisix-accents', role: 'radiogroup'})
      group.setAttribute('aria-labelledby', label.id)
      const name = `${id}-choice`
      const choice = (value, text, colour) => {
        const input = element('input', {type: 'radio', name, value: value ?? ''})
        input.setAttribute('aria-label', text)
        input.addEventListener('change', () => { if (input.checked) void commit(value) })
        const swatch = element('label', {className: value ? 'ardoisix-accent' : 'ardoisix-accent theme', title: text}, input)
        if (colour) swatch.style.setProperty('--swatch', colour)
        group.append(swatch)
        return input
      }
      const inputs = [choice(null, 'Couleur du thème'), ...ACCENTS.map(([value, text]) => choice(value, text, value))]
      const picker = element('input', {type: 'color', className: 'ardoisix-accent-picker', title: 'Autre couleur…'})
      picker.setAttribute('aria-label', 'Autre couleur d’accent')
      picker.addEventListener('change', () => void commit(picker.value.toLowerCase()))
      refresh = () => {
        const value = read(row) ?? ''
        const theme = [...themes, ...(read({id: 'customThemes', scope: 'device'}) ?? [])].find(item => item.id === read({id: 'style', scope: 'device'})) ?? themes[0]
        inputs[0].parentElement.style.setProperty('--swatch', `light-dark(${theme.light.accent}, ${theme.dark.accent})`)
        for (const input of inputs) input.checked = input.value === value
        const preset = inputs.some(input => input.checked)
        picker.classList.toggle('chosen', !preset)
        picker.value = value || theme.light.accent
      }
      control.append(group, picker)
    } else if (row.type === 'info') {
      control.append(element('output', {id, textContent: row.value(context)}))
    } else if (row.type === 'shortcut') {
      control.append(element('kbd', {id, textContent: shortcutText(row.key)}))
    } else if (row.type === 'action') {
      const button = element('button', {type: 'button', id, textContent: row.button, className: row.warning ? 'warning' : ''})
      button.addEventListener('click', async () => {
        const inline = inlineActions[row.action]
        if (!inline) return run(row.action)
        button.disabled = true
        try {
          const message = await inline()
          if (typeof message === 'string') api.say(message)
        } finally { button.disabled = false }
      })
      control.append(button)
    } else if (row.type === 'choice') {
      const select = element('select', {id})
      for (const [value, text] of row.options) select.append(new Option(text, String(value)))
      refresh = () => { select.value = String(read(row)) }
      select.addEventListener('change', () => {
        const option = row.options.find(([value]) => String(value) === select.value)
        if (option) void commit(option[0])
      })
      control.append(select)
    } else if (row.type === 'note') {
      // The notes are read only when the picker opens, and shown by chunks.
      const picker = createNotePicker({
        id, none: row.none ?? 'Aucun : note vide', templatesFirst: () => read({id: 'templatesFolder', scope: 'vault'}) || true,
        value: () => read(row) ?? '',
        notes: () => globalThis.ardoisixShell?.notes() ?? [],
        choose: path => void commit(path),
      })
      refresh = picker.refresh
      control.append(picker.element)
    } else if (row.type === 'tools') {
      // Shown tools first, in their order, then the others; ↑ and ↓ move a shown tool.
      wide = true
      label.id = `${id}-label`
      const list = element('ul', {id, className: 'ardoisix-tools'})
      list.setAttribute('aria-labelledby', label.id)
      refresh = () => {
        const items = formatBarItems(read(row))
        const tools = [...items.map(item => FORMAT_TOOLS.find(tool => tool.id === item)),
          ...FORMAT_TOOLS.filter(tool => !items.includes(tool.id))]
        list.replaceChildren(...tools.map(tool => {
          const shownAt = items.indexOf(tool.id)
          const box = element('input', {type: 'checkbox', checked: shownAt >= 0})
          box.addEventListener('change', () => void commit(toggleTool(items, tool.id, box.checked)))
          const move = (text, delta, name) => {
            const button = element('button', {type: 'button', className: 'ardoisix-tool-move', textContent: text,
              disabled: shownAt < 0 || shownAt + delta < 0 || shownAt + delta >= items.length})
            button.setAttribute('aria-label', `${name} : ${tool.label}`)
            button.addEventListener('click', () => void commit(moveTool(items, tool.id, delta)))
            return button
          }
          return element('li', {}, element('label', {}, box, ` ${tool.label}`),
            move('↑', -1, 'Monter'), move('↓', 1, 'Descendre'))
        }))
      }
      control.append(list)
    } else if (row.type === 'ribbon') {
      wide = true
      label.id = `${id}-label`
      const editor = ribbonEditor({
        id, labelledBy: label.id,
        items: ribbonItems,
        layout: () => read(row),
        hidden: () => read({id: 'ribbonHidden', scope: 'device'}) ?? [],
        save: layout => validLayout(layout) ? commit(layout) : undefined,
        hide: list => void write({id: 'ribbonHidden', scope: 'device'}, list).then(() => { for (const update of shown) update() }),
      })
      refresh = editor.refresh
      control.append(editor.element)
    } else if (row.type === 'text' || row.type === 'folder') {
      // One line, applied when it changes; a folder is offered among those of the vault.
      const input = element('input', {type: 'text', id, spellcheck: false, autocomplete: 'off', placeholder: row.placeholder ?? ''})
      if (row.type === 'folder') {
        const list = element('datalist', {id: `${id}-folders`})
        input.setAttribute('list', list.id)
        input.addEventListener('focus', () => void listFolders().then(folders => list.replaceChildren(...folders.map(folder => new Option(folder)))))
        control.append(list)
      }
      refresh = () => { if (document.activeElement !== input) input.value = String(read(row) ?? '') }
      const apply = () => {
        const value = row.type === 'folder' ? input.value.trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '') : input.value.trim()
        const next = value || (row.type === 'folder' ? '' : defaultValue(row))
        if (next !== read(row)) void commit(next)
      }
      input.addEventListener('change', apply)
      // Enter applies the value even while the suggested folders are shown, which take
      // it in WebKit without a change.
      input.addEventListener('keydown', event => { if (event.key === 'Enter' && !event.isComposing) apply() })
      control.append(input)
    } else if (row.type === 'view') {
      // Views of the complementary modules, supplied by the extension host.
      wide = true
      const view = views[row.view]?.({leave: () => api.close()})
      if (row.view === 'extensions') extensionsView = view
      // A host view (e.g. WebDAV sync) refreshes its own state when the panel re-renders.
      if (typeof view?.refresh === 'function') refresh = () => { void view.refresh() }
      const region = element('div', {id, className: 'ardoisix-setting-view'},
        view?.element ?? element('p', {className: 'ardoisix-panel-empty', textContent: 'Indisponible pour ce coffre.'}))
      region.setAttribute('role', 'region')
      label.id = `${id}-label`
      region.setAttribute('aria-labelledby', label.id)
      control.append(region)
    } else if (row.type === 'toggle' || row.type === 'module') {
      const box = element('input', {type: 'checkbox', id})
      box.setAttribute('role', 'switch')
      refresh = () => { box.checked = Boolean(read(row)) }
      box.addEventListener('change', () => void commit(box.checked))
      control.append(box)
    } else if (row.type === 'range') {
      const range = element('input', {type: 'range', id, min: row.min, max: row.max, step: row.step})
      const shown = element('output', {htmlFor: id})
      refresh = () => { range.value = String(read(row)); shown.textContent = `${read(row)} ${row.unit}` }
      range.addEventListener('input', () => { shown.textContent = `${range.value} ${row.unit}` })
      range.addEventListener('change', () => void commit(Number(range.value)))
      control.append(range, shown)
    }
    reset.addEventListener('click', () => void commit(defaultValue(row)))
    const update = () => { refresh(); refreshReset() }
    shown.add(update)
    update()
    control.append(reset)
    const node = element('div', {className: wide ? 'ardoisix-setting-row wide' : 'ardoisix-setting-row'}, text, control)
    node.dataset.setting = row.id
    // The settings of a core module show while it is on.
    if (row.requires) {
      const follow = () => { node.hidden = !read({type: 'module', module: row.requires}) }
      shown.add(follow)
      follow()
    }
    return node
  }

  const api = {
    /** Opens the settings, on the tab `tab` if given. */
    open(tab) {
      if (!dialog) build()
      if (tab && pageTitle(tab)) current = tab
      if (dialog.open) { if (tab) { search.value = ''; dialog.dataset.page = 'tab'; render() } return }
      origin = document.activeElement
      status.textContent = ''
      search.value = ''
      dialog.dataset.page = tab ? 'tab' : 'nav'
      render()
      // Modal by hand rather than with showModal: the page of an extension, outside the
      // window, lays its settings over it and must stay usable. The rest is inert.
      document.body.append(backdrop)
      for (const node of document.body.children) {
        if (node === dialog || node === backdrop || node.inert || node.classList.contains('ardoisix-plugin-frame-settings')) continue
        node.inert = true
        inerted.push(node)
      }
      dialog.show()
      if (tab) content.querySelector('h3')?.focus()
      else search.focus()
    },
    close() { if (dialog?.open) dialog.close() },
    dispose() { if (dialog?.open) dialog.close(); leavePage(); leavePage = () => {}; for (const node of inerted.splice(0)) node.inert = false; lifetime.abort(); if (typeof unwatch === 'function') unwatch(); backdrop.remove(); dialog?.remove(); dialog = null },
    /**
     * One step back, as with the back button of a phone: from a section shown alone to the
     * list of sections, then out of the window. False when the window is closed.
     */
    back() {
      if (!dialog?.open) return false
      const up = content.querySelector('.ardoisix-settings-back')
      if (dialog.dataset.page === 'tab' && up?.offsetParent) up.click()
      else api.close()
      return true
    },
    /** A settings action run inside the window, without closing it. */
    inline: action => inlineActions[action],
    say(text) { if (status) status.textContent = text },
  }
  return api
}
