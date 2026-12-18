import { expect, test } from '@playwright/test'
import { randomBytes } from 'node:crypto'

// Security regressions checked against the running app over HTTP (scripts/test-security.ts
// covers the same rules through the CMS directly).

test('a signed-in person cannot give themselves an API key', async ({ request }) => {
  const login = await request.post('/api/users/login', {
    data: {
      email: process.env.SEED_EMAIL || 'editor@example.test',
      password: process.env.SEED_PASSWORD,
    },
  })
  expect(login.ok(), await login.text()).toBe(true)
  const { user } = await login.json()
  const key = randomBytes(32).toString('hex')
  // The audit's exploit: PATCH your own account with an apiKey.
  const patch = await request.patch(`/api/users/${user.id}`, { data: { apiKey: key } })
  expect([200, 400]).toContain(patch.status())
  const withKey = await request.get('/api/users/me', {
    headers: { Authorization: `users API-Key ${key}`, Cookie: '' },
  })
  expect((await withKey.json()).user).toBeNull()
  // Nor can the account read back whether it has a key.
  const me = await (await request.get(`/api/users/${user.id}`)).json()
  expect(me.apiKey).toBeUndefined()
  expect(me.enableAPIKey).toBeFalsy()
})
