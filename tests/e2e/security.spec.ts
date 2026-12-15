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

test('a record shown by locked content says where, and cannot be deleted', async ({ page }) => {
  await page.goto('/admin/login')
  await page
    .getByRole('textbox', { name: 'Email *', exact: true })
    .fill(process.env.SEED_EMAIL || 'editor@example.test')
  await page.getByLabel('Password', { exact: true }).fill(process.env.SEED_PASSWORD!)
  await page.getByRole('button', { name: 'Login', exact: true }).click()
  await expect(page).toHaveURL(/\/admin$/)
  const headers = { Origin: new URL(page.url()).origin }
  const stamp = `lock${Date.now()}`
  const member = (
    await (
      await page.request.post('/api/team-members', {
        headers,
        data: { name: `${stamp} Ada`, role: 'Director' },
      })
    ).json()
  ).doc as { id: number }
  let teamPage: { id: number } | undefined
  try {
    const created = await page.request.post('/api/pages', {
      headers,
      data: {
        title: `${stamp} team`,
        slug: `${stamp}-team`,
        summary: 'Shows a team member.',
        composition: {
          root: { props: {} },
          content: [
            {
              type: 'Team',
              props: {
                id: 'team',
                heading: 'Team',
                mode: 'manual',
                order: 'default',
                memberIds: [member.id],
                limit: 24,
              },
            },
          ],
        },
      },
    })
    expect(created.ok(), await created.text()).toBe(true)
    teamPage = (await created.json()).doc as { id: number }
    const protection = `/api/protection?collection=pages&id=${teamPage!.id}`
    const lock = async (state: string) => {
      const { updatedAt } = await (await page.request.get(protection)).json()
      const res = await page.request.post(protection, {
        headers,
        data: { field: 'composition', state, updatedAt },
      })
      expect(res.ok(), await res.text()).toBe(true)
    }
    await lock('locked')

    await page.goto(`/admin/collections/team-members/${member.id}`)
    const note = page.getByRole('note').filter({ hasText: 'Shown by locked content' })
    await expect(note).toBeVisible()
    await expect(note.getByRole('link', { name: `${stamp} team (Composition)` })).toHaveAttribute(
      'href',
      `/admin/collections/pages/${teamPage!.id}`,
    )
    const refused = await page.request.delete(`/api/team-members/${member.id}`, { headers })
    expect(await refused.text()).toContain('shown by locked content')
    await lock('default')
  } finally {
    // Clean up even when a check fails, so later tests see the demo content only.
    if (teamPage) {
      const res = await page.request.get(`/api/protection?collection=pages&id=${teamPage.id}`)
      const { updatedAt, policies } = await res.json()
      if (policies?.composition?.state === 'locked')
        await page.request.post(`/api/protection?collection=pages&id=${teamPage.id}`, {
          headers,
          data: { field: 'composition', state: 'default', updatedAt },
        })
      await page.request.delete(`/api/pages/${teamPage.id}`, { headers })
    }
    expect((await page.request.delete(`/api/team-members/${member.id}`, { headers })).ok()).toBe(
      true,
    )
  }
})

test('email and password changes work right after signing in', async ({ request, browser }) => {
  const login = await request.post('/api/users/login', {
    data: {
      email: process.env.SEED_EMAIL || 'editor@example.test',
      password: process.env.SEED_PASSWORD,
    },
  })
  expect(login.ok(), await login.text()).toBe(true)
  const base = new URL(login.url()).origin
  const headers = { Origin: base }
  const email = `fresh-${Date.now()}@example.test`
  const password = randomBytes(18).toString('base64url')
  const made = await request.post('/api/users', {
    headers,
    data: { email, password, name: 'Fresh sign-in', role: 'editor' },
  })
  expect(made.ok(), await made.text()).toBe(true)
  const { doc } = await made.json()
  const own = await browser.newContext({ baseURL: base })
  try {
    const signIn = await own.request.post('/api/users/login', { data: { email, password } })
    expect(signIn.ok(), await signIn.text()).toBe(true)
    // Signed in moments ago, so both changes are allowed (scripts/test-security.ts checks that an
    // older sign-in is refused).
    const next = randomBytes(18).toString('base64url')
    const changed = await own.request.patch(`/api/users/${doc.id}`, {
      headers,
      data: { password: next, email: `moved-${email}` },
    })
    expect(changed.ok(), await changed.text()).toBe(true)
    const again = await own.request.post('/api/users/login', {
      data: { email: `moved-${email}`, password: next },
    })
    expect(again.ok(), await again.text()).toBe(true)
  } finally {
    await own.close()
    await request.delete(`/api/users/${doc.id}`, { headers })
  }
})

