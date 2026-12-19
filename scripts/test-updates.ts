// Updates installed from Overview (src/lib/site-updates.ts) on a disposable database, against a
// local stand-in for GitHub's API: the key is checked before it's saved and stored sealed, the
// update's state is read from its pull request, commit statuses and deployments, Install starts the
// workflow's install job only when the update is ready, and every key change is audited.
import assert from 'node:assert/strict'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { after, before, beforeEach, test } from 'node:test'
import nextEnv from '@next/env'
nextEnv.loadEnvConfig(process.cwd())
if (process.env.SITE_ENV !== 'local') throw new Error('Disposable local database only.')
const { getPayload } = await import('payload')
const { sql } = await import('@payloadcms/db-postgres')
const { default: config } = await import('../payload.config')
const updates = await import('../src/lib/site-updates')
const { summaryMarker } = await import('../src/lib/update-readiness.mjs')
const payload = await getPayload({ config })
const db = (
  payload.db as unknown as {
    drizzle: { execute: (q: unknown) => Promise<{ rows: Record<string, unknown>[] }> }
  }
).drizzle

const good = `github_pat_${'a'.repeat(30)}`
const noPulls = `github_pat_${'b'.repeat(30)}`
const admin = { email: 'admin@example.test', role: 'admin', name: 'Sam Admin' }

// The stand-in for GitHub. `world` is what it answers; `calls` records what it was asked.
type Call = { method: string; path: string; body: unknown; auth: string | undefined }
let calls: Call[] = []
const world = {
  status: 'success' as string,
  mergeable: true as boolean | null,
  pullBody: summaryMarker({
    version: 1,
    tag: 'v1.2.0',
    conflicts: 0,
    checksFailed: 0,
    destructive: [],
    workflowChanges: 0,
  }),
  pulls: true,
  dispatch: 204,
  dispatchMessage: '',
  revoked: false,
}
const repo = '/repos/acme/site'
function answer(req: IncomingMessage, res: ServerResponse, raw: string) {
  const url = new URL(req.url || '/', 'http://stub')
  const path = url.pathname + url.search
  const auth = req.headers.authorization
  calls.push({ method: req.method || 'GET', path, body: raw ? JSON.parse(raw) : null, auth })
  const send = (status: number, body: unknown, headers: Record<string, string> = {}) => {
    res.writeHead(status, { 'Content-Type': 'application/json', ...headers })
    res.end(status === 204 ? undefined : JSON.stringify(body))
  }
  if (path === '/repos/RockingHorsePictures/website-designOS/releases/latest')
    return send(200, { tag_name: 'v1.2.0', html_url: 'https://github.test/releases/v1.2.0' })
  const token = auth?.replace(/^Bearer /, '')
  if (token !== good && token !== noPulls) return send(401, { message: 'Bad credentials' })
  if (world.revoked) return send(401, { message: 'Bad credentials' })
  if (token === noPulls && path.startsWith(`${repo}/pulls`))
    return send(403, { message: 'Resource not accessible by personal access token' })
  const pull = {
    number: 7,
    title: 'Update Design OS to v1.2.0',
    body: world.pullBody,
    draft: false,
    mergeable: world.mergeable,
    html_url: 'https://github.test/acme/site/pull/7',
    head: { ref: 'designos/update-v1.2.0', sha: 'abc123' },
  }
  const routes: Record<string, () => void> = {
    [`GET ${repo}`]: () =>
      send(
        200,
        { default_branch: 'main' },
        { 'github-authentication-token-expiration': '2027-06-01 12:00:00 UTC' },
      ),
    [`GET ${repo}/actions/workflows`]: () => send(200, { workflows: [] }),
    [`GET ${repo}/pulls?state=open&per_page=1`]: () => send(200, []),
    [`GET ${repo}/commits/main/status`]: () => send(200, { state: 'success', statuses: [] }),
    [`GET ${repo}/pulls?state=open&per_page=100`]: () => send(200, world.pulls ? [pull] : []),
    [`GET ${repo}/pulls/7`]: () => send(200, pull),
    [`GET ${repo}/commits/abc123/status`]: () =>
      send(200, {
        state: world.status,
        statuses: [
          { context: 'Vercel', state: world.status, target_url: 'https://vercel.test/inspect' },
        ],
      }),
    [`GET ${repo}/deployments?sha=abc123&per_page=5`]: () => send(200, [{ id: 11 }]),
    [`GET ${repo}/deployments/11/statuses?per_page=1`]: () =>
      send(200, [{ state: 'success', environment_url: 'https://site-git-update.vercel.test' }]),
    [`GET ${repo}/actions/workflows/designos-update.yml/runs?per_page=1`]: () =>
      send(200, {
        workflow_runs: [
          {
            status: 'completed',
            conclusion: 'success',
            html_url: 'https://github.test/run/1',
            created_at: '2026-12-19T06:17:00Z',
            event: 'schedule',
          },
        ],
      }),
    [`POST ${repo}/actions/workflows/designos-update.yml/dispatches`]: () =>
      send(world.dispatch, { message: world.dispatchMessage }),
  }
  const key = `${req.method} ${path}`
  return Object.hasOwn(routes, key) ? routes[key]() : send(404, { message: 'Not Found' })
}
const server = createServer((req, res) => {
  let raw = ''
  req.on('data', (chunk) => (raw += chunk))
  req.on('end', () => answer(req, res, raw))
})

