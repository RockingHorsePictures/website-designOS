import { defineConfig } from '@playwright/test'
import base from './playwright.config'

const channel = process.platform === 'win32' ? 'msedge' : undefined

// Performance budgets (tests/performance): Lighthouse against the running production build. Kept
// out of the browser tests because each page is measured three times (npm run test:performance).
export default defineConfig({
  ...base,
  testDir: './tests/performance',
  retries: 0,
  projects: [{ name: 'performance', use: { channel } }],
})
