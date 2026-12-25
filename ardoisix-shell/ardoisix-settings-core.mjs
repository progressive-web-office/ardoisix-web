// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later

export const TABS = [
  {id: 'general', label: 'Général'},
  {id: 'vault', label: 'Coffre'},
  {id: 'appearance', label: 'Apparence'},
  {id: 'interface', label: 'Interface'},
  {id: 'editor', label: 'Éditeur'},
  {id: 'files', label: 'Fichiers et liens'},
  {id: 'core', label: 'Modules principaux'},
  {id: 'community', label: 'Modules complémentaires'},
  {id: 'shortcuts', label: 'Raccourcis clavier'},
]

/**
 * Modules of Ardoisix itself, each turned on or off per vault (setting `disabledModules`):
 * when off, its panels, ribbon buttons and commands are gone.
 */
export const CORE_MODULES = [
  {id: 'calendar', label: 'Calendrier et notes du jour', panels: ['calendar'],
    description: 'Panneau Calendrier, note du jour et calendrier des événements.'},
  {id: 'graph', label: 'Graphe des notes', panels: ['graph', 'graph-global'],
    description: 'Graphe de tout le coffre, en fenêtre ou en panneau, et panneau Graphe local de la note ouverte.'},
  {id: 'backlinks', label: 'Liens entrants', panels: ['backlinks'],
    description: 'Panneau des notes qui citent la note ouverte.'},
  {id: 'outgoing', label: 'Liens sortants', panels: ['outgoing'],
    description: 'Panneau des notes et fichiers que cite la note ouverte, et des liens vers des notes absentes.'},
  {id: 'tags', label: 'Mots-clés', panels: ['tags'],
    description: 'Panneau des mots-clés du coffre avec leur nombre de notes.'},
  {id: 'properties', label: 'Toutes les propriétés', panels: ['properties'],
    description: 'Panneau des propriétés du coffre, de leurs valeurs et de leurs notes.'},
  {id: 'outline', label: 'Plan de la note', panels: ['outline'],
    description: 'Panneau des titres de la note ouverte.'},
  {id: 'stats', label: 'Statistiques du coffre', panels: ['stats'],
    description: 'Panneau des chiffres du coffre : notes, mots, tâches, liens, fichiers, activité par mois, notes les plus longues et les plus citées.'},
]

/** Core modules left on by `disabled` (identifiers turned off). */
export const moduleOn = (disabled, id) => !(Array.isArray(disabled) && disabled.includes(id))

/** The list of modules turned off once `id` is turned on or off. */
export function toggleModule(disabled, id, on) {
  const rest = (Array.isArray(disabled) ? disabled : []).filter(item => item !== id)
  return on ? rest : [...rest, id]
}

export const DEVICE_DEFAULTS = Object.freeze({attachmentOpen: 'tab', language: 'system', theme: 'system', style: 'slate', accent: null, customThemes: [], customStyle: null, startRecent: true, textSize: 16, inkWidth: 'full', embedBackground: 'light', zoom: 100, ribbon: true, ribbonLayout: null, ribbonHidden: [], markdownSyntax: true,
  formatBar: 'always', formatBarItems: null, autosave: true, baseBlocks: 'auto', manyuiTags: false})
export const VAULT_DEFAULTS = Object.freeze({
  sort: 'asc', autoReveal: true, showWikiBrackets: false, readableLineLength: true, lineWidth: 88, lockAfterMinutes: 0, newNoteTemplate: '', newNoteFolder: '', templatesFolder: '', recentCount: 20, backlinksInNote: true, disabledModules: [],
  dailyFolder: 'Daily notes', dailyFormat: 'YYYY/MM/YYYY-MM-DD', dailyHeading: 'full', dailyTemplate: '',
  attachmentLocation: 'root', attachmentFolder: 'Attachments', attachmentSubfolder: 'Attachments', sketchLocation: 'file',
})

