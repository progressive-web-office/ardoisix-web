// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later

function element(tag, properties = {}, ...children) {
  const node = Object.assign(document.createElement(tag), properties)
  node.append(...children.filter(child => child !== null && child !== undefined && child !== false))
  return node
}
const short = commit => typeof commit === 'string' && /^[0-9a-f]{7,40}$/.test(commit) ? commit.slice(0, 7) : 'inconnu'
const when = value => {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? String(value ?? 'inconnue') : date.toLocaleString('fr-FR')
}
const SYSTEMS = {macos: 'macOS', windows: 'Windows', linux: 'Linux', ios: 'iOS', android: 'Android'}

/** The details as text, to paste into a report. */
export function aboutText({about, provenance, build, vault, runtimeLabel, vaultLabel}) {
  return [
    `Ardoisix ${about?.version ?? '?'} (${short(provenance?.ardoisixCommit)}${provenance?.ardoisixModified ? ', modifié' : ''}, ${provenance?.assembled ?? '?'})`,
    `Système : ${SYSTEMS[about?.os] ?? about?.os ?? '?'} ${about?.arch ?? ''}`.trim(),
    runtimeLabel ?? `Tauri ${about?.tauri ?? '?'} · WebView ${about?.webview ?? '?'}`,
    `Interface : Progressive Web Office ${build?.version ?? '?'} (${short(provenance?.pwoDistributionCommit)}), prototype de notes ${short(provenance?.prototypeRevision)}`,
    vaultLabel ?? (vault ? `Coffre ouvert : ${vault.kind === 'folder' ? 'dossier Markdown' : 'coffre chiffré'}${vault.readOnly ? ', lecture seule' : ''}` : 'Aucun coffre ouvert'),
    `Navigateur : ${navigator.userAgent}`,
  ].join('\n')
}