const audits = async () =>
  (
    await payload.find({
      collection: 'audit-log',
      where: { action: { in: ['update-key', 'update-installed'] } },
      sort: '-createdAt',
      limit: 10,
      overrideAccess: true,
      depth: 0,
    })
  ).docs as unknown as { action: string; summary: string; alert: boolean; actorEmail: string }[]
const row = async () =>
  (await db.execute(sql`SELECT * FROM designos_update_access WHERE id = 1`)).rows[0]

before(async () => {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  process.env.DESIGNOS_GITHUB_API = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  process.env.VERCEL_GIT_REPO_OWNER = 'acme'
  process.env.VERCEL_GIT_REPO_SLUG = 'site'
  process.env.DESIGNOS_UPDATE_WORKFLOW = 'on'
  await db.execute(sql`DELETE FROM designos_update_access`)
  await db.execute(sql`DELETE FROM audit_log WHERE action IN ('update-key', 'update-installed')`)
})
beforeEach(() => {
  calls = []
  Object.assign(world, { status: 'success', mergeable: true, pulls: true, dispatch: 204 })
  Object.assign(world, { dispatchMessage: '', revoked: false })
})
after(async () => {
  await db.execute(sql`DELETE FROM designos_update_access`)
  await db.execute(sql`DELETE FROM audit_log WHERE action IN ('update-key', 'update-installed')`)
  server.close()
  await payload.destroy()
})

test('only a GitHub address on this machine can stand in for GitHub, and only this site is updated', () => {
  const saved = process.env.DESIGNOS_GITHUB_API
  process.env.DESIGNOS_GITHUB_API = 'https://evil.example'
  assert.equal(updates.githubAPI(), 'https://api.github.com')
  process.env.DESIGNOS_GITHUB_API = saved
  assert.equal(
    updates.siteRepository({ VERCEL_GIT_REPO_OWNER: 'acme', VERCEL_GIT_REPO_SLUG: 'site' }),
    'acme/site',
  )
  assert.equal(updates.siteRepository({ DESIGNOS_SITE_REPOSITORY: '../etc' }), null)
  assert.equal(
    updates.siteRepository({ DESIGNOS_SITE_REPOSITORY: 'RockingHorsePictures/website-designOS' }),
    null,
    'never the product itself',
  )
  const link = new URL(updates.keyLink('acme/site'))
  assert.equal(
    link.origin + link.pathname,
    'https://github.com/settings/personal-access-tokens/new',
  )
  assert.equal(link.searchParams.get('target_name'), 'acme')
  assert.equal(link.searchParams.get('actions'), 'write')
  assert.equal(link.searchParams.get('pull_requests'), 'read')
  assert.equal(link.searchParams.get('statuses'), 'read')
  assert.equal(link.searchParams.get('contents'), null, 'the key never changes code')
})

test('a key is checked before it is saved', async () => {
  await assert.rejects(
    updates.saveKey(payload, `ghp_${'c'.repeat(36)}`, admin),
    /classic GitHub key/,
  )
  await assert.rejects(updates.saveKey(payload, 'hello', admin), /fine-grained key/)
  await assert.rejects(
    updates.saveKey(payload, `github_pat_${'z'.repeat(30)}`, admin),
    /didn't accept that key/,
  )
  await assert.rejects(updates.saveKey(payload, noPulls, admin), /Pull requests: Read-only/)
  assert.equal(await row(), undefined, 'nothing saved')
  assert.equal(calls.filter((c) => c.method !== 'GET').length, 0)
})

test('a saved key is sealed, audited, and shows its expiry', async () => {
  await updates.saveKey(payload, `  ${good}\n`, admin)
  const saved = await row()
  assert.ok(saved)
  assert.doesNotMatch(String(saved.sealed), /github_pat_/, 'stored sealed')
  assert.equal(saved.saved_by, 'Sam Admin')
  const [entry] = await audits()
  assert.equal(entry.action, 'update-key')
  assert.equal(entry.alert, true)
  assert.equal(entry.actorEmail, 'admin@example.test')
  assert.doesNotMatch(entry.summary, /github_pat_/)
  const state = await updates.updatesState(payload, { fresh: true })
  assert.equal(state.key.saved, true)
  assert.equal(state.key.expiresAt, '2027-06-01T12:00:00.000Z')
  assert.equal(state.key.problem, null)
  assert(calls.every((c) => !c.auth || c.auth === `Bearer ${good}` || c.path.includes('releases')))
})

