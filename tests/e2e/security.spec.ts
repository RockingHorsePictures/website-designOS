import { expect, test } from '@playwright/test'
import { randomBytes } from 'node:crypto'
import { apiSignIn, login } from '../support/auth'

// Security regressions checked against the running app over HTTP (scripts/test-security.ts
// covers the same rules through the CMS directly).

test('a signed-in person cannot give themselves an API key', async ({ page }) => {
  await login(page)
  const request = page.request
  const { user } = await (await request.get('/api/users/me')).json()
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
  await login(page)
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

test('email and password changes work right after signing in', async ({ page, browser }) => {
  await login(page)
  const request = page.request
  const base = new URL(page.url()).origin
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
    await apiSignIn(own.request, email, password)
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

test('visitors cannot load an image no release shows', async ({ page, playwright }) => {
  await login(page)
  const request = page.request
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

test('pages run only approved scripts, with no policy violations', async ({ page }) => {
  const violations: string[] = []
  page.on('console', (m) => {
    if (/Content.Security.Policy|Refused to/i.test(m.text())) violations.push(m.text())
  })
  const scripts = (policy: string) => /script-src ([^;]+)/.exec(policy)?.[1] || ''
  // Cached Live pages: no nonce and no inline scripts, and the page's own policy narrows scripts
  // to this site and the services it uses (src/lib/csp.ts).
  const live = await page.goto('/')
  expect(scripts(live!.headers()['content-security-policy'])).toBe("'self' https:")
  await expect(page.locator('meta[http-equiv="Content-Security-Policy"]')).toHaveAttribute(
    'content',
    /^script-src 'self'/,
  )
  // Pages rendered per request: a fresh nonce each time.
  const nonce = (policy: string) => /'nonce-([^']+)'/.exec(policy)?.[1]
  const first = (await page.goto('/search?q=a'))!.headers()['content-security-policy']
  const second = (await page.request.get('/search?q=a')).headers()['content-security-policy']
  expect(nonce(first)).toBeTruthy()
  expect(nonce(second)).not.toBe(nonce(first))
  expect(first).toContain("'strict-dynamic'")
  await page.goto('/contact')
  await login(page)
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

test('public pages have no inline scripts, and Next.js scripts carry integrity hashes', async ({
  page,
}) => {
  // What lets Live pages be cached without a per-request nonce (next.config.mjs): React's and
  // Next.js's page data arrive as <template> elements, not inline scripts.
  for (const path of ['/', '/blog', '/about']) {
    const html = await (await page.request.get(path)).text()
    // Parsed as a browser would (DOMParser never runs scripts). Structured data is data, not
    // code: browsers never run it.
    const { inline, hashed } = await page.evaluate((source) => {
      const scripts = [
        ...new DOMParser().parseFromString(source, 'text/html').querySelectorAll('script'),
      ]
      return {
        inline: scripts
          .filter((script) => !script.getAttribute('src') && script.type !== 'application/ld+json')
          .map((script) => script.outerHTML.slice(0, 200)),
        hashed: scripts.filter(
          (script) =>
            script.getAttribute('src')?.startsWith('/_next/static/') &&
            script.integrity.startsWith('sha256-'),
        ).length,
      }
    }, html)
    expect(inline, path).toEqual([])
    expect(hashed, path).toBeGreaterThan(0)
    expect(html).toContain('<template data-')
  }
})

test('a password found in data breaches is refused when changing it', async ({ page, browser }) => {
  // Uses the real Have I Been Pwned range API, as the site does; skipped if it cannot be reached.
  const reachable = await fetch('https://api.pwnedpasswords.com/range/5BAA6', {
    signal: AbortSignal.timeout(5000),
  })
    .then((r) => r.ok)
    .catch(() => false)
  test.skip(!reachable, 'Have I Been Pwned is not reachable from here')
  await login(page)
  const base = new URL(page.url()).origin
  const headers = { Origin: base }
  const email = `breach-${Date.now()}@example.test`
  const password = randomBytes(18).toString('base64url')
  const made = await page.request.post('/api/users', {
    headers,
    data: { email, password, name: 'Breach check', role: 'editor' },
  })
  expect(made.ok(), await made.text()).toBe(true)
  const { doc } = await made.json()
  // Creating an account with a breached password is refused too.
  const weak = await page.request.post('/api/users', {
    headers,
    data: { email: `weak-${email}`, password: 'password1234', name: 'Weak', role: 'editor' },
  })
  expect(weak.status()).toBe(400)
  expect(await weak.text()).toContain('data breach')
  const context = await browser.newContext({ baseURL: base })
  try {
    await apiSignIn(context.request, email, password)
    const person = await context.newPage()
    await person.goto('/admin/account')
    await person.getByRole('button', { name: 'Change Password' }).click()
    await person.getByLabel('New Password').pressSequentially('password1234')
    // Save once the admin has checked the typed form (saving mid-check is refused by the admin).
    const checked = person.waitForResponse(
      (r) => r.request().method() === 'POST' && r.url().endsWith('/admin/account'),
    )
    await person.getByLabel('Confirm Password').pressSequentially('password1234')
    await checked
    await person.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(person.getByText(/appeared in a data breach/).first()).toBeVisible()
    // The password did not change.
    const again = await browser.newContext({ baseURL: base })
    try {
      const old = await again.request.post('/api/users/login', { data: { email, password } })
      expect(old.ok()).toBe(true)
    } finally {
      await again.close()
    }
  } finally {
    await context.close()
    await page.request.delete(`/api/users/${doc.id}`, { headers })
  }
})

// Payload's job-schedule state (src/cms/job-stats.ts): moving a last run ahead would stop scheduled
// publishing, backups and health checks, so nobody changes it through the API, and only
// administrators read it.
test('nobody changes the job schedule through the API, and only administrators read it', async ({
  page,
  browser,
}) => {
  await login(page)
  const base = new URL(page.url()).origin
  const headers = { Origin: base }
  const stats = '/api/globals/payload-jobs-stats'
  const change = { stats: { scheduledRuns: { queues: {} } } }
  expect((await page.request.get(stats, { headers })).status()).toBe(200)
  expect((await page.request.post(stats, { headers, data: change })).status()).toBe(403)

  const email = `schedule-${Date.now()}@example.test`
  const password = randomBytes(18).toString('base64url')
  const made = await page.request.post('/api/users', {
    headers,
    data: { email, password, name: 'Schedule check', role: 'editor' },
  })
  expect(made.ok(), await made.text()).toBe(true)
  const { doc } = await made.json()
  const editor = await browser.newContext({ baseURL: base })
  try {
    await apiSignIn(editor.request, email, password)
    expect((await editor.request.get(stats, { headers })).status()).toBe(403)
    expect((await editor.request.post(stats, { headers, data: change })).status()).toBe(403)
  } finally {
    await editor.close()
    await page.request.delete(`/api/users/${doc.id}`, { headers })
  }
})
