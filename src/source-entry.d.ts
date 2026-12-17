export type SourceEntry={kind:'file'|'directory';path:string}
type Result<T>={ok:true;value:T}|{ok:false;error:string}
export function sourceTree():Promise<{
  prepare(entries:SourceEntry[]):{ok:true;index:{resolve(note:string,reference:string):Result<{path:string;fragment:string|null}>;resolveWindowsImage(note:string,reference:string):Result<{path:string;fragment:string|null}>;dispose():void}}|{ok:false;error:string}
}>
export function importSourceFolder(name:string,files:{path:string;file:Blob}[]):Promise<string>
export function importDroppedDirectory(name:string,entry:unknown):Promise<string>