test('a tested update is ready, with its preview', async () => {
  const state = await updates.updatesState(payload, { fresh: true })
  assert.equal(state.latest?.version, '1.2.0')
  assert.deepEqual(
    { ...state.pull, url: undefined },
    {
      number: 7,
      url: undefined,
      tag: 'v1.2.0',
      state: 'ready',
      reasons: [],
      previewURL: 'https://site-git-update.vercel.test',
      workflowChanges: false,
    },
  )
  assert.equal(state.run?.conclusion, 'success')
  assert.equal(state.replaceWorkflow, null)
})

test('Install is refused until the update is ready, and starts nothing', async () => {
  world.status = 'pending'
  await assert.rejects(updates.installUpdate(payload, admin), /still building/)
  world.status = 'success'
  world.pullBody = world.pullBody.replace('"conflicts":0', '"conflicts":1')
  await assert.rejects(
    updates.installUpdate(payload, admin),
    /changed on this site and in the update/,
  )
  world.pullBody = world.pullBody.replace('"conflicts":1', '"conflicts":0')
  world.pulls = false
  await assert.rejects(updates.installUpdate(payload, admin), /No update is waiting/)
  assert.equal(calls.filter((c) => c.method === 'POST').length, 0)
  process.env.DESIGNOS_UPDATE_WORKFLOW = 'old'
  world.pulls = true
  await assert.rejects(updates.installUpdate(payload, admin), /replace it/)
  const state = await updates.updatesState(payload, { fresh: true })
  assert.match(
    state.replaceWorkflow?.editURL || '',
    /\/acme\/site\/edit\/main\/\.github\/workflows\/designos-update\.yml$/,
  )
  assert.match(state.replaceWorkflow?.text || '', /scripts\/install-update\.mjs/)
  process.env.DESIGNOS_UPDATE_WORKFLOW = 'on'
})

test('an older workflow that refuses the install input is explained', async () => {
  world.dispatch = 422
  world.dispatchMessage = 'Unexpected inputs provided: ["install", "requested_by"]'
  await assert.rejects(updates.installUpdate(payload, admin), /older copy/)
  world.dispatch = 403
  await assert.rejects(updates.installUpdate(payload, admin), /Actions: Read and write/)
  assert.equal(await row().then((r) => r?.install_tag), null)
})

test('Install starts the install job, records who asked, and Overview follows it', async () => {
  const tag = await updates.installUpdate(payload, { ...admin, name: 'Sam "Admin"' })
  assert.equal(tag, 'v1.2.0')
  const dispatch = calls.find((c) => c.method === 'POST')
  assert.deepEqual(dispatch?.body, {
    ref: 'main',
    inputs: { install: 'true', requested_by: 'Sam "Admin"' },
  })
  const [entry] = await audits()
  assert.equal(entry.action, 'update-installed')
  assert.match(entry.summary, /v1\.2\.0/)
  world.pulls = false // merged
  const state = await updates.updatesState(payload, { fresh: true })
  assert.equal(state.installing?.tag, 'v1.2.0')
  assert.equal(state.installed, null)
  // Once the site runs a version at least as new, Overview says it's installed.
  await db.execute(sql`UPDATE designos_update_access SET install_tag = 'v0.9.0' WHERE id = 1`)
  const done = await updates.updatesState(payload, { fresh: true })
  assert.equal(done.installing, null)
  assert.equal(done.installed?.tag, 'v0.9.0')
})

test('Check now starts the workflow without installing', async () => {
  await updates.checkNow(payload)
  const dispatch = calls.find((c) => c.method === 'POST')
  assert.deepEqual(dispatch?.body, { ref: 'main' })
})

test('a revoked key, or one sealed with a rotated-away secret, asks for a new key', async () => {
  world.revoked = true
  const revoked = await updates.updatesState(payload, { fresh: true })
  assert.match(revoked.key.problem || '', /expired or was deleted/)
  world.revoked = false
  await db.execute(sql`UPDATE designos_update_access SET sealed = 'v1.AAAA.BBBB.CCCC' WHERE id = 1`)
  const unreadable = await updates.updatesState(payload, { fresh: true })
  assert.match(unreadable.key.problem || '', /site's secret changed/)
  await assert.rejects(updates.checkNow(payload), /Save a GitHub key first/)
})

test('removing the key is audited', async () => {
  await updates.removeKey(payload, admin)
  assert.equal(await row(), undefined)
  const [entry] = await audits()
  assert.match(entry.summary, /Removed the GitHub key/)
  assert.equal((await updates.updatesState(payload, { fresh: true })).key.saved, false)
})
