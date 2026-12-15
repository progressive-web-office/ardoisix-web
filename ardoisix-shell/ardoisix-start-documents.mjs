// SPDX-License-Identifier: AGPL-3.0-or-later
import {openCreatedDailyNote} from './ardoisix-code.js'
import {NEW_BASE} from './ardoisix-base-view.js'
import {freeBasePath} from './ardoisix-base-toolbar-model.mjs'
import {NEW_CANVAS,freeCanvasPath} from './ardoisix-canvas-model.mjs'
import {dailyPath,dailyText,dayKey,DEFAULT_DAILY,notesByDay} from './ardoisix-daily-model.mjs'

/** One document naming and initial-content policy for both hosts. Persist through create-only. */
export function planStartDocument(action,paths,{date=new Date(),settings=DEFAULT_DAILY,template}={}) {
  if (action==='newBase') return {kind:'create',path:freeBasePath(paths,'','Sans titre'),source:NEW_BASE}
  if (action==='newCanvas') return {kind:'create',path:freeCanvasPath(paths),source:NEW_CANVAS}
  if (action!=='dailyNote') throw new TypeError('Unknown start action')
  const path=dailyPath(date,settings,'fr')
  const existing=notesByDay(paths,settings).get(dayKey(date)) ?? paths.find(candidate=>candidate.toLowerCase()===path.toLowerCase())
  return existing ? {kind:'open',path:existing} : {kind:'create',path,source:dailyText(date,settings,template,'fr')}
}

/** Create path and initial source together. An existing daily note may be reopened, never replaced. */
export async function openStartDocument(shell,action,options) {
  const plan=planStartDocument(action,shell.notes(),options)
  let path=plan.path
  let createdDaily=false
  if (plan.kind==='create') {
    const result=await shell.host.createDocument(plan.path,plan.source)
    if (result?.kind!=='created' && !(action==='dailyNote' && result?.kind==='exists'))
      throw new Error('Document creation refused')
    createdDaily=action==='dailyNote' && result.kind==='created'
    await shell.sync()
    if (result.kind==='exists') {
      // The other writer owns the spelling. Only open a matching catalogue entry.
      path=shell.notes().find(candidate=>candidate.toLowerCase()===plan.path.toLowerCase())
      if (!path) throw new Error('Existing daily note unavailable')
    }
  }
  const opened=createdDaily ? await openCreatedDailyNote(shell,path) : await shell.open(path)
  if (!opened) throw new Error('Document opening refused')
  return path
}
