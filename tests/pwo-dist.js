// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// Serves the pinned PWO distribution to the notebook pages, as the PWO assembler does:
// the ../assets stylesheets of ardoisix-shell/index.html give way to those of the build.
import {readFileSync} from 'node:fs'
import {basename, join} from 'node:path'

const ASSETS = /<link rel="stylesheet" href="\.\.\/assets\/[^"]+">/g

export async function routePwoDist(page, dist) {
  const assembled = readFileSync(join(dist, 'ardoisix-shell', 'index.html'), 'utf8')
  const styles = (assembled.match(ASSETS) ?? []).join('')
  const source = readFileSync(new URL('../ardoisix-shell/index.html', import.meta.url), 'utf8')
  const body = source.replace(ASSETS, '').replace('<title>', `${styles}<title>`)
  await page.route(url => url.pathname === '/embed.js', route => route.fulfill({path: join(dist, 'embed.js')}))
  await page.route('**/assets/*', route => route.fulfill({path: join(dist, 'assets', basename(new URL(route.request().url()).pathname))})
    .catch(() => route.abort()))
  await page.route(url => url.pathname === '/ardoisix-shell/index.html', route => route.fulfill({contentType: 'text/html', body}))
}
