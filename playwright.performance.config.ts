import { defineConfig } from '@playwright/test'
import base from './playwright.config'

const channel = process.platform === 'win32' ? 'msedge' : undefined

// Performance (tests/performance): Lighthouse budgets and a load smoke test against the running
// production build. Kept out of the browser tests: they take minutes and load the server
// (npm run test:performance).
export default defineConfig({
  ...base,
  testDir: './tests/performance',
  testMatch: '**/*.spec.ts',
  retries: 0,
  projects: [{ name: 'performance', use: { channel } }],
})
