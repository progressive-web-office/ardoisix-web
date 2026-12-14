// SPDX-FileCopyrightText: 2026 Progressive Web Office contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * Coordinate an editor draft with one host note. The owner calls changed() for every
 * document-changing transaction and keeps its draft until a matching acknowledgement.
 */
export function createSaveSession({host,noteId,opened,readDraft,onState=()=>{},initialDraftRevision=0}) {
  if (opened.kind !== 'opened' || opened.noteId !== noteId ||
      typeof opened.revision !== 'string' || !Number.isSafeInteger(initialDraftRevision) ||
      initialDraftRevision < 0) throw TypeError('Invalid opened note or editor revision')
  let baseRevision = opened.revision
  opened = undefined
  let current = initialDraftRevision
  let acknowledged = initialDraftRevision
  let pending = false
  let closed = false
  let lastResult = 'ready'
  const state = () => ({noteId,baseRevision,draftRevision:current,dirty:current!==acknowledged,pending,closed,lastResult})
  const publish = () => {
    // A view observer cannot veto a commit. Its latest state is also readable directly.
    try { onState(state()) } catch { /* Do not log exceptions that may contain note content. */ }
  }
  return {
    state,
    renamed(previous,next) {
      if (closed || pending || previous!==baseRevision || typeof next!=='string') return false
      baseRevision=next
      publish()
      return true
    },
    changed(revision) {
      if (closed) return
      if (!Number.isSafeInteger(revision) || revision < current) throw RangeError('Editor revision moved backwards')
      if (current === revision) return
      current = revision
      publish()
    },
    async save() {
      if (closed) return {kind:'closed'}
      if (pending) return {kind:'busy'}
      let snapshot
      try {
        snapshot = readDraft()
        if (typeof snapshot.source !== 'string' || !Number.isSafeInteger(snapshot.revision) ||
            snapshot.revision < current) throw Error()
      } catch {
        lastResult = 'draft-unavailable'
        publish()
        return {kind:'draft-unavailable'}
      }
      current = snapshot.revision
      if (current === acknowledged) return {kind:'clean'}
      const sentRevision = current
      const source = snapshot.source
      pending = true
      publish()
      let result
      try {
        // The host is the only recipient of the source. Never forward a raw exception.
        result = await host.write({noteId, baseRevision, source})
      } catch {
        result = {kind:'failed'}
      }
      if (result?.kind === 'saved' && typeof result.revision === 'string' && result.revision !== baseRevision) {
        baseRevision = result.revision
        acknowledged = sentRevision
        lastResult = 'saved'
      } else {
        lastResult = ['refused','conflict'].includes(result?.kind) ? result.kind : 'failed'
      }
      pending = false
      const outcome = {kind:lastResult}
      publish()
      return outcome
    },
    close({discard=false} = {}) {
      if (closed) return {kind:'closed'}
      if (pending) return {kind:'busy'}
      if (!discard && current !== acknowledged) return {kind:'dirty'}
      closed = true
      lastResult = 'closed'
      publish()
      // The view owner also destroys the editor or releases the detached draft.
      readDraft = undefined
      host = undefined
      onState = undefined
      return {kind:'closed'}
    },
  }
}
