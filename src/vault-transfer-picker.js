// SPDX-License-Identifier: AGPL-3.0-or-later
const messages={
  collision:'Un chemin existe déjà ou entre en conflit avec un dossier de destination.',
  conflict:'Un des coffres a changé. Sélectionnez de nouveau les fichiers.',
  unsupported:'Sélectionnez deux coffres non chiffrés.',
  refused:'Sélection de fichiers invalide.',
  'too-large':'La copie dépasserait la capacité du coffre de destination.'
}

export function mountTransferPicker(gate,storage) {
  const details=document.createElement('details')
  details.innerHTML='<summary>Copier des fichiers entre coffres</summary><label>Coffre source<select></select></label><label>Coffre de destination<select></select></label><button type="button">Choisir les fichiers</button><div class="files"></div><p role="status"></p>'
  gate.append(details)
  const [from,to]=details.querySelectorAll('select')
  const choose=details.querySelector('button')
  const files=details.querySelector('.files')
  const status=details.querySelector('p')
  let version=0
  function reset() {
    version++
    files.replaceChildren()
    status.textContent=''
    choose.disabled=!from.value || !to.value || from.value===to.value
  }
  from.onchange=to.onchange=reset
  details.ontoggle=async ()=>{
    reset()
    if (!details.open) return
    const run=version
    try {
      const vaults=await storage.listVaults()
      if (run!==version || !details.isConnected) return
      for (const select of [from,to]) {
        select.replaceChildren(new Option('Choisir un coffre',''))
        for (const vault of vaults.filter(item=>item.kind==='clear')) select.add(new Option(vault.name,vault.id))
      }
      if (from.length<3) status.textContent='La copie nécessite deux coffres non chiffrés dans ce navigateur.'
    } catch {status.textContent='Catalogue indisponible.'}
  }
  choose.onclick=async ()=>{
    reset()
    const run=version, source=from.value, destination=to.value
    const current=()=>run===version && details.isConnected && details.open
    try {
      const inventory=await storage.transferInventory(source)
      if (!current()) return
      if (inventory.kind!=='inventory') {status.textContent=messages.unsupported;return}
      if (!inventory.paths.length) {status.textContent='Ce coffre ne contient aucun fichier.';return}
      const fieldset=document.createElement('fieldset')
      const legend=document.createElement('legend')
      legend.textContent='Fichiers enregistrés à copier'
      const hint=document.createElement('p')
      hint.textContent='Cochez aussi les pièces utilisées par vos notes. Pour conserver tous les fichiers liés du coffre, choisissez « Tout sélectionner ».'
      fieldset.append(legend,hint)
      const all=document.createElement('button')
      all.type='button'
      all.textContent='Tout sélectionner'
      fieldset.append(all)
      for (const path of inventory.paths) {
        const label=document.createElement('label'), box=document.createElement('input')
        box.type='checkbox'
        box.value=path
        label.append(box,path)
        fieldset.append(label)
      }
      all.onclick=()=>{for(const box of fieldset.querySelectorAll('input')) box.checked=true}
      const next=document.createElement('button')
      next.type='button'
      next.textContent='Vérifier la sélection'
      files.append(fieldset,next)
      next.onclick=async ()=>{
        const paths=[...fieldset.querySelectorAll('input:checked')].map(box=>box.value)
        if (!paths.length) {status.textContent='Choisissez au moins un fichier.';return}
        next.disabled=fieldset.disabled=true
        try {
          const ticket=await storage.prepareTransfer({from:source,to:destination,sourceGeneration:inventory.generation,paths,mode:'copy'})
          if (!current()) return
          if (ticket.kind!=='prepared') {status.textContent=messages[ticket.kind];return}
          const targetName=to.selectedOptions[0].text
          status.textContent='Copier '+ticket.count+' fichier(s) dans '+targetName+' ? Les chemins seront conservés.'
          const confirm=document.createElement('button')
          confirm.type='button'
          confirm.textContent='Confirmer la copie'
          next.replaceWith(confirm)
          confirm.onclick=async ()=>{
            confirm.disabled=true
            try {
              const result=await ticket.apply()
              if (!current()) return
              reset()
              status.textContent=result.kind==='copied' ? ticket.count+' fichier'+(ticket.count>1?'s copiés':' copié')+' dans '+targetName+'.' : messages[result.kind]
            } catch {if(current()) status.textContent='Enregistrement de la copie impossible.'}
          }
        } catch {if(current()) status.textContent='Préparation de la copie impossible.'}
        finally {if (current() && next.isConnected) next.disabled=fieldset.disabled=false}
      }
    } catch {if(current()) status.textContent='Lecture du coffre impossible.'}
  }
}
