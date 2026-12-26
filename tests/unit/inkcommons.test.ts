// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// WEB-017: the shared InkCommons preview, with the loading of its plugin injected.
import {test} from 'bun:test'
import assert from 'node:assert/strict'
import {mountInkCommonsPreview, type InkPreviewSettings} from '../../ardoisix-shell/ardoisix-inkcommons.mts'

test('a plugin that cannot be loaded leaves the drawing to the other preview', async () => {
  let loads = 0
  const settings = {
    holder: {} as HTMLElement, loaded: {generation: '1'}, target: 'a.inkml', notePath: 'A.md', format: () => 'inkml',
    linked: {load: async () => null, replace: async () => null, isCurrent: () => true},
    edit: async () => null, say: () => {}, translate: (text: string) => text,
    load: async () => { loads++; throw new Error('missing') },
  } satisfies InkPreviewSettings
  assert.equal(await mountInkCommonsPreview(settings), null)
  assert.equal(loads, 1)
})