test('a wrong password and an unknown address get the same answer', async ({ request }) => {
  const answer = async (email: string) => {
    const response = await request.post('/api/users/login', {
      data: { email, password: 'not-the-password' },
    })
    return { status: response.status(), body: await response.text() }
  }
  expect(await answer(process.env.SEED_EMAIL || 'editor@example.test')).toEqual(
    await answer(`nobody-${Date.now()}@example.test`),
  )
})

test('security.txt is served only with a contact, and GraphQL is off', async ({ request }) => {
  const file = await request.get('/.well-known/security.txt')
  // The demo site has no contact email; a site with one (or SECURITY_CONTACT) serves the file.
  if (file.status() === 200) {
    const body = await file.text()
    expect(body).toMatch(/^Contact: (mailto:|https:\/\/)/m)
    expect(body).toMatch(/^Expires: /m)
  } else expect(file.status()).toBe(404)
  const graphql = await request.post('/api/graphql', { data: { query: '{ __typename }' } })
  expect(graphql.status()).toBeGreaterThanOrEqual(400)
  expect(await graphql.text()).not.toContain('__typename')
})

test('visitors cannot load an image no release shows', async ({ request, playwright }) => {
  const login = await request.post('/api/users/login', {
    data: {
      email: process.env.SEED_EMAIL || 'editor@example.test',
      password: process.env.SEED_PASSWORD,
    },
  })
  expect(login.ok(), await login.text()).toBe(true)
  const pixel = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64',
  )
  const upload = await request.post('/api/media', {
    multipart: {
      file: { name: `unreleased-${Date.now()}.png`, mimeType: 'image/png', buffer: pixel },
      _payload: JSON.stringify({ alt: 'Not released yet' }),
    },
  })
  expect(upload.ok(), await upload.text()).toBe(true)
  const { doc } = await upload.json()
  try {
    expect((await request.get(`/api/media/file/${doc.filename}`)).status()).toBe(200)
    const visitor = await playwright.request.newContext({
      baseURL: test.info().project.use.baseURL,
    })
    try {
      expect((await visitor.get(`/api/media/file/${doc.filename}`)).status()).toBe(403)
      expect([403, 404]).toContain((await visitor.get(`/api/media/${doc.id}`)).status())
    } finally {
      await visitor.dispose()
    }
  } finally {
    await request.delete(`/api/media/${doc.id}`)
  }
})

test('pages run only nonce-approved scripts, with no policy violations', async ({ page }) => {
  const violations: string[] = []
  page.on('console', (m) => {
    if (/Content.Security.Policy|Refused to/i.test(m.text())) violations.push(m.text())
  })
  const first = (await page.goto('/'))!.headers()['content-security-policy']
  const second = (await page.request.get('/')).headers()['content-security-policy']
  const nonce = (policy: string) => /'nonce-([^']+)'/.exec(policy)?.[1]
  expect(nonce(first)).toBeTruthy()
  expect(nonce(second)).not.toBe(nonce(first))
  expect(first).toContain("'strict-dynamic'")
  await page.goto('/contact')
  await page.goto('/admin/login')
  await page.getByRole('textbox', { name: 'Email *', exact: true }).fill(process.env.SEED_EMAIL!)
  await page.getByLabel('Password', { exact: true }).fill(process.env.SEED_PASSWORD!)
  await page.getByRole('button', { name: 'Login', exact: true }).click()
  await page.waitForURL(/\/admin$/)
  const pages = await page.evaluate(() => fetch('/api/pages?limit=1&depth=0').then((r) => r.json()))
  await page.goto(`/editor/${pages.docs[0].id}`)
  await expect(page.getByRole('button', { name: /save/i }).first()).toBeVisible()
  expect(violations).toEqual([])
  // Content injected into a page (stored XSS) cannot run a script: the server's own HTML and
  // headers, with an un-nonced script added, as a browser would receive them.
  await page.route('**/about', async (route) => {
    const response = await route.fetch()
    const html = (await response.text()).replace(
      '</body>',
      '<script>window.__injected = true</script></body>',
    )
    await route.fulfill({ response, body: html })
  })
  violations.length = 0
  await page.goto('/about')
  expect(await page.evaluate(() => (window as { __injected?: boolean }).__injected)).toBeUndefined()
  expect(violations.join(' ')).toMatch(/Content.Security.Policy|Refused/i)
})
