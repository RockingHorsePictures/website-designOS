import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'
export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  // Some tests import modules that pull in Payload or storage SDKs; cold imports exceed 5 s on Windows.
  test: {
    include: ['tests/unit/**/*.test.ts'],
    environment: 'node',
    testTimeout: 30_000,
    // Signing helpers need a site secret; a fixed test-only value keeps results stable.
    env: { PAYLOAD_SECRET: 'unit-test-secret-not-for-any-real-environment' },
  },
})
