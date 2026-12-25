// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
import {expect, test} from 'bun:test'
import {generated, outputName} from '../../scripts/build-shell.ts'

test('a TypeScript source gives the module of the same name the notebook serves', () => {
  expect(outputName('ardoisix-x.mts')).toBe('ardoisix-x.mjs')
  expect(outputName('browser-y.ts')).toBe('browser-y.js')
  expect(outputName('types.d.ts')).toBeNull()
  expect(outputName('x.test.ts')).toBeNull()
  expect(outputName('x.mjs')).toBeNull()
})

test('the module keeps the licence header and imports, says where it comes from and drops the types', () => {
  const source = [
    '// SPDX-FileCopyrightText: 2026 Sébastien Celles',
    '// SPDX-License-Identifier: AGPL-3.0-or-later',
    "import type {Shape} from './shape.mjs'",
    "import {area} from './shape.mjs'",
    'export const double = (shape: Shape): number => 2 * area(shape)',
  ].join('\n')
  const lines = generated('ardoisix-x.mts', source).split('\n')
  expect(lines.slice(0, 3)).toEqual([
    '// SPDX-FileCopyrightText: 2026 Sébastien Celles',
    '// SPDX-License-Identifier: AGPL-3.0-or-later',
    '// Generated from ardoisix-x.mts by scripts/build-shell.ts: edit the source, not this file.',
  ])
  const code = lines.slice(3).join('\n')
  expect(code).toContain('from "./shape.mjs"')
  expect(code).not.toContain('Shape')
  expect(code).not.toContain(': number')
})
