import { test, expect, request as http } from '@playwright/test'
import { login } from '../support/auth'
import { spawn, spawnSync } from 'node:child_process'
import { createInterface } from 'node:readline'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import pg from 'pg'
import path from 'node:path'

// Never touch the developer's real connection: the CLI children inherit this throwaway path.
const liveFile = path.join(os.tmpdir(), `designos-e2e-ai-live-${process.pid}.json`)
process.env.DESIGNOS_AI_LIVE_FILE = liveFile
const contextFile = path.join(os.tmpdir(), `designos-e2e-ai-context-${process.pid}.json`)
process.env.DESIGNOS_AI_CONTEXT_FILE = contextFile
// Nor this folder's database profiles (.env is the developer's own): only the live connection.
process.env.DESIGNOS_ENV_DIR = mkdtempSync(path.join(os.tmpdir(), 'designos-e2e-env-'))

// The bridge never sees the test's database address (used below only to move the key's date).
const { DATABASE_URL: databaseURL, ...bridgeEnv } = process.env
const bridge = (...args: string[]) => {
  const r = spawnSync(process.execPath, ['scripts/ai.mjs', ...args], {
    encoding: 'utf8',
    env: bridgeEnv,
  })
  if (r.status !== 0) throw new Error(r.stderr || r.stdout)
  return JSON.parse(r.stdout).live
}

