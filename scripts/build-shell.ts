// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// Turns the TypeScript sources of ardoisix-shell into the modules the notebook serves:
// x.mts gives x.mjs and x.ts gives x.js, beside the source, file by file and without
// bundling, so every module keeps its URL and its imports. The generated files are
// committed; `--check` fails when one differs from what its source gives.
import {readdirSync} from 'node:fs'
import {join} from 'node:path'

export const SHELL = new URL('../ardoisix-shell/', import.meta.url).pathname

/** The generated file of a TypeScript source, or null for other files. */
export function outputName(name: string): string | null {
  if (name.endsWith('.d.ts') || name.endsWith('.test.ts')) return null
  if (name.endsWith('.mts')) return name.slice(0, -4) + '.mjs'
  if (name.endsWith('.ts')) return name.slice(0, -3) + '.js'
  return null
}

const transpiler = new Bun.Transpiler({loader: 'ts', target: 'browser'})

/** The module made of a source: its leading comment lines, a notice, then the code. */
export function generated(name: string, source: string): string {
  const header: string[] = []
  for (const line of source.split('\n')) {
    if (!line.startsWith('//')) break
    header.push(line)
  }
  const notice = `// Generated from ${name} by scripts/build-shell.ts: edit the source, not this file.`
  return [...header, notice, transpiler.transformSync(source)].join('\n')
}

async function main(check: boolean): Promise<number> {
  const stale: string[] = []
  for (const name of readdirSync(SHELL).sort()) {
    const output = outputName(name)
    if (!output) continue
    const code = generated(name, await Bun.file(join(SHELL, name)).text())
    const target = Bun.file(join(SHELL, output))
    if (check) {
      if (!(await target.exists()) || (await target.text()) !== code) stale.push(output)
    } else await Bun.write(target, code)
  }
  for (const output of stale) console.error(`ardoisix-shell/${output} differs from its source: run npm run build:shell`)
  return stale.length ? 1 : 0
}

if (import.meta.main) process.exit(await main(process.argv.includes('--check')))
