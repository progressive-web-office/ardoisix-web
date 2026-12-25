import {defineConfig} from '@playwright/test'
export default defineConfig({
  testDir: './tests',
  // tests/unit holds the bun unit tests (npm run check).
  testIgnore: 'unit/**',
  use: {baseURL: 'http://127.0.0.1:4899', launchOptions: {executablePath: process.env.CHROMIUM_PATH}},
  webServer: {command: 'vite --host 127.0.0.1 --port 4899 --strictPort', url: 'http://127.0.0.1:4899', reuseExistingServer:false}
})
