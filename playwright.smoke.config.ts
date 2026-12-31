import { defineConfig } from '@playwright/test'
const live = process.env.PROD_URL ?? 'https://afterglow-fireworks-iota.vercel.app'
export default defineConfig({ testDir: 'tests', testMatch: /smoke\.spec\.ts/, timeout: 150_000, workers: 1, reporter: 'list', use: { baseURL: live, viewport: { width: 390, height: 844 }, trace: 'retain-on-failure' } })
