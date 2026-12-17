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
}
export interface WorkspacePane {
  prepareLeave(): Promise<{ok:boolean;message?:string}>
  dispose(): void
  handleShortcut?(event: KeyboardEvent): boolean
  currentNote?(): string|undefined
  openNote?(path:string): Promise<unknown>
}
export type MountWorkspace=(container:HTMLElement,options:{host:WorkspaceHost;name:string;protection:'clear'|'encrypted'})=>Promise<WorkspacePane>
/** Mount the French-language notebook on a dedicated browser page. */
export function mountNotebook(root: HTMLElement, options?: {home?: string;initialVaultId?:string;mountWorkspace?:MountWorkspace}): Promise<void>
