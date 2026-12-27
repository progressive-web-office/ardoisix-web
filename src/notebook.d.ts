export interface WorkspaceNote {noteId:string; path:string}
export interface WorkspaceHost {
  list(): WorkspaceNote[]
  openVaultActions?(): void
  documentKinds?: string[]
  attachmentModes?: ('tab'|'download')[]
  getAttachmentMode?(): 'tab'|'download'
  setAttachmentMode?(mode:'tab'|'download'):boolean
  readAttachment?(note:string,reference:string):Promise<{path:string;mediaType:string;bytes:Uint8Array}|undefined>
  downloadAttachment?(note:string,reference:string,valid:()=>boolean):Promise<boolean>
  resolveImage?(note:string,reference:string):{name:string;mediaType:string;data:Uint8Array}|undefined
  canMutateNote?(id:string):boolean
  renameNote?(args:{noteId:string;baseRevision:string;name:string}): Promise<{kind:string;noteId?:string;revision?:string;path?:string}>
  deleteDrawingFile?(args:{noteId:string;baseRevision:string}):Promise<{kind:string}>
  createDrawingFile?(path:string,source:string,origin:{noteId:string;baseRevision:string}): Promise<{kind:string;path?:string}>
  createDocument?(path:string,source:string): Promise<{kind:string;noteId?:string;path?:string;revision?:string}>
  queryBase?(definition:string,options:{view?:string;path?:string}):Promise<unknown>
  listIndexable(): string[]
  read(id:string): ({kind:'opened'; source:string; revision:string} & WorkspaceNote) | {kind:'refused'}
  write(note:{noteId:string;baseRevision:string;source:string}): Promise<{kind:string;revision?:string}>
  create(title:string): Promise<({kind:'created';revision:string} & WorkspaceNote) | {kind:'invalid'|'exists'|'conflict'}>
  /** The settings the vault keeps (WEB-020): how many recent notes to offer and the notes edited last, the latest first. */
  vaultSettings?(): {recentCount:number;recentNotes:string[]}
  setVaultSettings?(patch:{recentCount?:number;recentNotes?:string[]}): Promise<{kind:'saved'|'invalid'|'conflict'|'refused'}>
}
/** What the host tells about itself (EMBED-032); `protection` chooses the texts it does not give. */
export interface WorkspaceProfile {
  title?: string
  scope?: string
  about?: string
  description?: string
  labels?: {saved?: string; draft?: string}
  canCreateVaults?: boolean
}
/** A view for a kind of file shown as a view rather than as text (EMBED-037). */
export interface WorkspaceFileView {
  kind: string
  test(path: string): boolean
  /** Draw the file; report a change as its new text. The function returned, if any, releases the view. */
  show(element: HTMLElement, file: {source: string; path: string; changed(text: string): void}): void | (() => void)
}
/** What the host supplies for its notes (EMBED-034). Each hook receives the path of the note it serves. */
export interface WorkspaceCapabilities {
  readOnly?: boolean
  linkPreview?: boolean
  autosave?(noteId: string, save: () => Promise<boolean> | false, dirty: () => boolean): void
  embedFile?(target: string, path: string): Promise<unknown>
  renderEmbed?(target: string, bytes: Uint8Array, info: unknown, path: string): unknown
  linkedFiles?(path: string): unknown
  /** Return true when the host opens the link itself. */
  openLink?(href: string, path: string): boolean
  /** Return true where a pasted or dropped file is inserted. */
  insertsFiles?(target: EventTarget | null): boolean
  propertyNotes?(paths: string[]): Promise<string[]> | string[]
  propertyValues?(name: string): Promise<string[]> | string[]
  markdownOptions?(path: string): object | undefined
  readerImages?(doc: unknown, path: string): ((source: string) => string | undefined) | undefined
  codeRendered?(fragment: DocumentFragment, infos: (string | null)[], path: string): void
  readerRendered?(fragment: DocumentFragment, path: string): void
  editorMounted?(editor: unknown, fileName: () => string): void
  fileViews?: WorkspaceFileView[]
  /** Incoming links from the host's link index (EMBED-035); null when it cannot answer. */
  backlinks?(path: string): Promise<{path: string; contexts: string[]}[] | null>
  /** Path a wiki link leads to, undefined for a missing note (EMBED-035). */
  resolveWiki?(target: string, from: string): Promise<string | undefined>
  /** A click on a wiki link in the visual editor opens the note; Alt+click shows the link panel. */
  followWikiLinks?: boolean
  /** The settings button opens the host's settings instead of the notebook's preferences (EMBED-033). */
  openSettings?(): void
  /** The command palette button and shortcut open the host's palette instead of the notebook's (EMBED-033). */
  openCommands?(): void
  /** Called after the user changes a setting in the notebook; not after `pane.configure` (EMBED-033). */
  configured?(patch: object): void
  /** true: the notebook leaves its side panels where the host docked them (EMBED-033). */
  hostPanels?: boolean
  /** false: the notebook mounts none of its own extensions (EMBED-033). */
  extensions?: boolean
  /** Paths of the notes edited last, listed first by the tab chooser (NOTE-013). */
  recentNotes?(): string[]
  /** Largest number of notes the note search offers (NOTE-013). */
  noteSearchLimit?: number
  /** Return true when the host opens a note's link (without Alt) as a file tab, through `pane.openAttachment` (EMBED-036). */
  openAttachmentLink?(href: string, path: string): boolean
}
/** A host pane for a file that is not a note, shown in a note tab (EMBED-036). */
export interface WorkspaceFilePane {
  element: HTMLElement
  /** false once the pane is gone; true when absent. */
  alive?(): boolean
  destroy?(): void
  focus?(): void
  /** Another tab is shown; the pane is shown again as it was. */
  suspend?(): void
}
export interface WorkspacePane {
  prepareLeave(): Promise<{ok:boolean;message?:string}>
  dispose(): void
  handleShortcut?(event: KeyboardEvent): boolean
  currentNote?(): string|undefined
  openNote?(path:string): Promise<unknown>
  /** Open a host pane for a file in a note tab; false when refused, the caller keeping its pane (EMBED-036). */
  openAttachment?(path: string, pane: WorkspaceFilePane, valid?: () => boolean): Promise<boolean>
  /** The controller of EMBED-032. */
  notes?(): string[]
  idOf?(path: string): string|undefined
  reveal?(path: string): Promise<unknown>
  inspect?(path: string): Promise<{ok:true;token:{noteId:string;baseRevision:string};actions:string[]}|{ok:false;message:string}>
  run?(action: string, path: string, token: {noteId:string;baseRevision:string}, name?: string): Promise<{ok:boolean;message?:string;focusPath?:string}>
  canUpdate?(): boolean
  sync?(): Promise<void>
  reload?(paths: string[]): Promise<void>
  newNoteIn?(folder: string): void
  configure?(patch: object): Promise<{ok:boolean;message?:string}>
  changeFolder?(from: string, action: 'rename'|'delete', perform: () => Promise<unknown>): Promise<{ok:boolean;message?:string;result?:unknown}>
}
export type MountWorkspace=(container:HTMLElement,options:{host:WorkspaceHost;name:string;protection:'clear'|'encrypted';profile?:WorkspaceProfile;capabilities?:WorkspaceCapabilities})=>Promise<WorkspacePane>
/** Mount the French-language notebook on a dedicated browser page. */
export function mountNotebook(root: HTMLElement, options?: {home?: string;initialVaultId?:string;mountWorkspace?:MountWorkspace}): Promise<void>
