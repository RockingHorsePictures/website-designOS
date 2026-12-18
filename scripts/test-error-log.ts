// The server error log on a disposable database: errors group with a count, a group marked fixed
// comes back when it happens again, editors are notified of new and returning errors, old groups
// are removed, and reporting writes to the log.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import nextEnv from '@next/env'
nextEnv.loadEnvConfig(process.cwd())
if (process.env.SITE_ENV !== 'local') throw new Error('Disposable local database only.')
const { getPayload } = await import('payload')
const { sql } = await import('@payloadcms/db-postgres')
const { default: config } = await import('../payload.config')
const log = await import('../src/lib/error-log')
const { reportServerError } = await import('../src/lib/error-report')
const { notificationsFor } = await import('../src/lib/notifications')
const payload = await getPayload({ config })
const db = (
  payload.db as unknown as {
    drizzle: { execute: (q: unknown) => Promise<{ rows: Record<string, unknown>[] }> }
  }
).drizzle
const at = (iso: string) => new Date(iso)
const report = (message: string, route = '/api/forms') =>
  log.errorReport(
    new Error(message),
    { path: `${route}?x=1`, method: 'POST' },
    { routePath: route, routeType: 'route' },
  )

before(() => db.execute(sql`DELETE FROM designos_errors`))
after(async () => {
  await db.execute(sql`DELETE FROM designos_errors`).catch(() => undefined)
  await payload.destroy()
})
// Cases run in order and build on each other.
let form: Awaited<ReturnType<typeof log.errorGroups>>['groups'][number]

test('errors group by fault, with a count and first and last seen', async () => {
  await log.recordError(payload, report('Form 1234 failed'), at('2026-12-18T08:00:00Z'))
  await log.recordError(payload, report('Form 5678 failed'), at('2026-12-18T09:00:00Z'))
  await log.recordError(payload, report('Upload failed', '/api/media'), at('2026-12-18T09:30:00Z'))
  const summary = await log.errorGroups(payload, 7, at('2026-12-18T10:00:00Z'))
  assert.equal(summary.open, 2)
  assert.equal(summary.errors, 3)
  form = summary.groups.find((g) => g.route === '/api/forms')!
  assert.equal(form.count, 2)
  assert.equal(form.message, 'Form <n> failed')
  assert.equal(form.path, '/api/forms')
  assert.equal(form.firstSeen, '2026-12-18T08:00:00.000Z')
  assert.equal(form.lastSeen, '2026-12-18T09:00:00.000Z')
})

test('a group marked fixed comes back when the error happens again', async () => {
  assert.equal(await log.markErrorFixed(payload, form.id, at('2026-12-18T10:00:00Z')), true)
  assert.equal(await log.markErrorFixed(payload, 999999), false)
  const summary = await log.errorGroups(payload, 7, at('2026-12-18T10:05:00Z'))
  assert.equal(summary.open, 1)
  assert.equal(summary.groups.at(-1)!.id, form.id, 'fixed groups are listed after open ones')
  assert.ok(summary.groups.at(-1)!.fixedAt)
  await log.recordError(payload, report('Form 4242 failed'), at('2026-12-18T11:00:00Z'))
  const back = (await log.errorGroups(payload, 7, at('2026-12-18T11:05:00Z'))).groups.find(
    (g) => g.id === form.id,
  )!
  assert.equal(back.fixedAt, null)
  assert.equal(back.reopenedAt, '2026-12-18T11:00:00.000Z')
  assert.equal(back.count, 3)
})

test('editors and administrators are notified of new errors and returning ones; contributors are not', async () => {
  const since = await log.errorsSince(payload, '2026-12-18T09:15:00Z', 10)
  assert.deepEqual(since.map((g) => g.route).sort(), ['/api/forms', '/api/media'])
  // Notifications depend only on the role, so stand-in people are enough.
  const person = (role: string) =>
    ({ id: 999999, role, email: `${role}@errors.test`, collection: 'users' }) as never
  const noticed = async (role: string) =>
    (await notificationsFor(payload, person(role), at('2026-12-18T12:00:00Z'))).items.filter(
      (i) => i.kind === 'server-error',
    )
  const editorSees = await noticed('editor')
  assert.ok(
    editorSees.some((i) => i.title.startsWith('A fixed server error came back: Form <n> failed')),
  )
  assert.ok(editorSees.some((i) => i.title.startsWith('New server error: Upload failed')))
  assert.equal((await noticed('admin')).length, 2)
  assert.equal((await noticed('contributor')).length, 0)
})

test('groups not seen for 90 days are removed', async () => {
  await log.pruneErrors(payload, at('2027-03-25T00:00:00Z'))
  assert.equal((await log.errorGroups(payload, 400, at('2027-03-25T00:00:00Z'))).groups.length, 0)
})

test('reporting an error writes it to the log', async () => {
  await reportServerError(
    new Error('Reported 7777 times'),
    { path: '/x?y=z', method: 'GET' },
    { routePath: '/x', routeType: 'render' },
    async () => payload,
  )
  const { rows } = await db.execute(sql`SELECT message, path, kind FROM designos_errors`)
  assert.deepEqual(rows, [{ message: 'Reported <n> times', path: '/x', kind: 'render' }])
})
