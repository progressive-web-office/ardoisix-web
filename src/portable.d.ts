/** Browser/WebView codec for a single notes/1 document held in memory. */
export declare const PORTABLE_LIMIT: number
export declare class PortableError extends Error { readonly code: string }
export interface PortableNote {noteId:string; path:string; revision:string}
export interface PortableDocument {
  readonly name: string
  list(): PortableNote[]
  read(noteId:string): ({kind:'opened';source:string} & PortableNote) | {kind:'refused'}
  create(path:string,source?:string): ({kind:'created'} & PortableNote) | {kind:'invalid'|'exists'}
  write(note:{noteId:string;baseRevision:string;source:string}): {kind:'saved';revision:string} | {kind:'refused'|'conflict'}
  exportBytes(options?:{signal?:AbortSignal}):Promise<Uint8Array>
  lock():void
}
export declare function createPortableVault(name:string,password:string,options?:{signal?:AbortSignal}):Promise<PortableDocument>
export declare function openPortableVault(bytes:Uint8Array,password:string,options?:{signal?:AbortSignal}):Promise<PortableDocument>
