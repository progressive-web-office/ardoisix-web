// SPDX-License-Identifier: AGPL-3.0-or-later
import noticesUrl from '../LICENSES/ardoisix-source-tree.txt?url'

/** Access only the directory explicitly supplied to this page. */
export async function collectDroppedDirectory(root) {
  if (!root?.isDirectory) throw Error('Déposez un dossier complet avec ses images.')
  const files=[]
  let count=0
  async function visit(dir,prefix) {
    if (prefix.length>1024 || prefix.split('/').length>65) throw Error('Arborescence trop profonde.')
    const reader=dir.createReader()
    for (;;) {
      const entries=await new Promise((ok,fail)=>reader.readEntries(ok,fail))
      if (!entries.length) return
      for(const entry of entries) {
        if (++count>10000) throw Error('Trop d’entrées dans ce dossier.')
        const path=prefix+entry.name
        if (entry.isDirectory) await visit(entry,path+'/')
        else if (entry.isFile) files.push({path,file:await new Promise((ok,fail)=>entry.file(ok,fail))})
        else throw Error('Entrée de dossier non prise en charge.')
      }
    }
  }
  await visit(root,'')
  return files
}
export function mountSourcePicker(gate,open,status,prepareRefresh,selected) {
  const box=document.createElement('details')
  box.className='aw-folder-import'
  box.innerHTML='<summary>Ouvrir un dossier de notes</summary><form><p>Importer une copie non chiffrée dans ce navigateur. Les modifications restent dans la copie.</p><label>Dossier avec ses pièces jointes<input type="file" webkitdirectory multiple></label><p class="selection" role="status">Vous pouvez aussi déposer le dossier ici.</p><label>Nom de la copie locale<input type="text" required maxlength="100"></label><button disabled>Importer le dossier</button><button type="button" class="refresh" disabled>Comparer avec le coffre sélectionné…</button></form>'
  const notices=document.createElement('a')
  notices.href=noticesUrl
  notices.textContent='Licences du lecteur de dossiers'
  notices.target='_blank'
  notices.rel='noopener'
  box.append(notices)
  gate.append(box)
  const [picker,name]=box.querySelectorAll('input')
  const button=box.querySelector('button'),summary=box.querySelector('.selection')
  const compare=box.querySelector('.refresh')
  let files=[],version=0,source
  async function refresh(items,origin) {
    const id=selected()
    if (!id) throw Error('Sélectionnez le coffre à actualiser.')
    const ticket=await prepareRefresh(id,items,origin)
    const {added,modified,removed}=ticket.changes
    if (!added && !modified && !removed) {status('La copie contient déjà ces fichiers.');return}
    if (!window.confirm(`Actualiser la copie locale sélectionnée ? Ajouts : ${added}, modifications : ${modified}, suppressions : ${removed}.`)) return
    if (!await ticket.apply()) throw Error('Le coffre a changé pendant la comparaison. Actualisation refusée.')
    status('Copie locale actualisée.')
  }
  compare.onclick=async()=>{
    if (gate.inert || !files.length) return
    gate.inert=true
    try {await refresh(files,source)} catch(error) {status(error.message)}
    finally {gate.inert=false}
  }
  function select(folder,items) {
    files=items
    source={type:'folder',name:folder}
    compare.disabled=!items.length
    name.value=folder
    button.disabled=!items.length
    summary.textContent=items.length+' fichier(s) sélectionné(s).'
  }
  picker.onchange=()=>{
    ++version
    const list=[...picker.files]
    const root=list[0]?.webkitRelativePath.split('/')[0]
    select(root ?? '',list.map(file=>({path:file.webkitRelativePath.slice(root.length+1),file})))
  }
  gate.addEventListener('dragover',e=>{if(e.dataTransfer?.types.includes('Files')) e.preventDefault()})
  gate.addEventListener('drop',async e=>{
    e.preventDefault()
    if (gate.inert) return
    const ticket=++version
    const items=[...e.dataTransfer.items].filter(i=>i.kind==='file')
    const entry=items.length===1 && items[0].webkitGetAsEntry?.()
    box.open=true
    select('',[])
    try {
      const list=await collectDroppedDirectory(entry)
      if (ticket===version && gate.isConnected) select(entry.name,list)
    } catch (error) {if (ticket===version) status(error.message)}
  })
  box.querySelector('form').onsubmit=async e=>{
    e.preventDefault()
    if (gate.inert || !files.length) return
    gate.inert=true
    try {await open(name.value,files,source)}
    catch (error) {status(error.code==='name-taken'?'Ce nom de coffre existe déjà.':error.message || 'Import du dossier refusé.')}
    finally {gate.inert=false}
  }
  const git=document.createElement('details')
  git.innerHTML='<summary>Ouvrir un dépôt GitHub ou GitLab</summary><form><p>Lire les fichiers d’un dépôt public et les copier en clair dans ce navigateur.</p><label>Adresse HTTPS du dépôt<input name="repo" required type="url" placeholder="https://github.com/organisation/depot"></label><label>Branche ou commit<input required name="branch" value="main"></label><label>Nom local du dépôt<input required name="alias" maxlength="100"></label><button>Importer le dépôt</button><button type="submit" value="sync" formnovalidate>Comparer avec le coffre sélectionné…</button></form>'
  gate.append(git)
  const form=git.querySelector('form')
  form.onsubmit=async event=>{
    event.preventDefault()
    if (gate.inert) return
    gate.inert=true
    try {
      const {readPublicRepository}=await import('./repository/public-repository.js')
      const result=await readPublicRepository(form.elements.repo.value,form.elements.branch.value,{signal:AbortSignal.timeout(180000)})
      const origin={type:'git',...result.origin}
      if (event.submitter?.value==='sync') await refresh(result.files,origin)
      else await open(form.elements.alias.value,result.files,origin)
    } catch (error) {status('Import ou actualisation impossible. '+(error.code ?? error.message))}
    finally {gate.inert=false}
  }

}
