// Security regressions from the 1.0 audit (docs/ROADMAP_1.0.md, Phase 1). Disposable local
// database only: creates and removes its own accounts.
import nextEnv from '@next/env'
import assert from 'node:assert/strict'
import { createHmac, randomBytes } from 'node:crypto'
nextEnv.loadEnvConfig(process.cwd())
if (process.env.SITE_ENV !== 'local') throw new Error('Disposable local database only.')
const { getPayload } = await import('payload')
const { sql } = await import('@payloadcms/db-postgres')
const { default: config } = await import('../payload.config')
const apiKeyMigration = await import('../src/migrations/20261215_170000_api_keys_ai_only')
const payload = await getPayload({ config })
const db = (
  payload.db as unknown as { drizzle: { execute: (q: unknown) => Promise<{ rows: unknown[] }> } }
).drizzle

const stamp = `sec${Date.now()}`
const created: number[] = []
const person = async (role: 'admin' | 'editor' | 'ai', extra: Record<string, unknown> = {}) => {
  const doc = await payload.create({
    collection: 'users',
    overrideAccess: true,
    data: {
      name: `${stamp} ${role}`,
      email: `${stamp}-${role}-${created.length}@example.test`,
      password: randomBytes(24).toString('base64url'),
      role,
      ...extra,
    } as never,
  })
  created.push(doc.id as number)
  return { ...doc, collection: 'users' as const }
}
const keyColumns = async (id: number) =>
  (
    await db.execute(
      sql`SELECT enable_a_p_i_key AS enabled, api_key AS key, api_key_index AS idx FROM users WHERE id = ${id}`,
    )
  ).rows[0] as { enabled: boolean | null; key: string | null; idx: string | null }
const signInWithKey = async (key: string) =>
  (await payload.auth({ headers: new Headers({ Authorization: `users API-Key ${key}` }) })).user
const index = (key: string) => createHmac('sha256', payload.secret).update(key).digest('hex')

try {
  // 1. A signed-in person cannot give their own account an API key (the audit's high finding:
  //    PATCH /api/users/<self> with {"apiKey": "..."} created a hidden permanent key).
  const editor = await person('editor')
  const ownKey = randomBytes(32).toString('hex')
  // Exactly the exploit (apiKey alone), then with the other key fields too.
  for (const data of [
    { apiKey: ownKey },
    { enableAPIKey: true, apiKey: ownKey, apiKeyIndex: index(ownKey) },
  ])
    await payload
      .update({
        collection: 'users',
        id: editor.id,
        user: editor,
        overrideAccess: false,
        data: data as never,
      })
      .catch((error: { status?: number }) => assert.equal(error.status, 400))
  const afterSelf = await keyColumns(editor.id as number)
  assert.equal(afterSelf.idx, null, 'an editor cannot set their own key')
  assert.equal(afterSelf.key, null)
  assert.notEqual(afterSelf.enabled, true)
  assert.equal(await signInWithKey(ownKey), null)

  // 2. An administrator cannot issue a key to a person through the API or admin either.
  const admin = await person('admin')
  const adminKey = randomBytes(32).toString('hex')
  await payload.update({
    collection: 'users',
    id: editor.id,
    user: admin,
    overrideAccess: false,
    data: { enableAPIKey: true, apiKey: adminKey } as never,
  })
  assert.equal((await keyColumns(editor.id as number)).idx, null, 'admins cannot issue keys')
  await payload.update({
    collection: 'users',
    id: admin.id,
    user: admin,
    overrideAccess: false,
    data: { enableAPIKey: true, apiKey: adminKey } as never,
  })
  assert.equal((await keyColumns(admin.id as number)).idx, null, 'admins cannot key themselves')
  // Nor read whether anyone has one.
  const read = await payload.findByID({
    collection: 'users',
    id: editor.id,
    user: admin,
    overrideAccess: false,
  })
  for (const field of ['apiKey', 'apiKeyIndex', 'enableAPIKey'])
    assert(
      !(field in read) || !(read as unknown as Record<string, unknown>)[field],
      `${field} is not readable`,
    )

  // 3. Server code cannot attach a key to anything but the live AI connection.
  await assert.rejects(
    payload.update({
      collection: 'users',
      id: editor.id,
      overrideAccess: true,
      data: { enableAPIKey: true, apiKey: adminKey } as never,
    }),
    /live AI connection/,
  )
  const localAI = await person('ai')
  await assert.rejects(
    payload.update({
      collection: 'users',
      id: localAI.id,
      overrideAccess: true,
      data: { enableAPIKey: true, apiKey: adminKey } as never,
    }),
    /live AI connection/,
    'local AI accounts sign in with their own password, never a key',
  )

  // 4. A key left from before the fix signs nobody in, and the migration removes it.
  const legacyKey = randomBytes(32).toString('hex')
  await db.execute(
    sql`UPDATE users SET enable_a_p_i_key = true, api_key_index = ${index(legacyKey)} WHERE id = ${editor.id}`,
  )
  assert.equal(await signInWithKey(legacyKey), null, 'key sign-in refuses people')
  await apiKeyMigration.up({ db: payload.db.drizzle, payload, req: {} } as never)
  const cleared = await keyColumns(editor.id as number)
  assert.equal(cleared.idx, null, 'the migration clears keys held by people')
  assert.equal(cleared.enabled, false)

  // 5. The live AI connection's key works, and stops working the moment the account is changed
  //    to anything else.
  const liveKey = randomBytes(32).toString('hex')
  const live = await person('ai', { aiConnection: 'live', aiReadOnly: true })
  await payload.update({
    collection: 'users',
    id: live.id,
    overrideAccess: true,
    data: { enableAPIKey: true, apiKey: liveKey } as never,
  })
  assert.equal((await signInWithKey(liveKey))?.id, live.id, 'the live AI key signs in')
  await apiKeyMigration.up({ db: payload.db.drizzle, payload, req: {} } as never)
  assert.equal((await signInWithKey(liveKey))?.id, live.id, 'the migration keeps the live key')
  await payload.update({
    collection: 'users',
    id: live.id,
    user: admin,
    overrideAccess: false,
    data: { role: 'editor' },
  })
  assert.equal((await keyColumns(live.id as number)).idx, null, 'a demoted account loses its key')
  assert.equal(await signInWithKey(liveKey), null)

  console.log(
    'PASS: API keys only for the live AI connection (no self-issued, admin-issued or server-issued keys for people; keys unreadable; legacy keys refused and cleared by migration; demotion revokes).',
  )
} catch (error) {
  console.error(error)
  process.exitCode = 1
} finally {
  for (const id of created.reverse())
    await payload.delete({ collection: 'users', id, overrideAccess: true }).catch(() => undefined)
  process.exit(process.exitCode ?? 0)
}