const encryptedOnly = context => context.kind === 'encrypted'
const folderOnly = context => context.kind === 'folder'
// The self-update exists on the native builds that can replace themselves from the forge:
// Android, and the desktop (Windows, macOS, Linux). Not a desktop browser, not iOS.
const canSelfUpdate = context => context.android === true || context.desktop === true

/** Settings of core modules, shown under their module while it is on. */
const MODULE_ROWS = [
  {id: 'manyuiTags', requires: 'tags', scope: 'device', type: 'toggle', label: 'Panneaux ManyUI (expérimental)',
    description: 'Dessine les panneaux des mots-clés et des liens sortants avec ManyUI-rs. Si son paquet manque ou refuse un panneau, le panneau habituel revient.'},
  {id: 'dailyFolder', requires: 'calendar', scope: 'vault', type: 'folder', label: 'Dossier des notes du jour',
    placeholder: 'Racine du coffre',
    description: 'Dossier où le calendrier crée et retrouve les notes du jour (majuscules indifférentes) ; vide pour la racine du coffre. Les notes du jour rangées dans ses sous-dossiers sont aussi retrouvées.'},
  {id: 'dailyFormat', requires: 'calendar', scope: 'vault', type: 'text', label: 'Nom des notes du jour',
    placeholder: 'YYYY/MM/YYYY-MM-DD',
    description: 'Format de date : YYYY année · MM mois · DD jour · ww semaine · MMMM nom du mois · dddd nom du jour · [texte] tel quel · / crée des sous-dossiers.'},
  {id: 'dailyHeading', requires: 'calendar', scope: 'vault', type: 'choice', label: 'Titre des notes du jour',
    description: 'Titre écrit en tête d’une nouvelle note du jour ({{heading}} dans un modèle).',
    options: [['full', 'Jour complet (jeudi 10 décembre 2026)'], ['long', 'Date longue (10 décembre 2026)'],
      ['medium', 'Date courte (10 déc. 2026)'], ['YYYY-MM-DD', 'Date ISO (2026-12-10)']]},
  {id: 'dailyTemplate', requires: 'calendar', scope: 'vault', type: 'note', label: 'Modèle des notes du jour',
    none: 'Modèle intégré', description: 'Note dont le texte commence chaque note du jour ; sans modèle, des propriétés de date et le titre du jour.'},
]

/**
 * Rows of the settings window. `scope` tells where a value is stored: `device` for this
 * installation, `vault` inside the open vault. `info` rows show a value, `action` rows run
 * a command supplied by the application.
 */
