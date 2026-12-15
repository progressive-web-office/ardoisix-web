// SPDX-License-Identifier: AGPL-3.0-or-later
import {expect,test} from '@playwright/test'
import {unlinkedContexts} from '../ardoisix-shell/browser-mentions.mjs'

test('unlinked contexts exclude properties, code and links, and recognise a complete title or alias',()=>{
  const text=['---','type: Lune','---','~~~md','Lune','~~~','[[Lune]]','[Lune](Lune.md)',
    'Une lunette','`Lune`','Une LUNE visible.','Observation de Séléné.'].join('\r\n')
  expect(unlinkedContexts(text,['Lune','Séléné'])).toEqual(['Une LUNE visible.','Observation de Séléné.'])
  expect(unlinkedContexts('Mention de (A+B).',['(A+B)'])).toEqual(['Mention de (A+B).'])
})