export function createAboutWindow({details, links, iconSrc, appLabel = 'Ardoisix — application de bureau', description, privacyText, componentsText, openExternal = () => {}, copyText = text => navigator.clipboard.writeText(text)}) {
 let open = null
 async function show() {
  if (open?.isConnected) { if (!open.open) open.showModal?.(); open.scrollTop = 0; return open }
  const {about, provenance, build, vault} = details
  const {author, source: SOURCE, specification: SPECIFICATION, license: LICENSE, pwo: PWO, prototype: PROTOTYPE, changelog, issues} = links
  const link = (href, text) => href ? element('a', {href, textContent: text, target: '_blank', rel: 'noopener'}) : element('span', {textContent:text})
  const mono = node => { node.classList.add('mono'); return node }
  const facts = [
    ['Module principal', element('span', {textContent: appLabel})],
    ['Auteur', link(author?.[1], author?.[0] ?? 'inconnu')],
    ['Version', link(changelog, about?.version ?? 'inconnue')],
    ['Commit', mono(element('span', {textContent: short(provenance?.ardoisixCommit) + (provenance?.ardoisixModified ? ' (modifié)' : '')}))],
    ['Assemblé le', element('span', {textContent: when(provenance?.assembled)})],
    ['Licence', link(LICENSE, 'GNU AGPL-3.0-or-later')],
    ['Système', element('span', {textContent: `${SYSTEMS[about?.os] ?? about?.os ?? 'inconnu'} · ${about?.arch ?? ''}`})],
    ['Moteur', element('span', {textContent: details.runtimeLabel ?? `Tauri ${about?.tauri ?? '?'} · WebView ${about?.webview ?? '?'}`})],
    ['Interface', element('span', {},
      link(PWO, `Progressive Web Office ${build?.version ?? ''}`.trim()), provenance?.pwoDistributionCommit ? ' · ' : '',
      provenance?.pwoDistributionCommit ? mono(link(links.pwoCommit?.(provenance.pwoDistributionCommit), short(provenance.pwoDistributionCommit))) : null,
      build?.date ? ` · ${when(build.date)}` : '')],
    ...(PROTOTYPE ? [['Notes de PWO', element('span', {}, link(PROTOTYPE, 'Prototype de bureau'), provenance?.prototypeRevision ? ' · ' : '',
      provenance?.prototypeRevision ? mono(link(links.prototypeCommit?.(provenance.prototypeRevision), short(provenance.prototypeRevision))) : null,
      ` · ${provenance?.patches?.length ?? 0} adaptations`)]] : []),
    ['Coffre ouvert', element('span', {textContent: details.vaultLabel ?? (vault
      ? `${vault.kind === 'folder' ? 'Dossier Markdown, non chiffré' : 'Coffre chiffré'}${vault.readOnly ? ' · lecture seule' : ''}`
      : 'aucun')})],
  ]
  const components = build?.dependencies ?? []
  const table = components.length ? element('details', {className: 'ardoisix-about-deps'},
    element('summary', {textContent: `Composants libres de l’interface (${components.length})`}),
    element('table', {},
      element('thead', {}, element('tr', {}, ...['Composant', 'Version', 'Licence'].map(text => element('th', {scope: 'col', textContent: text})))),
      element('tbody', {}, ...components.map(item => element('tr', {},
        element('td', {}, item.url ? link(item.url, item.name) : item.name),
        mono(element('td', {textContent: item.version})),
        element('td', {textContent: item.license})))))) : null
  const copy = element('button', {type: 'button', className: 'secondary', textContent: 'Copier les détails',
    title: 'Copier la version et les détails du système, à coller dans un signalement'})
  copy.addEventListener('click', async () => {
    try { await copyText(aboutText(details)); copy.textContent = 'Détails copiés' }
    catch { copy.textContent = 'Copie impossible' }
  })
  const close = element('button', {type: 'button', textContent: 'Fermer'})
  const dialog = element('dialog', {className: 'ardoisix-about'},
    element('div', {className: 'ardoisix-about-head'},
      element('img', {src: iconSrc, alt: '', width: 64, height: 64}),
      element('div', {},
        element('h2', {textContent: 'Ardoisix'}),
        element('p', {className: 'hint', textContent:
          description ?? ('Notes libres sur votre appareil, en Markdown ou chiffrées, avec une synchronisation libre. Module principal de cette application, ' +
          'construit sur l’interface de notes de Progressive Web Office. Version alpha expérimentale, non auditée.')}))),
    element('dl', {className: 'ardoisix-about-facts'}, ...facts.flatMap(([term, value]) => [element('dt', {textContent: term}), element('dd', {}, value)])),
    element('ul', {className: 'ardoisix-about-links'},
      ...[[SOURCE, 'Code source'], [changelog, 'Nouveautés (journal des modifications)'], [issues, 'Signaler un problème'], [SPECIFICATION, 'Spécification et exigences']]
        .filter(([href]) => href).map(([href, label]) => element('li', {}, link(href, label)))),
    table,
    element('p', {className: 'hint', textContent:
      privacyText ?? ('Vos notes restent sur votre appareil : dans un coffre chiffré, ou en fichiers Markdown dans un dossier. Rien n’est envoyé ' +
      'sans votre choix (synchronisation, extensions autorisées à joindre un hôte) et l’application ne collecte aucune donnée d’usage.')}),
    element('p', {className: 'hint', textContent:
      componentsText ?? 'Construit avec des logiciels libres, notamment Rust, Tauri, Progressive Web Office, ProseMirror, MathLive et les composants ci-dessus.'}),
    element('div', {className: 'ardoisix-about-actions'}, copy, close))
  dialog.setAttribute('aria-label', 'À propos d’Ardoisix')
  close.addEventListener('click', () => dialog.close())
  // Links leave the application through the system's browser, also from the vault manager.
  dialog.addEventListener('click', event => {
    const target = event.target.closest?.('a[href]')
    if (!target) return
    event.preventDefault()
    event.stopPropagation()
    void openExternal(target.href)
  }, true)
  dialog.addEventListener('close', () => { dialog.remove(); open = null })
  document.body.append(dialog)
  open = dialog
  dialog.showModal()
  // The close button is last in a long dialog: focusing it must not scroll away
  // from the introduction when the window opens.
  close.focus({preventScroll: true})
  dialog.scrollTop = 0
  return dialog
}
 return {open: show, close() {open?.close()}, dispose() {if (open?.open) open.close(); open?.remove(); open = null}}
}