export const ROWS = [
  {id: 'attachmentOpen', tab: 'files', section: 'Ouverture des liens', scope: 'device', type: 'choice',
    label: 'Ouvrir les fichiers du coffre', description: 'Destination des liens vers les images matricielles, les sons et les vidéos.',
    options: [['tab', 'Dans un onglet Ardoisix'], ['system', 'Dans l’application du système'], ['download', 'Télécharger une copie']]},

  {id: 'version', tab: 'general', section: 'Application', type: 'info', label: 'Version',
    description: 'Version alpha expérimentale et non auditée : gardez une copie de vos notes importantes ailleurs.',
    value: context => context.version || 'inconnue'},
  {id: 'buildCommit', tab: 'general', section: 'Application', type: 'info', label: 'Commit',
    description: 'Révision des sources utilisées pour assembler l’interface.',
    value: context => `${context.provenance?.ardoisixCommit || 'inconnu'}${context.provenance?.ardoisixModified ? ' (modifié)' : ''}`},
  {id: 'assembledAt', tab: 'general', section: 'Application', type: 'info', label: 'Interface assemblée le',
    description: 'Date et heure locales de l’assemblage de cette interface.',
    value: context => {
      const source = context.provenance?.assembled
      const date = source ? new Date(source) : null
      return date && !Number.isNaN(date.getTime()) ? date.toLocaleString(undefined, {year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', second:'2-digit'}) : 'inconnue'
    }},
  {id: 'buildSystem', tab: 'general', section: 'Application', type: 'info', label: 'Système',
    description: 'Système et architecture de l’application.',
    value: context => context.about?.os ? `${context.about.os} · ${context.about.arch || '?'}` : 'inconnu'},
  {id: 'buildEngine', tab: 'general', section: 'Application', type: 'info', label: 'Moteur',
    description: 'Versions de Tauri et de la vue Web utilisées.',
    value: context => context.runtimeLabel || `Tauri ${context.about?.tauri || '?'} · WebView ${context.about?.webview || '?'}`},
  {id: 'buildInterface', tab: 'general', section: 'Application', type: 'info', label: 'Interface PWO',
    description: 'Version et révision de l’interface intégrée.',
    value: context => `${context.build?.version || '?'} · ${context.provenance?.pwoDistributionCommit || 'inconnu'}`},
  {id: 'language', tab: 'general', section: 'Application', scope: 'device', type: 'choice', label: 'Langue',
    description: 'Langue de l’interface. Système suit la langue de l’appareil, ou l’anglais si ce n’est ni le français ni l’anglais. Les notes ne sont jamais traduites.',
    options: [['system', 'Système'], ['fr', 'Français'], ['en', 'English']]},
  {id: 'appUpdate', tab: 'general', section: 'Mise à jour de l’application', type: 'view', view: 'update', when: canSelfUpdate,
    label: 'Mise à jour de l’application',
    description: 'Télécharge et installe la dernière version depuis la forge. Expérimental, réservé aux versions installées (Windows, macOS, Linux, Android) ; sur Android l’installation demande votre confirmation, sur ordinateur l’application redémarre sur la nouvelle version.'},
  {id: 'updateSource', tab: 'general', section: 'Mise à jour de l’application', type: 'info', when: canSelfUpdate,
    label: 'Source des mises à jour', description: 'Manifeste HTTPS du canal utilisé par cette installation.',
    value: context => context.updateSource || 'Indisponible sur cette plateforme'},

  {id: 'vaultName', tab: 'vault', section: 'Coffre ouvert', type: 'info', label: 'Nom',
    description: 'Nom du coffre ou du dossier ouvert.', value: context => context.name},
  {id: 'vaultKind', tab: 'vault', section: 'Coffre ouvert', type: 'info', label: 'Type',
    description: 'Un coffre chiffré ne contient aucun titre ni texte de note en clair ; un dossier Markdown reste lisible par d’autres applications.',
    value: context => context.storageLabel || (context.kind === 'folder' ? 'Dossier Markdown non chiffré' : 'Coffre chiffré')},
  {id: 'lockAfterMinutes', tab: 'vault', section: 'Sécurité', scope: 'vault', type: 'choice', when: encryptedOnly,
    label: 'Verrouiller après inactivité',
    description: 'Verrouille le coffre lorsque l’application n’est pas utilisée pendant cette durée. La note ouverte est enregistrée avant ; le secret de récupération est ensuite demandé.',
    options: [[0, 'Jamais'], [5, '5 minutes'], [15, '15 minutes'], [30, '30 minutes'], [60, '1 heure'], [240, '4 heures']]},
  {id: 'syncWebdav', tab: 'vault', section: 'Synchronisation (WebDAV)', type: 'view', view: 'sync', when: folderOnly,
    label: 'Synchronisation WebDAV',
    description: 'Synchronise ce dossier Markdown avec un serveur WebDAV par HTTPS. Expérimental : gardez une copie de vos notes importantes ailleurs. Le mot de passe est enregistré sur cet appareil et n’est jamais affiché.', warning: true},
  {id: 'switchVault', tab: 'vault', section: 'Coffres', type: 'action', label: 'Changer de coffre',
    description: 'Ferme ce coffre et revient à la liste des coffres.', action: 'switchVault', button: 'Changer…'},
  {id: 'forgetVaults', tab: 'vault', section: 'Coffres', type: 'action', label: 'Oublier les autres coffres',
    description: 'Retire de la liste de cet appareil tous les coffres sauf celui-ci ; leurs fichiers ne sont pas supprimés.', action: 'forgetVaults', button: 'Oublier…'},
  {id: 'exportNew', tab: 'vault', section: 'Exporter et importer', type: 'action', label: 'Exporter en Markdown',
    description: 'Écrit toutes les notes dans un nouveau dossier. Attention : cette copie n’est pas chiffrée.', action: 'exportNew', button: 'Exporter…', warning: true},
  {id: 'exportMerge', tab: 'vault', section: 'Exporter et importer', type: 'action', label: 'Enregistrer dans un dossier Markdown',
    description: 'Ajoute les notes à un dossier Markdown existant sans écraser ses fichiers. Attention : cette copie n’est pas chiffrée.', action: 'exportMerge', button: 'Enregistrer…', warning: true},
  {id: 'import', tab: 'vault', section: 'Exporter et importer', type: 'action', label: 'Importer un dossier Markdown',
    description: 'Crée une note par fichier Markdown ; les notes existantes sont conservées.', action: 'import', button: 'Importer…'},
  ...CORE_MODULES.flatMap(module => [{id: `module-${module.id}`, tab: 'core', section: module.label, scope: 'modules', type: 'module',
    module: module.id, label: module.label, description: module.description},
  ...MODULE_ROWS.filter(row => row.requires === module.id).map(row => ({...row, tab: 'core', section: module.label}))]),
  {id: 'bundledTitleFilter', tab: 'community', section: 'Modules disponibles', type: 'action', label: 'Filtre de titres',
    description: 'Vue intégrée au carnet. Son activation permet de rechercher les titres autorisés dans le coffre ouvert.',
    when: context => context.bundledTitleFilter === true, action: 'openTitleFilter', button: 'Gérer le filtre de titres…'},
  {id: 'installedExtensions', tab: 'community', section: 'Extensions installées', type: 'view', view: 'extensions', label: 'Extensions installées',
    description: 'Extensions écrites pour l’interface de plugins d’origine. Chacune s’exécute dans une page isolée, sans accès aux clés du coffre ni aux fichiers, et sans réseau sauf vers les hôtes que vous autorisez. Activée, elle ne lit les notes de ce coffre qu’après votre accord, et reçoit alors leur texte en clair : n’installez que des extensions de confiance.', warning: true},
  {id: 'installExtensionLink', tab: 'community', section: 'Installer', type: 'view', view: 'link', label: 'Installer une extension depuis un lien',
    description: 'Adresse d’un dépôt GitHub ou d’une de ses versions publiées. Ardoisix télécharge seulement manifest.json, main.js et styles.css depuis GitHub, puis vous présente leur provenance, leurs empreintes et leurs risques avant toute installation.'},
  {id: 'installExtensionFolder', tab: 'community', section: 'Installer', type: 'action', label: 'Installer une extension depuis un dossier',
    description: 'Dossier contenant manifest.json, main.js et éventuellement styles.css. L’extension est installée désactivée, sans accès aux notes ni au réseau.',
    action: 'installExtensionFolder', button: 'Depuis un dossier…'},
  {id: 'extensionCatalog', tab: 'community', section: 'Extensions proposées', type: 'view', view: 'catalog', label: 'Extensions proposées',
    description: 'Versions vérifiées par leur empreinte SHA-256. Une extension installée reste désactivée, sans accès aux notes ni au réseau, jusqu’à votre accord.'},

  {id: 'style', tab: 'appearance', section: 'Thème', scope: 'device', type: 'themes', label: 'Thème de l’interface',
    description: 'Couleurs de toute l’interface ; chaque thème existe en clair et en sombre. Encre offre un contraste élevé.'},
  {id: 'customThemes', tab: 'appearance', section: 'Thème', scope: 'device', type: 'themeTools', label: 'Thèmes personnels',
    description: 'Créez un thème à partir d’un nom, d’une couleur de base et d’une couleur d’accent, ou importez un fichier de thème. Exportez le thème affiché, accent compris, pour le modifier ou le partager.'},
  {id: 'theme', tab: 'appearance', section: 'Thème', scope: 'device', type: 'choice', label: 'Clair ou sombre',
    description: 'Suit le réglage du système, ou force le mode clair ou sombre.',
    options: [['system', 'Système'], ['light', 'Clair'], ['dark', 'Sombre']]},
  {id: 'accent', tab: 'appearance', section: 'Thème', scope: 'device', type: 'accent', label: 'Couleur d’accent',
    description: 'Remplace la couleur d’accent du thème. Sa luminosité est ajustée pour que le texte reste lisible.'},
  {id: 'textSize', tab: 'appearance', section: 'Texte', scope: 'device', type: 'range', label: 'Taille du texte des notes',
    description: 'Taille du texte dans l’éditeur et en lecture.', min: 12, max: 24, step: 1, unit: 'px'},
  {id: 'inkWidth', tab: 'appearance', section: 'Inclusions', scope: 'device', type: 'choice', label: 'Largeur par défaut des croquis',
    description: 'Largeur des croquis liés ; le bouton sur chaque croquis permet de la modifier pour la session.',
    options: [['full', 'Pleine largeur'], ['natural', 'Taille naturelle']]},
  {id: 'embedBackground', tab: 'appearance', section: 'Inclusions', scope: 'device', type: 'choice', label: 'Fond des images incluses',
    description: 'Fond derrière les zones transparentes des images et croquis ; le fichier ne change pas.',
    options: [['light', 'Clair'], ['dark', 'Sombre'], ['system', 'Système']]},
  {id: 'zoom', tab: 'interface', section: 'Affichage', scope: 'device', type: 'choice', label: 'Zoom de l’interface',
    description: 'Agrandit ou réduit toute l’interface.',
    options: [[80, '80 %'], [90, '90 %'], [100, '100 %'], [110, '110 %'], [125, '125 %'], [150, '150 %']]},
  {id: 'startRecent', tab: 'interface', section: 'Page d’accueil', scope: 'device', type: 'toggle', label: 'Notes modifiées récemment',
    description: 'Liste les dernières notes modifiées sous les actions de la page affichée quand aucune note n’est ouverte.'},
  {id: 'ribbon', tab: 'interface', section: 'Ruban', scope: 'device', type: 'toggle', label: 'Ruban',
    description: 'Colonne d’icônes le long du bord gauche de la fenêtre : recherche, note du jour, calendrier, nouvelle note, palette de commandes, panneaux, extensions et paramètres.'},
  {id: 'ribbonLayout', tab: 'interface', section: 'Ruban', scope: 'device', type: 'ribbon', label: 'Boutons et dossiers du ruban',
    description: 'Ordre des boutons, ceux qui sont affichés, et des dossiers (jusqu’à trois niveaux) affichés comme un bouton qui ouvre leur menu. Une extension qui ajoute au moins trois boutons les range d’abord dans un dossier à son nom.'},
  {id: 'leftPanel', tab: 'interface', section: 'Panneaux', scope: 'layout', type: 'toggle', label: 'Panneau latéral gauche',
    description: 'Affiche les panneaux ancrés à gauche. Faites glisser l’onglet d’un panneau vers l’autre côté, ou en haut ou en bas d’un groupe pour l’empiler dans un nouveau groupe.'},
  {id: 'rightPanel', tab: 'interface', section: 'Panneaux', scope: 'layout', type: 'toggle', label: 'Panneau latéral droit',
    description: 'Affiche les panneaux ancrés à droite (liens entrants, plan de la note, vues des extensions…).'},
  {id: 'resetLayout', tab: 'interface', section: 'Panneaux', type: 'action', label: 'Disposition par défaut',
    description: 'Remet chaque panneau à sa place et à sa largeur d’origine.', action: 'resetLayout', button: 'Rétablir'},

  {id: 'readableLineLength', tab: 'editor', section: 'Affichage', scope: 'vault', type: 'toggle', label: 'Longueur de ligne lisible',
    description: 'Limite la largeur du texte pour faciliter la lecture ; désactivé, le texte occupe toute la largeur.'},
  {id: 'lineWidth', tab: 'editor', section: 'Affichage', scope: 'vault', type: 'range', label: 'Largeur de ligne lisible',
    description: 'Nombre de caractères par ligne, environ, quand la longueur de ligne lisible est activée.', min: 50, max: 160, step: 2, unit: 'caractères'},
  {id: 'markdownSyntax', tab: 'editor', section: 'Affichage', scope: 'device', type: 'toggle', label: 'Syntaxe Markdown du paragraphe actif',
    description: 'Édition hybride : le paragraphe où se trouve le curseur montre sa syntaxe Markdown (## d’un titre, ** du gras, [[ ]] d’un lien…) ; les autres restent mis en forme.'},
  {id: 'baseBlocks', tab: 'editor', section: 'Affichage', scope: 'device', type: 'choice', label: 'Blocs base dans l’éditeur visuel',
    description: 'Automatique montre la vue d’un bloc ```base (tableau, cartes, liste) et son YAML quand vous placez le curseur dedans ou cliquez sur ✎ ; YAML montre toujours le YAML.',
    options: [['auto', 'Automatique'], ['source', 'YAML']]},
  {id: 'autosave', tab: 'editor', section: 'Enregistrement', scope: 'device', type: 'toggle', label: 'Enregistrement automatique',
    description: 'Enregistre la note peu après chaque modification, en quittant la note et quand la fenêtre perd le focus ; Ctrl+S (⌘S) enregistre aussitôt.'},
  {id: 'formatBar', tab: 'editor', section: 'Barre de mise en forme', scope: 'device', type: 'choice', label: 'Barre de mise en forme',
    description: 'Barre d’outils du mode Visuel (styles, gras, listes, liens vers les notes…), affichée au-dessus de la note, ou seulement quand le curseur est dans la note. Sur un téléphone, pendant la saisie, elle se place juste au-dessus du clavier.',
    options: [['always', 'Toujours'], ['typing', 'Pendant la saisie'], ['hidden', 'Masquée']]},
  {id: 'formatBarItems', tab: 'editor', section: 'Barre de mise en forme', scope: 'device', type: 'tools', label: 'Outils de la barre',
    description: 'Cochez les outils à afficher ; ↑ et ↓ changent leur ordre dans la barre.'},
  {id: 'showWikiBrackets', tab: 'editor', section: 'Liens', scope: 'vault', type: 'toggle', label: 'Afficher les doubles crochets des wikiliens',
    description: 'Montre [[ et ]] autour des liens entre notes en édition visuelle.'},
  {id: 'backlinksInNote', tab: 'editor', section: 'Liens', scope: 'vault', type: 'toggle', label: 'Liens entrants en fin de note',
    description: 'Affiche sous le texte de chaque note les notes qui la citent, avec les lignes où elles la citent.'},

  {id: 'sort', tab: 'files', section: 'Explorateur', scope: 'vault', type: 'choice', label: 'Ordre des notes',
    description: 'Ordre des notes et des dossiers dans l’explorateur.', options: [['asc', 'Nom croissant'], ['desc', 'Nom décroissant']]},
  {id: 'autoReveal', tab: 'files', section: 'Explorateur', scope: 'vault', type: 'toggle', label: 'Révéler automatiquement la note active',
    description: 'Déplie les dossiers et sélectionne la note ouverte dans l’explorateur.'},
  {id: 'recentCount', tab: 'files', section: 'Notes récentes', scope: 'vault', type: 'choice', label: 'Notes récemment modifiées',
    description: 'Nombre de notes modifiées en dernier proposées par un nouvel onglet (+) et par la page d’accueil. Leur liste est gardée dans le coffre.',
    options: [[0, 'Aucune'], [10, '10'], [20, '20'], [30, '30'], [50, '50'], [100, '100']]},
  {id: 'clearRecent', tab: 'files', section: 'Notes récentes', type: 'action', label: 'Vider la liste des notes récentes',
    description: 'Oublie les notes modifiées en dernier ; les notes elles-mêmes sont conservées.', action: 'clearRecent', button: 'Vider'},
  {id: 'newNoteFolder', tab: 'files', section: 'Nouvelles notes', scope: 'vault', type: 'folder', label: 'Dossier des nouvelles notes',
    description: 'Où va une note créée par le bouton Nouvelle note quand aucun dossier n’est sélectionné dans la liste. Vide : la racine du coffre.', placeholder: 'Inbox'},
  {id: 'templatesFolder', tab: 'files', section: 'Modèles', scope: 'vault', type: 'folder', label: 'Dossier des modèles',
    description: 'Ses notes sont proposées en premier pour insérer un modèle ou en choisir un. Vide : un dossier nommé Modèles ou Templates, même précédé d’un emoji.', placeholder: 'Modèles'},
  {id: 'newNoteTemplate', tab: 'files', section: 'Nouvelles notes', scope: 'vault', type: 'note', label: 'Modèle des nouvelles notes',
    description: 'Note dont le texte commence chaque nouvelle note (bouton Nouvelle note ou lien vers une note absente). Champs remplacés : {{title}}, {{date}}, {{date:FORMAT}}, {{time}}, {{heading}}.'},
  {id: 'sketchLocation', tab: 'files', section: 'Croquis', scope: 'vault', type: 'choice', label: 'Emplacement des croquis', when: context => context.sketch === true,
    description: 'Un fichier InkML lié à la note, ou un bloc InkML dans la note. Un dessin contenant des formes ou du texte est conservé en SVG.',
    options: [['file', 'Dans un fichier lié à la note'], ['note', 'Dans la note (bloc InkML)']]},
  {id: 'attachmentLocation', tab: 'files', section: 'Fichiers insérés', scope: 'vault', type: 'choice', label: 'Emplacement des fichiers insérés',
    description: 'Où vont les images, sons, vidéos et documents PDF collés ou déposés dans une note.',
    options: [['root', 'À la racine du coffre'], ['folder', 'Dans le dossier indiqué ci-dessous'],
      ['noteFolder', 'Dans le dossier de la note'], ['noteSubfolder', 'Dans un sous-dossier du dossier de la note']]},
  {id: 'attachmentFolder', tab: 'files', section: 'Fichiers insérés', scope: 'vault', type: 'folder', label: 'Dossier des fichiers insérés',
    description: 'Utilisé quand l’emplacement est « Dans le dossier indiqué ». Vide : la racine du coffre.', placeholder: 'Attachments'},
  {id: 'attachmentSubfolder', tab: 'files', section: 'Fichiers insérés', scope: 'vault', type: 'text', label: 'Nom du sous-dossier',
    description: 'Utilisé quand l’emplacement est « Dans un sous-dossier » : créé à côté de la note s’il n’existe pas.', placeholder: 'Attachments'},

  ...[
    ['findNote', 'Rechercher une note', 'K'],
    ['newNote', 'Nouvelle note', 'N'],
    ['newTab', 'Nouvel onglet', 'T'],
    ['goToFile', 'Aller au fichier', 'O'],
    ['findInNote', 'Chercher dans la note', 'F'],
    ['closeTab', 'Fermer l’onglet', 'W'],
    ['dailyNote', 'Ouvrir la note du jour', 'D'],
    ['saveNote', 'Enregistrer la note', 'S'],
    ['openSettings', 'Ouvrir les paramètres', ','],
    ['commandPalette', 'Palette de commandes', 'P'],
    ['insertEquation', 'Insérer une équation', 'Shift+M'],
    ['insertDisplayEquation', 'Insérer une équation centrée', 'Shift+E'],
    ['modeVisual', 'Mode Visuel', '1'],
    ['modeCode', 'Mode Markdown (modifier le code)', '2'],
    ['modeReading', 'Mode Lecture', '3'],
  ].map(([id, label, key]) => ({id, tab: 'shortcuts', section: 'Commandes', type: 'shortcut', label, key,
    description: 'Raccourci actuel. La modification des raccourcis arrivera plus tard.'})),
]

const DEFAULTS = {...DEVICE_DEFAULTS, ...VAULT_DEFAULTS}

export function defaultValue(row) {
  return DEFAULTS[row.id]
}

/** Rows visible for this vault, in catalogue order. */
export function visibleRows(context) {
  return ROWS.filter(row => !row.when || row.when(context)).flatMap(row => {
    if (row.id !== 'attachmentOpen') return [row]
    const options = row.options.filter(([id]) => context?.attachmentModes?.includes(id))
    return options.length > 1 ? [{...row, options}] : []
  })
}

export function rowsOfTab(tab, context) {
  return visibleRows(context).filter(row => row.tab === tab)
}

/**
 * Entries of the settings sidebar: the options, then a heading per kind of module with
 * its overview and one entry per core module or installed extension (`{id, name}`).
 */
export function settingsNavigation(extensions = []) {
  return [
    {heading: 'Options', items: TABS.filter(tab => tab.id !== 'core' && tab.id !== 'community')},
    {heading: 'Modules principaux', items: [{id: 'core', label: 'Tous les modules'},
      ...CORE_MODULES.map(module => ({id: `module:${module.id}`, label: module.label}))]},
    {heading: 'Modules complémentaires', items: [{id: 'community', label: 'Installer et gérer'},
      ...extensions.map(plugin => ({id: `extension:${plugin.id}`, label: plugin.name, extension: plugin.id}))]},
  ]
}

/**
 * Rows of a settings page: a tab, the overview of the core modules (their switches), or
 * the page of one core module (`module:<id>`), its switch then its settings.
 */
export function pageRows(page, context) {
  if (page === 'core') return rowsOfTab('core', context).filter(row => row.type === 'module')
  if (page.startsWith('module:')) {
    const id = page.slice('module:'.length)
    return rowsOfTab('core', context).filter(row => row.module === id || row.requires === id)
      .map(row => ({...row, section: row.type === 'module' ? 'Activation' : 'Réglages'}))
  }
  return rowsOfTab(page, context)
}

/** Fold case and accents so that « theme » finds « Thème ». */
export function fold(text) {
  return String(text).normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
}

/** Rows whose name, description, section or tab contains every word of `query`. */
export function searchRows(query, context) {
  const words = fold(query).split(/\s+/).filter(Boolean)
  if (!words.length) return []
  const tabs = new Map(TABS.map(tab => [tab.id, tab.label]))
  return visibleRows(context).filter(row => {
    const text = fold([row.label, row.description, row.section, tabs.get(row.tab)].join(' '))
    return words.every(word => text.includes(word))
  })
}

/** Shortcut text for this platform: ⌘ on Apple systems, Ctrl elsewhere. */
export function shortcutLabel(key, apple) {
  const parts = key.split('+')
  const last = parts.pop().toUpperCase()
  if (!apple) return ['Ctrl', ...parts, last].join('+')
  const symbols = {Shift: '⇧', Alt: '⌥'}
  return ['⌘', ...parts.map(part => symbols[part] ?? part), last].join(' ')
}