test('an approved AI connection saves drafts only while allowed, and its changes can be undone', async ({
  page,
}, testInfo) => {
  test.setTimeout(180_000)
  const stamp = `ai${Date.now()}`
  const base = testInfo.project.use.baseURL || 'http://localhost:3000'
  rmSync(liveFile, { force: true })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await login(page)
  const origin = { Origin: new URL(page.url()).origin }
  const service = (
    await (
      await page.request.post('/api/services', {
        headers: origin,
        data: {
          title: `Service ${stamp}`,
          slug: `service-${stamp}`,
          summary: 'Before.',
          _status: 'published',
        },
      })
    ).json()
  ).doc as { id: number }

  // The AI tool asks to connect and prints a link and a code; the administrator types the code,
  // checks where the request came from, and approves it.
  const cli = spawn(process.execPath, ['scripts/ai.mjs', 'connect', 'live', base], {
    env: bridgeEnv,
  })
  let out = ''
  cli.stdout.on('data', (d) => (out += d))
  cli.stderr.on('data', (d) => (out += d))
  const exited = new Promise<number>((resolve) => cli.on('close', (code) => resolve(code ?? 1)))
  await expect.poll(() => /Code: \S+/.test(out), { timeout: 20_000 }).toBe(true)
  const url = /(https?:\/\/\S+\/connect-ai)\s/.exec(out)![1]
  const code = /Code: (\S+)/.exec(out)![1]
  // A code in someone else's link is never filled in for you.
  await page.goto(`${url}?code=${code}`)
  await expect(page.getByRole('note')).toContainText("links don't fill in the code")
  await expect(page.getByLabel('Code shown by your AI tool')).toHaveValue('')
  // A wrong code finds nothing.
  await page.getByLabel('Code shown by your AI tool').fill('ZZZZ-ZZZZ')
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(
    page.getByRole('alert').filter({ hasText: 'No connection request has that code' }),
  ).toBeVisible()
  await page.getByLabel('Code shown by your AI tool').fill(code.toLowerCase())
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByText('Browser or tool')).toBeVisible()
  await expect(page.getByText(/^(Less than a minute|\d+ minutes?) ago$/)).toBeVisible()
  await page.getByRole('button', { name: 'Connect', exact: true }).click()
  await expect(page.getByText(/^Connected\./)).toBeVisible()
  expect(await exited).toBe(0)
  expect(out).toContain('AI edits are switched off')

  // Read-only until the owner allows edits.
  const requestFile = testInfo.outputPath('request.json')
  // Live writes say why; the owner reads it in Changes by AI.
  const send = (input: Record<string, unknown>) => {
    writeFileSync(requestFile, JSON.stringify({ rationale: 'Test change.', ...input }))
    return bridge('request', 'live', requestFile)
  }
  const read = () => send({ action: 'read', collection: 'services', id: service.id })
  expect(() =>
    send({
      action: 'update',
      collection: 'services',
      id: service.id,
      data: { title: 'x' },
      expectedUpdatedAt: read().updatedAt,
    }),
  ).toThrow(/switched off/)

  await page.goto('/admin')
  const panel = page.getByRole('region', { name: 'AI editing' })
  await expect(panel.getByText('Read-only', { exact: true })).toBeVisible()
  await panel.getByRole('button', { name: 'Allow edits for 1 day' }).click()
  await expect(panel.getByText(/^On until/)).toBeVisible()

  send({
    action: 'update',
    collection: 'services',
    id: service.id,
    data: { title: `AI title ${stamp}` },
    expectedUpdatedAt: read().updatedAt,
  })
  // The AI's edit is flagged for a person's factual review.
  expect(read()).toMatchObject({ aiAssisted: true, claimsReviewed: false })

  // Screenshots of the draft, signed in as the AI connection; Live does not show it.
  const shoot = (...args: string[]) => {
    const out = path.join(os.tmpdir(), `designos-e2e-shots-${stamp}-${args.length}`)
    const r = spawnSync(
      process.execPath,
      [
        'node_modules/tsx/dist/cli.mjs',
        'scripts/screenshot.ts',
        'live',
        `/services/service-${stamp}`,
        '--widths',
        '390',
        '--motion',
        'reduce',
        '--out',
        out,
        ...args,
      ],
      { encoding: 'utf8', env: bridgeEnv, timeout: 120_000 },
    )
    if (r.status !== 0) throw new Error(r.stderr || r.stdout)
    rmSync(out, { recursive: true, force: true })
    return JSON.parse(r.stdout).pages[0]
  }
  const draft = shoot('--draft')
  expect(draft.url).toContain(`/workspace-preview/services/service-${stamp}`)
  expect(draft.h1).toBe(`AI title ${stamp}`)
  expect(draft.shots).toHaveLength(1)
  expect(shoot().h1).not.toBe(`AI title ${stamp}`)

  // The key cannot change content any other way (no stale check, log or Undo there).
  const key = { Authorization: `users API-Key ${JSON.parse(readFileSync(liveFile, 'utf8')).key}` }
  const keyOnly = await http.newContext()
  const outside = await keyOnly.patch(`${base}/api/services/${service.id}`, {
    headers: { ...key, ...origin },
    data: { summary: 'Direct REST' },
  })
  expect(outside.status(), await outside.text()).toBe(403)
  expect(await outside.text()).toContain('AI bridge')
  await keyOnly.dispose()
  expect(read().summary).toBe('Before.')

  await page.reload()
  const change = panel.getByRole('listitem').filter({ hasText: `AI title ${stamp}` })
  await expect(change).toContainText('Changed Services')
  await change.getByRole('button', { name: 'Undo' }).click()
  await expect(panel.getByText(/^Undone/)).toBeVisible()
  expect(read().title).toBe(`Service ${stamp}`)

  // Undoing an addition a person has since edited is refused, so their work is never deleted.
  const client = send({ action: 'create', collection: 'clients', data: { name: `AI ${stamp}` } })
  const renamed = await page.request.patch(`/api/clients/${client.id}`, {
    headers: origin,
    data: { name: `Person ${stamp}` },
  })
  expect(renamed.ok(), await renamed.text()).toBe(true)
  await page.reload()
  const addition = panel.getByRole('listitem').filter({ hasText: `AI ${stamp}` })
  await addition.getByRole('button', { name: 'Undo' }).click()
  // Undoing an addition removes it, so it asks first.
  await expect(panel.getByRole('group', { name: 'Confirm removal' })).toContainText(`“AI ${stamp}”`)
  await panel.getByRole('button', { name: 'Undo and remove' }).click()
  await expect(panel.getByText(/has been changed since the AI added it/)).toBeVisible()
  expect((await page.request.get(`/api/clients/${client.id}`)).ok()).toBe(true)
  await page.request.delete(`/api/clients/${client.id}`, { headers: origin })

  // Changes by AI: one task's writes together, each with its reason and before and after values.
  // Undo all asks before removing what the AI added.
  const batch = `task-${stamp}`
  send({
    action: 'update',
    collection: 'services',
    id: service.id,
    data: { summary: `AI summary ${stamp}` },
    expectedUpdatedAt: read().updatedAt,
    rationale: 'Tightened the summary.',
    batchId: batch,
  })
  const added = send({
    action: 'create',
    collection: 'clients',
    data: { name: `Batch ${stamp}` },
    rationale: 'Adds the client named in the brief.',
    batchId: batch,
  })
  await page.goto('/admin/ai-changes')
  const task = page.getByRole('listitem').filter({ hasText: batch })
  await expect(task).toContainText('“Tightened the summary.”')
  await expect(task).toContainText('“Adds the client named in the brief.”')
  const summary = task.getByRole('listitem').filter({ hasText: 'Summary' })
  await expect(summary.locator('del')).toHaveText('Before: Before.')
  await expect(summary.locator('ins')).toHaveText(`After: AI summary ${stamp}`)
  await page.screenshot({ path: testInfo.outputPath('ai-changes.png'), fullPage: true })
  await task.getByRole('button', { name: 'Undo all 2' }).click()
  await expect(page.getByRole('group', { name: 'Confirm removal' })).toContainText(
    `“Batch ${stamp}”`,
  )
  await page.getByRole('button', { name: 'Undo and remove' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Undid 2 changes.' })).toBeVisible()
  expect(read().summary).toBe('Before.')
  expect((await page.request.get(`/api/clients/${added.id}`)).status()).toBe(404)

  // Mistakes are answered clearly: a body that is not JSON is a 400, an invalid page composition
  // says where each problem is, and SVG is refused.
  const raw = await http.newContext()
  try {
    const bad = await raw.post(`${base}/api/ai/request`, {
      headers: { ...key, 'Content-Type': 'application/json' },
      data: Buffer.from('{not json'),
    })
    expect(bad.status()).toBe(400)
    expect((await bad.json()).error).toMatch(/not valid JSON/)
    // Valid JSON that is not a request.
    const notRequest = await raw.post(`${base}/api/ai/request`, { headers: key, data: ['read'] })
    expect(notRequest.status()).toBe(400)
    expect((await notRequest.json()).error).toMatch(/one JSON object/)
    const invalid = await raw.post(`${base}/api/ai/request`, {
      headers: key,
      data: {
        action: 'create',
        collection: 'pages',
        rationale: 'Test.',
        data: {
          title: `Bad ${stamp}`,
          slug: `bad-${stamp}`,
          composition: {
            root: { props: {} },
            content: [{ type: 'Services', props: { id: 's', mode: 'sometimes' } }],
          },
        },
      },
    })
    expect(invalid.status()).toBe(400)
    const problems = (await invalid.json()) as { error: string; issues: { path: string }[] }
    expect(problems.issues.map((i) => i.path)).toContain('composition.content.0.props.mode')
    expect(problems.error).toContain('composition.content.0.props.mode')
    const svg = await raw.post(`${base}/api/ai/request`, {
      headers: key,
      multipart: {
        request: JSON.stringify({
          action: 'upload',
          collection: 'media',
          rationale: 'Test.',
          data: { alt: 'Logo' },
        }),
        file: {
          name: 'logo.svg',
          mimeType: 'image/svg+xml',
          buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),
        },
      },
    })
    expect(svg.status()).toBe(400)
    expect((await svg.json()).error).toMatch(/SVG images are not accepted/)
  } finally {
    await raw.dispose()
  }

  // The MCP server agrees a protocol version, and validate_composition checks the records a
  // composition points to on the live site, as an error when one is missing or it is invalid.
  const mcp = spawn(process.execPath, ['scripts/mcp.mjs'], { env: bridgeEnv })
  const replies = new Map<number, { result?: Record<string, unknown> }>()
  createInterface({ input: mcp.stdout }).on('line', (line) => {
    const message = JSON.parse(line)
    replies.set(message.id, message)
  })
  let asked = 0
  const ask = async (method: string, params: Record<string, unknown>) => {
    const id = ++asked
    mcp.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n')
    await expect.poll(() => replies.has(id), { timeout: 60_000 }).toBe(true)
    return replies.get(id)!.result as {
      protocolVersion?: string
      isError?: boolean
      content?: { type?: string; text: string }[]
    }
  }
  const validate = (composition: unknown, extra: Record<string, unknown> = {}) =>
    ask('tools/call', { name: 'validate_composition', arguments: { composition, ...extra } })
  const services = (ids: number[]) => ({
    root: { props: {} },
    content: [
      {
        type: 'Services',
        props: {
          id: 's',
          heading: 'Ours',
          mode: 'manual',
          order: 'default',
          serviceIds: ids,
          limit: 12,
        },
      },
    ],
  })
  try {
    expect((await ask('initialize', { protocolVersion: '1999-01-01' })).protocolVersion).toBe(
      '2025-11-25',
    )
    expect((await ask('initialize', { protocolVersion: '2025-03-26' })).protocolVersion).toBe(
      '2025-03-26',
    )
    const found = await validate(services([service.id]), { environment: 'live' })
    expect(found.isError, found.content?.[0].text).toBeUndefined()
    const gone = await validate(services([service.id, 999999]), { environment: 'live' })
    expect(gone.isError).toBe(true)
    expect(JSON.parse(gone.content![0].text).missing.services).toEqual([999999])
    expect((await validate({ root: { props: {} }, content: [{ type: 'Services' }] })).isError).toBe(
      true,
    )
    const nested = await validate(
      {
        root: { props: {} },
        content: [{ type: 'GlobalBlock', props: { id: 'g', blockId: null } }],
      },
      { kind: 'block' },
    )
    expect(nested.isError).toBe(true)
    expect(nested.content![0].text).toContain('cannot contain another one')

    // describe_collection: the fields, and which the AI may write.
    const call = async (name: string, args: Record<string, unknown>) => {
      const result = await ask('tools/call', { name, arguments: { environment: 'live', ...args } })
      expect(result.isError, result.content?.[0].text).toBeUndefined()
      return JSON.parse(result.content![0].text).live
    }
    const facts = await call('describe_collection', { collection: 'approved-facts' })
    expect(facts.schema.properties.citable['x-ai-writable']).toBe(false)
    expect(facts.schema.properties.statement['x-ai-writable']).toBe(true)
    // cms_batch: two records in one go, then read back with select, limit and sort.
    const batched = await call('cms_batch', {
      rationale: 'Adds the two clients named in the brief.',
      operations: [
        { action: 'create', collection: 'clients', data: { name: `MCP A ${stamp}` } },
        { action: 'create', collection: 'clients', data: { name: `MCP B ${stamp}` } },
      ],
    })
    const ids = batched.results.map((r: { id: number }) => r.id)
    expect(ids).toHaveLength(2)
    const listed = await call('cms_read', {
      collection: 'clients',
      where: { name: { like: `MCP ${stamp}` } },
      select: ['name'],
      sort: '-name',
      limit: 1,
    })
    expect(listed).toMatchObject({ totalDocs: 2, hasNextPage: true })
    expect(listed.docs[0]).toMatchObject({ name: `MCP B ${stamp}` })
    expect(listed.docs[0].logo).toBeUndefined()
    for (const id of ids) await page.request.delete(`/api/clients/${id}`, { headers: origin })

    // preview_page: the first screen at each width, as images the AI can see.
    const shots = await ask('tools/call', {
      name: 'preview_page',
      arguments: { environment: 'live', paths: ['/'], widths: [390, 1440], motion: 'reduce' },
    })
    expect(shots.isError, shots.content?.[0].text).toBeUndefined()
    expect(shots.content!.filter((c) => c.type === 'image')).toHaveLength(2)
    const summary = JSON.parse(shots.content![0].text)
    expect(summary.pages[0].shots.map((s: { width: number }) => s.width)).toEqual([390, 1440])
    rmSync(summary.out, { recursive: true, force: true })

    // Every tool is listed, with its input schema.
    const { tools } = (await ask('tools/list', {})) as unknown as {
      tools: { name: string; description: string; inputSchema: { type: string } }[]
    }
    expect(tools.map((t) => t.name).sort()).toEqual([
      'audit_site',
      'cms_batch',
      'cms_read',
      'cms_upload_image',
      'cms_write',
      'describe_collection',
      'designos_check',
      'designos_context',
      'list_sections',
      'preview_page',
      'site_health',
      'validate_composition',
    ])
    for (const tool of tools) {
      expect(tool.inputSchema.type).toBe('object')
      expect(tool.description.length).toBeGreaterThan(40)
    }
    // designos_check and designos_context: the connection's scope, and the site's content saved
    // to the context file (a throwaway one here).
    const checked = await ask('tools/call', { name: 'designos_check', arguments: {} })
    expect(checked.isError, checked.content?.[0].text).toBeUndefined()
    expect(JSON.parse(checked.content![0].text).live.scope).toBeTruthy()
    const context = await ask('tools/call', { name: 'designos_context', arguments: {} })
    expect(context.isError, context.content?.[0].text).toBeUndefined()
    const saved = JSON.parse(context.content![0].text)
    expect(saved.file).toBe(contextFile)
    expect(saved.summary.live.collections.map((c: { slug: string }) => c.slug)).toContain(
      'services',
    )
    rmSync(contextFile, { force: true })
    // cms_write: a draft, then an update from that read. A stale update comes back as a tool
    // error the AI can read, not as a protocol error.
    const client = await call('cms_write', {
      action: 'create',
      collection: 'clients',
      data: { name: `MCP W ${stamp}` },
      rationale: 'Adds a client named in the brief.',
    })
    const stale = await ask('tools/call', {
      name: 'cms_write',
      arguments: {
        environment: 'live',
        action: 'update',
        collection: 'clients',
        id: client.id,
        data: { name: 'Stale' },
        expectedUpdatedAt: '2000-01-01T00:00:00.000Z',
        rationale: 'Renames it.',
      },
    })
    expect(stale.isError).toBe(true)
    expect(stale.content![0].text).toMatch(/changed since you read it/)
    const renamed = await call('cms_write', {
      action: 'update',
      collection: 'clients',
      id: client.id,
      data: { name: `MCP W2 ${stamp}` },
      expectedUpdatedAt: client.updatedAt,
      rationale: 'Renames it.',
    })
    expect(renamed.name).toBe(`MCP W2 ${stamp}`)
    await page.request.delete(`/api/clients/${client.id}`, { headers: origin })
    // cms_upload_image: a PNG from this folder goes to the live site as multipart form data, and
    // its description is an AI draft for a person to check.
    mkdirSync(path.join('.designos', 'tmp'), { recursive: true })
    const photo = path.join('.designos', 'tmp', `mcp-${stamp}.png`)
    writeFileSync(
      photo,
      Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
        'base64',
      ),
    )
    try {
      const uploaded = await call('cms_upload_image', {
        file: photo,
        alt: `MCP upload ${stamp}`,
        rationale: 'Adds a photo for the brief.',
      })
      expect(uploaded).toMatchObject({
        alt: `MCP upload ${stamp}`,
        altSource: 'ai-draft',
        mimeType: 'image/png',
      })
      const file = await page.request.get(uploaded.url)
      expect(file.status()).toBe(200)
      expect(file.headers()['content-type']).toBe('image/png')
      await page.request.delete(`/api/media/${uploaded.id}`, { headers: origin })
    } finally {
      rmSync(photo, { force: true })
    }
    const both = await ask('tools/call', {
      name: 'cms_upload_image',
      arguments: {
        environment: 'live',
        file: 'x.png',
        url: 'https://example.com/x.png',
        rationale: 'x',
      },
    })
    expect(both.isError).toBe(true)
    expect(both.content![0].text).toBe('Give either file or url.')
    // list_sections, site_health and audit_site.
    const sections = await ask('tools/call', { name: 'list_sections', arguments: {} })
    expect(sections.isError, sections.content?.[0].text).toBeUndefined()
    expect(sections.content![0].text).toContain('FAQ')
    const health = await call('site_health', {})
    expect(health).toBeTruthy()
    const audited = await ask('tools/call', {
      name: 'audit_site',
      arguments: { url: base, maxPages: 2 },
    })
    expect(audited.isError, audited.content?.[0].text).toBeUndefined()
    const report = audited.content![0].text.match(/Full data: (.+report\.json)$/)?.[1]
    expect(report).toBeTruthy()
    rmSync(path.dirname(report!), { recursive: true, force: true })

    // Composing: a page made of sections from list_sections, written as a workspace draft. The
    // AI sees it with preview_page in draft mode; Live doesn't have it.
    const pagePath = `/mcp-page-${stamp}`
    const composed = await call('cms_write', {
      action: 'create',
      collection: 'pages',
      data: {
        title: `MCP page ${stamp}`,
        slug: pagePath.slice(1),
        summary: 'What we offer.',
        composition: services([service.id]),
      },
      rationale: 'Adds the services page from the agreed sitemap.',
    })
    expect(composed._status).toBe('draft')
    expect(composed.composition.content.map((s: { type: string }) => s.type)).toEqual(['Services'])
    const drafted = await ask('tools/call', {
      name: 'preview_page',
      arguments: { environment: 'live', paths: [pagePath], widths: [390], draft: true },
    })
    expect(drafted.isError, drafted.content?.[0].text).toBeUndefined()
    const draftShot = JSON.parse(drafted.content![0].text)
    expect(draftShot.pages[0].h1).toBe(`MCP page ${stamp}`)
    expect(drafted.content!.filter((c) => c.type === 'image').length).toBeGreaterThan(0)
    rmSync(draftShot.out, { recursive: true, force: true })
    const visitor = await http.newContext()
    expect((await visitor.get(`${base}${pagePath}`)).status()).toBe(404)
    // Marking it published is refused: AI writes stay drafts, and only a person publishes.
    const pushed = await ask('tools/call', {
      name: 'cms_write',
      arguments: {
        environment: 'live',
        action: 'update',
        collection: 'pages',
        id: composed.id,
        data: { _status: 'published' },
        expectedUpdatedAt: composed.updatedAt,
        rationale: 'Publishes the page.',
      },
    })
    expect(pushed.isError).toBe(true)
    expect(pushed.content![0].text).toMatch(/saves drafts; a person saves and publishes them/)
    expect(
      (await (await page.request.get(`/api/pages/${composed.id}?draft=true`)).json())._status,
    ).toBe('draft')
    expect((await visitor.get(`${base}${pagePath}`)).status()).toBe(404)
    // A field a person locked is refused through MCP too, as an error the AI can read.
    const current = async () =>
      (await (await page.request.get(`/api/protection?collection=pages&id=${composed.id}`)).json())
        .updatedAt as string
    const locked = await page.request.post(`/api/protection?collection=pages&id=${composed.id}`, {
      headers: origin,
      data: { field: 'title', state: 'locked', updatedAt: await current() },
    })
    expect(locked.ok(), await locked.text()).toBe(true)
    const refused = await ask('tools/call', {
      name: 'cms_write',
      arguments: {
        environment: 'live',
        action: 'update',
        collection: 'pages',
        id: composed.id,
        data: { title: 'Locked?' },
        expectedUpdatedAt: await current(),
        rationale: 'Renames the page.',
      },
    })
    expect(refused.isError).toBe(true)
    expect(refused.content![0].text).toMatch(/locked/i)
    // Records only people handle are out of the AI's reach.
    for (const collection of ['form-submissions', 'site-releases', 'audit-log', 'users']) {
      const outside = await ask('tools/call', {
        name: 'cms_write',
        arguments: {
          environment: 'live',
          action: 'create',
          collection,
          data: {},
          rationale: 'Tries a record only people handle.',
        },
      })
      expect(outside.isError, collection).toBe(true)
      expect(outside.content![0].text, collection).toMatch(/not available to the AI connection/)
    }
    // Fixes in one named batch, as after an audit: the AI writes them with cms_batch, and the
    // owner sees them together under that name in Changes by AI.
    const fixes = `search-fixes-${stamp}`
    const fixed = await call('cms_batch', {
      rationale: 'Adds the search description the audit found missing.',
      batchId: fixes,
      batchName: `Search fixes ${stamp}`,
      operations: [
        {
          action: 'update',
          collection: 'pages',
          id: composed.id,
          data: { seo: { description: `What we offer, from ${stamp}.` } },
          expectedUpdatedAt: await current(),
        },
      ],
    })
    expect(fixed.results).toHaveLength(1)
    await page.goto('/admin/ai-changes')
    const named = page.getByRole('listitem').filter({ hasText: `Search fixes ${stamp}` })
    await expect(named).toContainText('“Adds the search description the audit found missing.”')
    await visitor.dispose()
    // Locked content can't be deleted, so the person unlocks the title first.
    const unlocked = await page.request.post(`/api/protection?collection=pages&id=${composed.id}`, {
      headers: origin,
      data: { field: 'title', state: 'default', updatedAt: await current() },
    })
    expect(unlocked.ok(), await unlocked.text()).toBe(true)
    const removed = await page.request.delete(`/api/pages/${composed.id}`, { headers: origin })
    expect(removed.ok(), await removed.text()).toBe(true)

    // Protocol mistakes are JSON-RPC errors: an unknown tool or method, and a line that isn't
    // JSON. A notification gets no answer, and the server goes on answering.
    const rpc = async (line: string, id: number | null) => {
      mcp.stdin.write(line + '\n')
      await expect.poll(() => replies.has(id as number), { timeout: 30_000 }).toBe(true)
      return (replies.get(id as number) as { error?: { code: number; message: string } }).error
    }
    const unknownTool = ++asked
    expect(
      await rpc(
        JSON.stringify({
          jsonrpc: '2.0',
          id: unknownTool,
          method: 'tools/call',
          params: { name: 'no_such_tool', arguments: {} },
        }),
        unknownTool,
      ),
    ).toEqual({ code: -32602, message: 'Unknown tool: no_such_tool' })
    const unknownMethod = ++asked
    expect(
      (
        await rpc(
          JSON.stringify({ jsonrpc: '2.0', id: unknownMethod, method: 'resources/list' }),
          unknownMethod,
        )
      )?.code,
    ).toBe(-32601)
    expect((await rpc('not json', null))?.code).toBe(-32700)
    mcp.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n')
    expect(await ask('ping', {})).toEqual({})
  } finally {
    mcp.kill()
  }
  await page.goto('/admin')

  // Off again: read-only.
  await panel.getByRole('button', { name: 'Turn off' }).click()
  await expect(panel.getByText('Read-only', { exact: true })).toBeVisible()

  // The key lasts 90 days. From 14 days before, the panel asks for renewal; an expired key stops
  // working until an administrator renews it with one click. (The test moves the date directly.)
  await expect(panel.getByText(/key works until/)).toBeVisible()
  // What the AI tool sees: its status, asked with its key.
  const liveStatus = async () => {
    const context = await http.newContext()
    try {
      const res = await context.get(`${base}/api/ai/info?for=status`, { headers: key })
      return { status: res.status(), ...(await res.json()) }
    } finally {
      await context.dispose()
    }
  }
  const db = new pg.Client({ connectionString: databaseURL })
  await db.connect()
  const expires = (sqlInterval: string) =>
    db.query(
      `UPDATE users SET ai_key_expires_at = now() + $1::interval WHERE ai_connection = 'live'`,
      [sqlInterval],
    )
  try {
    await expires('10 days')
    await page.reload()
    await expect(panel.getByRole('alert')).toContainText('stops working in 10 days')
    // The AI tool is told too, so it can pass the message on.
    expect((await liveStatus()).warning).toContain('stops working in 10 days')
    await expires('-1 minute')
    const expired = await liveStatus()
    expect(expired.status).toBe(401)
    expect(expired.error).toMatch(/may have expired/)
    await page.reload()
    await expect(panel.getByText('Expired', { exact: true })).toBeVisible()
    await panel.getByRole('button', { name: 'Renew for 90 days' }).click()
    await expect(panel.getByText(/works for 90 more days/)).toBeVisible()
    await expect(panel.getByRole('alert')).toHaveCount(0)
    const renewed = await liveStatus()
    expect(renewed.status).toBe(200)
    expect(renewed.warning).toBeUndefined()
  } finally {
    await db.end()
  }

  // Disconnected: the key stops working.
  page.once('dialog', (d) => d.accept())
  await panel.getByRole('button', { name: 'Disconnect' }).click()
  await expect(panel.getByText('Not connected', { exact: true })).toBeVisible()
  expect(() => bridge('check')).toThrow(/not valid any more/)

  rmSync(liveFile, { force: true })
  await page.request.delete(`/api/services/${service.id}`, { headers: origin })
})
