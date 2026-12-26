// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
import {readFile} from 'node:fs/promises'
import {extname, resolve, sep} from 'node:path'
import {defineConfig} from 'vite'

// Vendored packages are pinned by digest (WEB-013, and the InkCommons builds of WEB-017): the
// development server serves them as they are, as the Ardoisix hosts do, instead of transforming them.
const VENDORED = ['vendor', 'inkcommons']
const TYPES = {'.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.md': 'text/markdown', '.json': 'application/json', '.txt': 'text/plain'}
const rawVendor = {
  name: 'raw-vendor',
  configureServer(server) {
    server.middlewares.use(async (request, response, next) => {
      const path = decodeURIComponent(new URL(request.url, 'http://host').pathname)
      const folder = VENDORED.find(name => path.startsWith(`/ardoisix-shell/${name}/`))
      if (!folder) return next()
      const root = resolve(server.config.root, 'ardoisix-shell', folder)
      const file = resolve(root, path.slice(`/ardoisix-shell/${folder}/`.length))
      if (!file.startsWith(root + sep)) return next()
      try {
        const bytes = await readFile(file)
        response.setHeader('Content-Type', TYPES[extname(file)] ?? 'application/octet-stream')
        response.end(bytes)
      } catch { next() }
    })
  },
}

export default defineConfig({plugins: [rawVendor]})
