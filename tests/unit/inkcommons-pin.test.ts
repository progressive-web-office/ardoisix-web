// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// WEB-017: the InkCommons builds are the ones Ardoisix pins, file by file.
import {expect, test} from 'bun:test'
import {createHash} from 'node:crypto'
import {readdirSync, readFileSync} from 'node:fs'
import {join, relative} from 'node:path'

const FOLDER = new URL('../../ardoisix-shell/inkcommons/', import.meta.url).pathname
const pin = JSON.parse(readFileSync(join(FOLDER, 'PIN.json'), 'utf8')) as {coreCommit: string, files: Record<string, string>}

function walk(folder: string): string[] {
  return readdirSync(folder, {withFileTypes: true}).flatMap(entry =>
    entry.isDirectory() ? walk(join(folder, entry.name)) : [relative(FOLDER, join(folder, entry.name))])
}

test('every InkCommons file has the digest of PIN.json, and nothing else is there', () => {
  for (const [name, digest] of Object.entries(pin.files))
    expect(createHash('sha256').update(readFileSync(join(FOLDER, name))).digest('hex'), name).toBe(digest)
  expect(walk(FOLDER).filter(name => name !== 'PIN.json').sort()).toEqual(Object.keys(pin.files).sort())
  expect(pin.coreCommit).toMatch(/^[0-9a-f]{40}$/)
})
