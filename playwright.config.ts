import { defineConfig, devices } from '@playwright/test'
import nextEnv from '@next/env'
nextEnv.loadEnvConfig(process.cwd())
const channel = process.platform === 'win32' ? 'msedge' : undefined
export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 90000,
  // One retry in CI; the report lists any test that only passed on retry as flaky.
  retries: process.env.CI ? 1 : 0,
  expect: { timeout: 15000 },
  use: {
    extraHTTPHeaders: {
      Origin: new URL(process.env.TEST_BASE_URL || 'http://localhost:3000').origin,
    },
    storageState: process.env.TEST_STORAGE_STATE || undefined,
    baseURL: process.env.TEST_BASE_URL || 'http://localhost:3000',
    actionTimeout: 15000,
    headless: true,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'desktop', use: { channel } },
    // Public pages at phone size with touch: tests tagged @mobile.
    { name: 'mobile', grep: /@mobile/, use: { ...devices['Pixel 7'], channel } },
  ],
  reporter: process.env.CI
    ? [['list'], ['github'], ['html', { open: 'never' }]]
    : [['list'], ['html', { open: 'never' }]],
})
