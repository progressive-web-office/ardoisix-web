// SPDX-License-Identifier: AGPL-3.0-or-later
import {defineConfig} from 'vite'
export default defineConfig({
  build:{outDir:'dist-portable', lib:{entry:'./src/portable-entry.js',formats:['es'],fileName:()=>'portable.js'}}
})
