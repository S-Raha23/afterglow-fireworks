import { defineConfig } from '@playwright/test'
const port = 3210
export default defineConfig({
  testDir: 'tests', testIgnore: /smoke/, timeout: 120_000, workers: 2, retries: 0, reporter: 'list',
  use: { baseURL: `http://localhost:${port}`, viewport: { width: 390, height: 844 }, trace: 'retain-on-failure' },
  webServer: { command: `npx next start -p ${port}`, url: `http://localhost:${port}`, reuseExistingServer: false, timeout: 60_000, env: { SKY_STORE: 'memory' } },
})
