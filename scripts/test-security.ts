// Security regressions from the 1.0 audit (docs/ROADMAP_1.0.md, Phase 1). Disposable local
// database only: creates and removes its own accounts.
import nextEnv from '@next/env'
import assert from 'node:assert/strict'
import { createHmac, randomBytes } from 'node:crypto'
nextEnv.loadEnvConfig(process.cwd())
if (process.env.SITE_ENV !== 'local') throw new Error('Disposable local database only.')
const { getPayload, createLocalReq } = await import('payload')
const { sql } = await import('@payloadcms/db-postgres')
const { default: config } = await import('../payload.config')
const apiKeyMigration = await import('../src/migrations/20261215_170000_api_keys_ai_only')
const { runAIRequest } = await import('../src/lib/ai-live/request')
const { policyApproval } = await import('../src/cms/protection')
const { lockedUses } = await import('../src/lib/references')
const siteSecret = await import('../src/lib/site-secret')
const { default: pg } = await import('pg')
const payload = await getPayload({ config })
const db = (
  payload.db as unknown as { drizzle: { execute: (q: unknown) => Promise<{ rows: unknown[] }> } }
).drizzle

const stamp = `sec${Date.now()}`
const created: number[] = []
const person = async (
  role: 'admin' | 'editor' | 'contributor' | 'reviewer' | 'ai',
  extra: Record<string, unknown> = {},
) => {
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
    data: {
      enableAPIKey: true,
      apiKey: liveKey,
      aiKeyExpiresAt: new Date(Date.now() + 90 * 86_400_000).toISOString(),
    } as never,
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

  // 6. AI accounts change content only through the bridge (stale check, change log, Undo).
  //    Direct writes (REST, GraphQL, restore, duplicate, custom routes) are refused.
  const writer = {
    ...(await person('ai', {
      aiConnection: 'live',
      aiReadOnly: false,
      aiWriteUntil: new Date(Date.now() + 3_600_000).toISOString(),
    })),
    aiConnection: 'live',
  }
  const page = await payload.create({
    collection: 'pages',
    overrideAccess: true,
    draft: true,
    data: { title: `${stamp} page`, slug: `${stamp}-page`, summary: 'Bridge test.' } as never,
  })
  const direct = { user: writer as never, overrideAccess: false } as const
  const bridgeOnly = /AI bridge/
  await assert.rejects(
    payload.update({
      collection: 'pages',
      id: page.id,
      data: { summary: 'x' },
      draft: true,
      ...direct,
    }),
    bridgeOnly,
    'direct update refused',
  )
  await assert.rejects(
    payload.create({
      collection: 'pages',
      data: { title: `${stamp} direct`, slug: `${stamp}-direct` } as never,
      draft: true,
      ...direct,
    }),
    bridgeOnly,
    'direct create refused',
  )
  await assert.rejects(
    payload.duplicate({ collection: 'pages', id: page.id, ...direct }),
    bridgeOnly,
    'duplicate refused',
  )
  const version = (
    await payload.findVersions({
      collection: 'pages',
      where: { parent: { equals: page.id } },
      limit: 1,
    })
  ).docs[0]
  await assert.rejects(
    payload.restoreVersion({ collection: 'pages', id: version.id, ...direct }),
    bridgeOnly,
    'version restore refused',
  )
  await assert.rejects(
    payload.updateGlobal({ slug: 'theme', data: { accent: '#010203' }, ...direct }),
    bridgeOnly,
    'direct global update refused',
  )
  await assert.rejects(
    payload.create({
      collection: 'payload-folders',
      data: { name: `${stamp} folder`, folderType: ['media'] } as never,
      ...direct,
    }),
    bridgeOnly,
    'direct folder create refused',
  )
  // Through the bridge the same change works and is logged once.
  const fresh = await payload.findByID({ collection: 'pages', id: page.id, draft: true })
  const update = {
    action: 'update' as const,
    collection: 'pages',
    id: page.id,
    data: { summary: `${stamp} bridged` },
    expectedUpdatedAt: fresh.updatedAt,
    requestId: `${stamp}-update`,
    rationale: 'Security test update.',
  }
  const mode = { readOnly: false, live: true }
  const first = (await runAIRequest(payload, writer as never, update, mode)) as { summary: string }
  assert.equal(first.summary, `${stamp} bridged`)
  // 7. A retried request (same requestId) is not applied twice, even though the record has since
  //    changed (a plain repeat would be refused as stale).
  const again = (await runAIRequest(payload, writer as never, update, mode)) as { summary: string }
  assert.equal(again.summary, `${stamp} bridged`, 'a repeated update returns the record')
  const create = {
    action: 'create' as const,
    collection: 'pages',
    data: { title: `${stamp} created`, slug: `${stamp}-created`, summary: 'Created once.' },
    requestId: `${stamp}-create`,
    rationale: 'Security test addition.',
  }
  const made = (await runAIRequest(payload, writer as never, create, mode)) as { id: number }
  const remade = (await runAIRequest(payload, writer as never, create, mode)) as { id: number }
  assert.equal(remade.id, made.id, 'a repeated create returns the first record')
  // AI writes have their own log (Changes by AI), not the people's activity log.
  const aiActivity = await db.execute(
    sql`SELECT count(*)::int AS n FROM designos_activity WHERE actor = ${writer.email}`,
  )
  assert.equal((aiActivity.rows[0] as { n: number }).n, 0, 'AI changes are not people activity')
  const copies = await payload.count({
    collection: 'pages',
    where: { slug: { equals: `${stamp}-created` } },
    draft: true,
  } as never)
  assert.equal(copies.totalDocs, 1, 'a repeated create makes one record')
  const logged = (
    await db.execute(
      sql`SELECT request_id FROM designos_ai_changes WHERE actor = ${writer.email} ORDER BY id`,
    )
  ).rows as { request_id: string }[]
  assert.deepEqual(
    logged.map((r) => r.request_id),
    [`${stamp}-update`, `${stamp}-create`],
    'each request is logged once',
  )
  // 8. A write and its log entry commit together: a refused write leaves no log entry.
  await assert.rejects(
    runAIRequest(
      payload,
      writer as never,
      { ...update, requestId: `${stamp}-stale`, data: { summary: 'stale' } },
      mode,
    ),
    /changed since you read it/,
  )
  // 9. Human sign-offs do not survive an AI change to what they vouch for.
  const human = { user: admin as never, overrideAccess: false } as const
  const fact = await payload.create({
    collection: 'approved-facts',
    data: {
      statement: `${stamp}: founded in 2004`,
      category: 'company',
      sourceNote: 'Companies House record',
      verification: 'verified',
      verifiedAt: new Date().toISOString(),
    } as never,
    ...human,
  })
  assert.equal(fact.verification, 'verified')
  const bridgeUpdate = async (collection: string, id: number, data: Record<string, unknown>) => {
    const current = (await payload.findByID({
      collection: collection as 'pages',
      id,
      draft: true,
    })) as { updatedAt: string }
    return (await runAIRequest(
      payload,
      writer as never,
      {
        action: 'update',
        collection,
        id,
        data,
        expectedUpdatedAt: current.updatedAt,
        rationale: 'Security test edit.',
      },
      mode,
    )) as Record<string, unknown>
  }
  const notesOnly = await bridgeUpdate('approved-facts', fact.id as number, { notes: 'Context.' })
  assert.equal(notesOnly.verification, 'verified', 'AI notes leave the verification alone')
  const restated = await bridgeUpdate('approved-facts', fact.id as number, {
    statement: `${stamp}: founded in 1994`,
  })
  assert.equal(restated.verification, 'pending', 'an AI-changed statement needs verifying again')
  assert.equal(restated.verifiedAt ?? null, null)
  await payload.update({
    collection: 'approved-facts',
    id: fact.id,
    data: { verification: 'verified', verifiedAt: new Date().toISOString() } as never,
    ...human,
  })
  const humanEdit = await payload.update({
    collection: 'approved-facts',
    id: fact.id,
    data: { sourceNote: 'Companies House, checked by the owner' } as never,
    ...human,
  })
  assert.equal(humanEdit.verification, 'verified', "a person's own edit keeps their verification")

  await payload.update({
    collection: 'pages',
    id: page.id,
    draft: true,
    data: { claimsReviewed: true } as never,
    ...human,
  })
  const reviewedOrder = await bridgeUpdate('pages', page.id as number, { position: 1 })
  assert.equal(reviewedOrder.claimsReviewed, true, 'reordering is not a content change')
  const rewritten = await bridgeUpdate('pages', page.id as number, {
    summary: `${stamp}: award-winning since 1994`,
  })
  assert.equal(rewritten.claimsReviewed, false, 'AI-changed copy needs its claims checked again')
  assert.equal(rewritten.aiAssisted, true, 'and is marked as AI-assisted')

  // 10. Records a locked page shows (its images, the team members in a section) are part of what
  //     was locked: AI cannot change them, nobody can delete them, people are told where they are
  //     used. Records it only links to are not frozen.
  const pixel = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
    'base64',
  )
  const image = await payload.create({
    collection: 'media',
    overrideAccess: true,
    data: { alt: `${stamp} portrait` } as never,
    file: { data: pixel, name: `${stamp}-portrait.png`, size: pixel.length, mimetype: 'image/png' },
  })
  const member = await payload.create({
    collection: 'team-members',
    overrideAccess: true,
    draft: true,
    data: { name: `${stamp} Ada`, role: 'Director' } as never,
  })
  const linked = await payload.create({
    collection: 'pages',
    overrideAccess: true,
    draft: true,
    data: { title: `${stamp} linked`, slug: `${stamp}-linked`, summary: 'Only linked.' } as never,
  })
  const showcase = await payload.create({
    collection: 'pages',
    overrideAccess: true,
    draft: true,
    data: {
      title: `${stamp} showcase`,
      slug: `${stamp}-showcase`,
      summary: 'Shows a portrait and a team member.',
      composition: {
        root: { props: {} },
        content: [
          {
            type: 'Hero',
            props: {
              id: 'hero',
              eyebrow: '',
              heading: 'Meet us',
              body: `[About](/${stamp}-linked)`,
              media: { image: image.id, alt: '', decorative: true },
              primary: { label: 'About', href: `/${stamp}-linked` },
              secondary: { label: '', href: '' },
              layout: 'stacked',
            },
          },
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
    } as never,
  })
  assert.equal((await lockedUses(payload, { collection: 'media', id: image.id })).length, 0)
  await payload.update({
    collection: 'pages',
    id: showcase.id,
    draft: true,
    data: { protection: { composition: { state: 'locked', by: admin.email } } } as never,
    user: admin as never,
    overrideAccess: false,
    context: { policyApproval },
  })
  const uses = await lockedUses(payload, { collection: 'team-members', id: member.id })
  assert.deepEqual(
    uses.map((u) => [u.collection, u.id, u.field]),
    [['pages', showcase.id, 'Composition']],
    'the locked page is found as a user of the team member',
  )
  assert.equal((await lockedUses(payload, { collection: 'media', id: image.id })).length, 1)
  await assert.rejects(
    bridgeUpdate('team-members', member.id as number, { role: 'Founder' }),
    /shown by locked content/,
    'AI cannot change a team member a locked page shows',
  )
  await assert.rejects(
    bridgeUpdate('media', image.id as number, { alt: 'Changed' }),
    /shown by locked content/,
    'AI cannot change an image a locked page shows',
  )
  const linkedEdit = await bridgeUpdate('pages', linked.id as number, {
    summary: 'Still editable.',
  })
  assert.equal(
    linkedEdit.summary,
    'Still editable.',
    'a page the locked page links to is not frozen',
  )
  const personEdit = await payload.update({
    collection: 'team-members',
    id: member.id,
    draft: true,
    data: { role: 'Managing director' } as never,
    ...human,
  })
  assert.equal(
    (personEdit as { role: string }).role,
    'Managing director',
    'people can still edit it',
  )
  await assert.rejects(
    payload.delete({ collection: 'team-members', id: member.id, ...human }),
    /shown by locked content/,
    'nobody deletes what a locked page shows',
  )
  await payload.update({
    collection: 'pages',
    id: showcase.id,
    draft: true,
    data: { protection: {} } as never,
    user: admin as never,
    overrideAccess: false,
    context: { policyApproval },
  })
  const unlockedEdit = await bridgeUpdate('team-members', member.id as number, { role: 'Founder' })
  assert.equal(unlockedEdit.role, 'Founder', 'unlocked, the AI may change it again')
  for (const [collection, id] of [
    ['pages', showcase.id],
    ['pages', linked.id],
    ['team-members', member.id],
    ['media', image.id],
  ] as const)
    await payload.delete({ collection, id, overrideAccess: true } as never)

  await payload.delete({ collection: 'approved-facts', id: fact.id, overrideAccess: true })
  await payload.delete({ collection: 'pages', id: made.id, overrideAccess: true })
  await payload.delete({ collection: 'pages', id: page.id, overrideAccess: true })
  await db.execute(sql`DELETE FROM designos_ai_changes WHERE actor = ${writer.email}`)

  // 11. No hard lockout: wrong passwords never lock an account (which also blocked Google
  //     sign-in). Guessing over HTTP is throttled per address, per address and account, and per
  //     account across addresses; an unknown address is throttled the same way.
  const password = randomBytes(18).toString('base64url')
  const signer = await person('editor')
  await payload.update({
    collection: 'users',
    id: signer.id,
    data: { password } as never,
    overrideAccess: true,
  })
  for (let i = 0; i < 6; i++)
    await assert.rejects(
      payload.login({ collection: 'users', data: { email: signer.email, password: 'wrong' } }),
    )
  const ok = await payload.login({ collection: 'users', data: { email: signer.email, password } })
  assert.equal(ok.user?.id, signer.id, 'six wrong passwords do not lock the account')

  const saved = { site: process.env.SITE_ENV, proxy: process.env.TRUSTED_PROXY }
  process.env.SITE_ENV = 'hosted-test' // hosted limits (local development uses higher ones)
  process.env.TRUSTED_PROXY = '1'
  const overHTTP = async (email: string, pass: string, ip: string) => {
    const req = await createLocalReq({}, payload)
    req.payloadAPI = 'REST'
    req.headers = new Headers({ 'x-real-ip': ip })
    return payload.login({ collection: 'users', data: { email, password: pass }, req })
  }
  // The limits count in fixed 15-minute and 1-hour windows; a run that crossed a boundary would
  // start counting again partway through, so a boundary less than a minute away is waited out.
  const toBoundary = 900_000 - (Date.now() % 900_000)
  if (toBoundary < 60_000) await new Promise((resolve) => setTimeout(resolve, toBoundary + 1000))
  try {
    for (let i = 0; i < 10; i++)
      await assert.rejects(overHTTP(signer.email, 'wrong', '198.51.100.1'), /incorrect|invalid/i)
    await assert.rejects(
      overHTTP(signer.email, password, '198.51.100.1'),
      /Too many attempts/,
      'one address gets ten tries at an account',
    )
    const other = await person('editor')
    await payload.update({
      collection: 'users',
      id: other.id,
      data: { password } as never,
      overrideAccess: true,
    })
    assert.equal(
      (await overHTTP(other.email, password, '198.51.100.1')).user?.id,
      other.id,
      'the same address can still sign in to another account',
    )
    assert.equal(
      (await overHTTP(signer.email, password, '198.51.100.2')).user?.id,
      signer.id,
      'the account can still sign in from another address',
    )
    for (let i = 0; i < 19; i++)
      await assert.rejects(
        overHTTP(signer.email, 'wrong', `203.0.113.${i + 1}`),
        /incorrect|invalid/i,
      )
    await assert.rejects(
      overHTTP(signer.email, password, '203.0.113.200'),
      /Too many attempts/,
      'thirty tries an hour per account, across addresses',
    )
    const ghost = `${stamp}-nobody@example.test`
    for (let i = 0; i < 10; i++) await assert.rejects(overHTTP(ghost, 'wrong', '198.51.100.9'))
    await assert.rejects(
      overHTTP(ghost, 'wrong', '198.51.100.9'),
      /Too many attempts/,
      'unknown accounts are throttled alike, so throttling reveals nothing',
    )
  } finally {
    if (saved.site === undefined) delete process.env.SITE_ENV
    else process.env.SITE_ENV = saved.site
    if (saved.proxy === undefined) delete process.env.TRUSTED_PROXY
    else process.env.TRUSTED_PROXY = saved.proxy
    await db.execute(sql`DELETE FROM designos_rate_limits WHERE bucket LIKE 'auth-%'`)
  }

  // 12. Without an explicit PAYLOAD_SECRET, the secret is kept in the site's database. A new site
  //     gets a random one; an existing site keeps the value it derived from its database address
  //     before 1.0; changing the database password (its address) no longer changes it.
  {
    const url = process.env.DATABASE_URL!
    const target = new URL(url)
    const scratchName = `${stamp}_secret`
    const admin = new pg.Client({ connectionString: url })
    await admin.connect()
    try {
      await admin.query(`CREATE DATABASE ${scratchName}`)
      target.pathname = `/${scratchName}`
      const fresh = target.href
      const newSite: Record<string, string | undefined> = { DATABASE_URL: fresh }
      assert.equal(await siteSecret.applySiteSecret(newSite), 'database')
      assert(newSite.PAYLOAD_SECRET!.length >= 32)
      assert.notEqual(
        newSite.PAYLOAD_SECRET,
        siteSecret.legacySecret(newSite),
        'a new site is random',
      )
      // A new password (here: a different address for the same database) keeps the secret.
      const rotated: Record<string, string | undefined> = {
        DATABASE_URL: `${fresh}${fresh.includes('?') ? '&' : '?'}application_name=rotated`,
      }
      await siteSecret.applySiteSecret(rotated)
      assert.equal(rotated.PAYLOAD_SECRET, newSite.PAYLOAD_SECRET, 'credentials can change')
      const preview: Record<string, string | undefined> = {
        DATABASE_URL: fresh,
        VERCEL_ENV: 'preview',
      }
      await siteSecret.applySiteSecret(preview)
      assert.notEqual(preview.PAYLOAD_SECRET, newSite.PAYLOAD_SECRET, 'a code preview signs alone')
      const explicit: Record<string, string | undefined> = {
        DATABASE_URL: fresh,
        PAYLOAD_SECRET: 'x'.repeat(40),
      }
      assert.equal(await siteSecret.applySiteSecret(explicit), 'environment')
      assert.equal(explicit.PAYLOAD_SECRET, 'x'.repeat(40), 'an explicit secret wins')

      // An existing site (it has accounts) keeps its pre-1.0 secret.
      const saved = (
        await db
          .execute(sql`SELECT value FROM designos_secrets WHERE name = 'payload'`)
          .catch(() => ({ rows: [] }))
      ).rows[0] as { value?: string } | undefined
      await db.execute(sql`DROP TABLE IF EXISTS designos_secrets`)
      try {
        const existing: Record<string, string | undefined> = { DATABASE_URL: url }
        await siteSecret.applySiteSecret(existing)
        assert.equal(
          existing.PAYLOAD_SECRET,
          siteSecret.legacySecret({ DATABASE_URL: url }),
          'an existing site keeps its secret',
        )
      } finally {
        await db.execute(sql`DELETE FROM designos_secrets WHERE name = 'payload'`)
        if (saved?.value)
          await db.execute(
            sql`INSERT INTO designos_secrets (name, value) VALUES ('payload', ${saved.value})`,
          )
      }
    } finally {
      await admin.query(`DROP DATABASE IF EXISTS ${scratchName} WITH (FORCE)`)
      await admin.end()
    }
  }

  // 13. Smaller hardening.
  {
    const admin13 = await person('admin')
    const asHTTP = async (user: Record<string, unknown> | null, ip = '203.0.113.9') => {
      const req = await createLocalReq(user ? { user: user as never } : {}, payload)
      req.payloadAPI = 'REST'
      req.headers = new Headers({ 'x-real-ip': ip })
      return req
    }
    assert.equal(payload.config.graphQL.disable, true, 'GraphQL is off')

    // Releases read through the API carry no page-password hashes; the site's own reads do.
    const release = await payload.create({
      collection: 'site-releases',
      overrideAccess: true,
      data: {
        label: `${stamp} release`,
        createdBy: 'test',
        snapshot: {
          version: 1,
          collections: { pages: [{ id: 1, slug: 'private', pagePassword: 'scrypt$x$y' }] },
          translations: { fr: { collections: { pages: [{ id: 1, pagePassword: 'scrypt$x$y' }] } } },
        },
      } as never,
    })
    try {
      const overAPI = await payload.findByID({
        collection: 'site-releases',
        id: release.id,
        overrideAccess: false,
        req: await asHTTP(admin13),
      })
      assert(!JSON.stringify(overAPI.snapshot).includes('pagePassword'), 'API reads hide hashes')
      const internal = await payload.findByID({ collection: 'site-releases', id: release.id })
      assert(JSON.stringify(internal.snapshot).includes('scrypt$x$y'), 'the site can still check')
    } finally {
      await payload.delete({ collection: 'site-releases', id: release.id, overrideAccess: true })
    }

    // An enquiry keeps what the visitor sent; only its status and notes can change.
    const enquiry = await payload.create({
      collection: 'form-submissions',
      overrideAccess: true,
      data: { name: 'Visitor', email: 'visitor@example.test', message: 'Hello', status: 'new' },
    })
    try {
      await payload.update({
        collection: 'form-submissions',
        id: enquiry.id,
        overrideAccess: false,
        req: await asHTTP(admin13),
        data: { name: 'Changed', message: 'Changed', status: 'replied', notes: 'Called back.' },
      })
      const kept = await payload.findByID({ collection: 'form-submissions', id: enquiry.id })
      assert.equal(kept.name, 'Visitor', 'the sender cannot be rewritten')
      assert.equal(kept.message, 'Hello', 'the message cannot be rewritten')
      assert.equal(kept.status, 'replied')
      assert.equal(kept.notes, 'Called back.')
    } finally {
      await payload.delete({ collection: 'form-submissions', id: enquiry.id, overrideAccess: true })
    }

    // Changing an email address or password needs a sign-in from the last 15 minutes.
    const ownPassword = randomBytes(18).toString('base64url')
    const owner = await person('editor')
    await payload.update({
      collection: 'users',
      id: owner.id,
      data: { password: ownPassword } as never,
      overrideAccess: true,
    })
    const login = await payload.login({
      collection: 'users',
      data: { email: owner.email, password: ownPassword },
    })
    const sid = JSON.parse(Buffer.from(login.token!.split('.')[1], 'base64url').toString()).sid
    const session = { ...owner, _sid: sid }
    const change = async (data: Record<string, unknown>) =>
      payload.update({
        collection: 'users',
        id: owner.id,
        overrideAccess: false,
        req: await asHTTP(session),
        data: data as never,
      })
    await change({ password: randomBytes(18).toString('base64url') })
    await db.execute(
      sql`UPDATE users_sessions SET created_at = now() - interval '20 minutes' WHERE id = ${sid}`,
    )
    const stale = /sign in again/
    await assert.rejects(change({ password: randomBytes(18).toString('base64url') }), stale)
    await assert.rejects(change({ email: `${stamp}-moved@example.test` }), stale)
    await change({ name: 'Renamed', email: owner.email })
    await assert.rejects(
      payload.update({
        collection: 'users',
        id: owner.id,
        overrideAccess: false,
        req: await asHTTP({ ...owner }),
        data: { password: randomBytes(18).toString('base64url') } as never,
      }),
      stale,
      'a request without a session cannot change a password',
    )

    // With password sign-in for administrators only, a refused account looks like a wrong
    // password, and a reset request for it looks like one for an unknown address.
    const savedPolicy = process.env.PASSWORD_SIGN_IN
    process.env.PASSWORD_SIGN_IN = 'admins'
    try {
      const refused = await payload
        .login({
          collection: 'users',
          data: { email: owner.email, password: 'whatever' },
          req: await asHTTP(null, '203.0.113.20'),
        })
        .catch((e: Error) => e)
      const wrong = await payload
        .login({
          collection: 'users',
          data: { email: admin13.email, password: 'wrong' },
          req: await asHTTP(null, '203.0.113.21'),
        })
        .catch((e: Error) => e)
      assert(refused instanceof Error && wrong instanceof Error)
      assert.equal(refused.message, wrong.message, 'one answer for refused and wrong')
      assert.equal((refused as { status?: number }).status, (wrong as { status?: number }).status)
      const sent: string[] = []
      const sendEmail = payload.email.sendEmail
      payload.email.sendEmail = async (message: { to?: unknown }) => {
        sent.push(String(message.to))
        return {}
      }
      try {
        const reset = async (email: string, ip: string) =>
          payload.forgotPassword({
            collection: 'users',
            data: { email },
            disableEmail: false,
            req: await asHTTP(null, ip),
          })
        await reset(owner.email, '203.0.113.22')
        assert.deepEqual(sent, [], 'no reset email for a refused account')
        await reset(admin13.email, '203.0.113.23')
        assert.deepEqual(sent, [admin13.email], 'administrators can still reset')
      } finally {
        payload.email.sendEmail = sendEmail
      }
    } finally {
      if (savedPolicy === undefined) delete process.env.PASSWORD_SIGN_IN
      else process.env.PASSWORD_SIGN_IN = savedPolicy
      await db.execute(
        sql`DELETE FROM designos_rate_limits WHERE bucket LIKE 'auth-%' OR bucket LIKE 'page-access%'`,
      )
    }
  }

  // 14. Two-step sign-in: a password session counts only after a code, each code and recovery
  //     code counts once (even when sent twice at the same moment), and secrets stay hidden.
  {
    const factor = await import('../src/lib/auth/two-factor')
    const { totp, currentStep } = await import('../src/lib/auth/totp')
    const password = randomBytes(18).toString('base64url')
    const editor14 = await person('editor', { password })
    const ai14 = await person('ai', { password })
    const signIn = async (user: { email: string }) => {
      const { token } = await payload.login({
        collection: 'users',
        data: { email: user.email, password },
      })
      const sid = JSON.parse(Buffer.from(token!.split('.')[1], 'base64url').toString()).sid
      return { token: token!, sid: sid as string }
    }
    const who = async (token: string, marker?: string) =>
      (
        await payload.auth({
          headers: new Headers({
            Authorization: `JWT ${token}`,
            ...(marker ? { cookie: `designos-2fa=${marker}` } : {}),
          }),
        })
      ).user
    const session = await signIn(editor14)
    assert.equal(await who(session.token), null, 'a password alone signs nobody in')
    assert.equal(await who(session.token, factor.markerValue('another', editor14.id)), null)
    assert.equal(await who(session.token, `${session.sid}.forged`), null)
    assert.equal(
      (await who(session.token, factor.markerValue(session.sid, editor14.id)))?.id,
      editor14.id,
      'the session that completed the second step is signed in',
    )
    const other = await signIn(editor14)
    assert.equal(
      await who(other.token, factor.markerValue(session.sid, editor14.id)),
      null,
      'a marker belongs to one session only',
    )
    assert.equal((await who((await signIn(ai14)).token))?.id, ai14.id, 'AI accounts need no code')
    const pending = await factor.signedInPerson(
      payload,
      new Headers({ Authorization: `JWT ${session.token}` }),
    )
    assert.equal(pending?.id, editor14.id, 'the two-step pages see whose session it is')

    const setup = (await factor.setupDetails(payload, editor14.id))!
    assert.equal((await factor.setupDetails(payload, editor14.id))?.secret, setup.secret)
    const check = (input: Record<string, string>) =>
      factor.checkSecondFactor(payload, editor14.id, input)
    const step = currentStep()
    assert.equal((await check({ code: '000000' })).ok, false)
    const setups = await Promise.all([1, 2].map(() => check({ code: totp(setup.secret, step) })))
    assert.equal(setups.filter((r) => r.ok).length, 1, 'set up once')
    const recovery = (setups.find((r) => r.ok) as { recoveryCodes: string[] }).recoveryCodes
    assert.equal(recovery.length, 10)
    const raw = (
      await db.execute(
        sql`SELECT totp_secret AS secret, totp_pending AS pending, totp_recovery_codes AS codes, totp_enabled_at AS since FROM users WHERE id = ${editor14.id}`,
      )
    ).rows[0] as { secret: string; pending: string | null; codes: string[]; since: Date }
    assert(raw.since && raw.pending === null)
    assert(!raw.secret.includes(setup.secret), 'the secret is stored encrypted')
    assert.equal(factor.unseal(raw.secret), setup.secret)
    assert(!JSON.stringify(raw.codes).includes(recovery[0]), 'recovery codes stored as hashes')
    assert.equal(await factor.setupDetails(payload, editor14.id), null, 'no new secret once set up')

    assert.equal((await check({ code: totp(setup.secret, step) })).ok, false, 'used once only')
    assert.equal((await check({ code: totp(setup.secret, step - 1) })).ok, false)
    const next = await Promise.all([1, 2].map(() => check({ code: totp(setup.secret, step + 1) })))
    assert.equal(next.filter((r) => r.ok).length, 1, 'a code sent twice at once counts once')
    const recovered = await Promise.all([1, 2].map(() => check({ recoveryCode: recovery[1] })))
    assert.equal(recovered.filter((r) => r.ok).length, 1, 'a recovery code counts once')
    assert.equal((await check({ recoveryCode: recovery[2].toUpperCase() })).ok, true)
    const replaced = await factor.replaceRecoveryCodes(payload, editor14.id)
    assert.equal((await check({ recoveryCode: recovery[3] })).ok, false, 'old codes stop working')
    assert.equal((await check({ recoveryCode: replaced[0] })).ok, true)

    // Nobody reads or writes the two-step fields through the API, the account itself included.
    const self = { ...editor14, _sid: session.sid }
    const read = (await payload.findByID({
      collection: 'users',
      id: editor14.id,
      overrideAccess: false,
      user: self,
    })) as unknown as Record<string, unknown>
    for (const field of ['totpSecret', 'totpPending', 'totpRecoveryCodes', 'totpLastStep'])
      assert.equal(read[field], undefined, `${field} is hidden`)
    await payload.update({
      collection: 'users',
      id: editor14.id,
      overrideAccess: false,
      user: self,
      data: { totpSecret: 'X', totpEnabledAt: null, totpRecoveryCodes: [] } as never,
    })
    const after = (
      await db.execute(
        sql`SELECT totp_secret AS secret, totp_enabled_at AS since FROM users WHERE id = ${editor14.id}`,
      )
    ).rows[0] as { secret: string; since: Date | null }
    assert.equal(after.secret, raw.secret)
    assert(after.since, 'two-step sign-in cannot be switched off through the API')

    // An administrator's reset ends the person's sessions and starts setup afresh.
    await factor.resetSecondFactor(payload, editor14.id)
    assert.equal(await who(session.token, factor.markerValue(session.sid, editor14.id)), null)
    assert.notEqual((await factor.setupDetails(payload, editor14.id))?.secret, setup.secret)
    await db.execute(sql`DELETE FROM designos_rate_limits WHERE bucket LIKE 'auth-%'`)
  }

  // 15. New passwords found in data breaches are refused (Have I Been Pwned's range API, here a
  //     fake one): only a five-character hash prefix is sent, scripts are not checked, and a
  //     service that cannot be reached never blocks anyone.
  {
    const { createServer } = await import('node:http')
    const { sha1Hex, breachedMessage } = await import('../src/lib/auth/breached-password')
    const breached = 'Summer2024!'
    const asked: string[] = []
    const range = createServer((request, response) => {
      const prefix = String(request.url).split('/').pop() || ''
      asked.push(prefix)
      const hash = sha1Hex(breached)
      response.end(
        prefix === hash.slice(0, 5)
          ? `0000000000000000000000000000000000A:0\r\n${hash.slice(5)}:4242\r\n`
          : '0000000000000000000000000000000000A:0\r\n',
      )
    })
    await new Promise<void>((resolve) => range.listen(0, '127.0.0.1', resolve))
    const savedURL = process.env.PWNED_PASSWORDS_URL
    process.env.PWNED_PASSWORDS_URL = `http://127.0.0.1:${(range.address() as { port: number }).port}`
    try {
      const admin15 = await person('admin')
      const viaAPI = async (password: string) => {
        const req = await createLocalReq({ user: admin15 as never }, payload)
        req.payloadAPI = 'REST'
        req.headers = new Headers({ 'x-real-ip': '203.0.113.40' })
        return payload.create({
          collection: 'users',
          overrideAccess: false,
          req,
          data: {
            name: `${stamp} new`,
            email: `${stamp}-new-${randomBytes(4).toString('hex')}@example.test`,
            password,
            role: 'editor',
          } as never,
        })
      }
      const refused = await viaAPI(breached).catch((e: Error) => e)
      assert(refused instanceof Error, 'a breached password is refused')
      assert.equal(
        (refused as { data?: { errors?: { message: string }[] } }).data?.errors?.[0]?.message,
        breachedMessage,
      )
      assert.deepEqual(asked, [sha1Hex(breached).slice(0, 5)], 'only the hash prefix is sent')
      const fine = await viaAPI(randomBytes(18).toString('base64url'))
      created.push(fine.id as number)
      // Scripts creating accounts through the local API are not checked; /setup opts in.
      const before = asked.length
      const scripted = await payload.create({
        collection: 'users',
        overrideAccess: true,
        data: {
          name: `${stamp} script`,
          email: `${stamp}-script@example.test`,
          password: breached,
          role: 'editor',
        } as never,
      })
      created.push(scripted.id as number)
      assert.equal(asked.length, before, 'local scripts are not checked')
      await assert.rejects(
        payload.create({
          collection: 'users',
          overrideAccess: true,
          context: { checkBreachedPassword: true },
          data: {
            name: `${stamp} setup`,
            email: `${stamp}-setup@example.test`,
            password: breached,
            role: 'admin',
          } as never,
        }),
        'the /setup path is checked',
      )
      // The service is down: the password is allowed.
      await new Promise<void>((resolve) => range.close(() => resolve()))
      const offline = await viaAPI(breached)
      created.push(offline.id as number)
    } finally {
      if (range.listening) range.close()
      if (savedURL === undefined) delete process.env.PWNED_PASSWORDS_URL
      else process.env.PWNED_PASSWORDS_URL = savedURL
    }
  }

  // 16. The audit log: sign-ins, publishing, sign-offs, accounts and deletions are recorded with
  //     who did it. Only administrators read it; nobody writes, changes or deletes entries through
  //     the API; an entry made inside a change that fails is not kept; old entries are removed.
  {
    const { audit, pruneAuditLog } = await import('../src/lib/audit')
    const { changePublication, releaseID } = await import('../src/lib/releases')
    const savedURL = process.env.PWNED_PASSWORDS_URL
    const savedProxy = process.env.TRUSTED_PROXY
    // Nothing listens there: the breached-password check cannot be reached and allows passwords.
    process.env.PWNED_PASSWORDS_URL = 'http://127.0.0.1:9'
    // Addresses are recorded only when a proxy vouches for them.
    process.env.TRUSTED_PROXY = '1'
    const addedPages: number[] = []
    try {
      const admin16 = await person('admin')
      const editor16 = await person('editor')
      const ai16 = await person('ai')
      const ip = '203.0.113.16'
      const rest = async (user: unknown) => {
        const req = await createLocalReq({ user: user as never }, payload)
        req.payloadAPI = 'REST'
        req.headers = new Headers({ 'x-real-ip': ip })
        return req
      }
      type Entry = {
        id: number
        action: string
        summary: string
        actorEmail?: string | null
        actorRole?: string | null
        targetId?: string | null
        ip?: string | null
      }
      const since = new Date(Date.now() - 1000).toISOString()
      const entries = async (action: string) =>
        (
          await payload.find({
            collection: 'audit-log',
            where: {
              and: [{ action: { equals: action } }, { createdAt: { greater_than_equal: since } }],
            },
            sort: '-createdAt',
            limit: 100,
            depth: 0,
            overrideAccess: true,
          })
        ).docs as unknown as Entry[]
      const find = async (action: string, test: (e: Entry) => boolean, why: string) => {
        const entry = (await entries(action)).find(test)
        assert(entry, why)
        return entry
      }

      // Reading: administrators only. Writing, changing and deleting: nobody, through the API.
      await audit(payload, { action: 'deleted', summary: `${stamp} probe`, actor: admin16 })
      const probe = await find('deleted', (e) => e.summary === `${stamp} probe`, 'entry written')
      const asAdmin = { user: admin16 as never, overrideAccess: false } as const
      assert.equal(
        (
          await payload.find({
            collection: 'audit-log',
            where: { id: { equals: probe.id } },
            ...asAdmin,
          })
        ).totalDocs,
        1,
        'administrators read the log',
      )
      for (const user of [editor16, ai16])
        await assert.rejects(
          payload.find({ collection: 'audit-log', user: user as never, overrideAccess: false }),
          `${user.role} cannot read the log`,
        )
      await assert.rejects(
        payload.create({
          collection: 'audit-log',
          data: { action: 'deleted', summary: 'forged' } as never,
          ...asAdmin,
        }),
        'nobody writes entries through the API',
      )
      await assert.rejects(
        payload.update({
          collection: 'audit-log',
          id: probe.id,
          data: { summary: 'x' },
          ...asAdmin,
        }),
        'nobody changes entries',
      )
      await assert.rejects(
        payload.delete({ collection: 'audit-log', id: probe.id, ...asAdmin }),
        'nobody deletes entries',
      )

      // Accounts: creation, role changes and password changes, with who and from where.
      const newcomer = await payload.create({
        collection: 'users',
        req: await rest(admin16),
        overrideAccess: false,
        data: {
          name: `${stamp} newcomer`,
          email: `${stamp}-newcomer@example.test`,
          password: randomBytes(18).toString('base64url'),
          role: 'editor',
        } as never,
      })
      created.push(newcomer.id as number)
      const made = await find(
        'account-created',
        (e) => e.targetId === String(newcomer.id),
        'account creation recorded',
      )
      assert.equal(made.actorEmail, admin16.email)
      assert.equal(made.ip, ip)
      await payload.update({
        collection: 'users',
        id: newcomer.id,
        req: await rest(admin16),
        overrideAccess: false,
        data: { role: 'admin' } as never,
      })
      const promoted = await find(
        'role-changed',
        (e) => e.targetId === String(newcomer.id),
        'role change recorded',
      )
      assert.match(promoted.summary, /from editor to admin/)
      await payload.update({
        collection: 'users',
        id: newcomer.id,
        user: admin16 as never,
        overrideAccess: true,
        data: { password: randomBytes(18).toString('base64url') } as never,
      })
      const changes = (await entries('password-changed')).filter(
        (e) => e.targetId === String(newcomer.id),
      )
      assert.equal(changes.length, 1, 'a password change is recorded once')
      assert.equal(changes[0].actorEmail, admin16.email)

      // Sign-ins through the API.
      const password = randomBytes(18).toString('base64url')
      await payload.update({
        collection: 'users',
        id: editor16.id,
        overrideAccess: true,
        data: { password } as never,
      })
      await payload.login({
        collection: 'users',
        data: { email: editor16.email, password },
        req: await rest(null),
      })
      const signIn = await find(
        'sign-in',
        (e) => e.actorEmail === editor16.email,
        'password sign-in recorded',
      )
      assert.match(signIn.summary, /two-step code next/)
      assert.equal(signIn.ip, ip)

      // Deletions by a person are recorded with the title; by the server itself, not at all.
      const makePage = async (title: string) => {
        const page = await payload.create({
          collection: 'pages',
          overrideAccess: true,
          draft: true,
          data: {
            title,
            slug: title.toLowerCase().replace(/\W+/g, '-'),
            summary: 'Audit.',
          } as never,
        })
        addedPages.push(page.id as number)
        return page
      }
      const doomed = await makePage(`${stamp} doomed`)
      await payload.delete({ collection: 'pages', id: doomed.id, ...asAdmin })
      const deletion = await find(
        'deleted',
        (e) => e.targetId === String(doomed.id),
        'a person deleting a page is recorded',
      )
      assert.equal(deletion.summary, `Deleted page #${doomed.id} “${stamp} doomed”`)
      const quiet = await makePage(`${stamp} quiet`)
      await payload.delete({ collection: 'pages', id: quiet.id, overrideAccess: true })
      assert(
        !(await entries('deleted')).some((e) => e.targetId === String(quiet.id)),
        'server deletions are not recorded',
      )

      // Human sign-offs: "claims checked" and fact verification.
      const reviewed = await makePage(`${stamp} reviewed`)
      await payload.update({
        collection: 'pages',
        id: reviewed.id,
        draft: true,
        data: { claimsReviewed: true } as never,
        ...asAdmin,
      })
      await find(
        'approved',
        (e) => e.targetId === String(reviewed.id) && /Ticked/.test(e.summary),
        'claims check recorded',
      )
      const fact = await payload.create({
        collection: 'approved-facts',
        overrideAccess: true,
        data: {
          statement: `${stamp} fact`,
          category: 'company',
          sourceNote: 'Audit test.',
        } as never,
      })
      await payload.update({
        collection: 'approved-facts',
        id: fact.id,
        data: { verification: 'verified' } as never,
        ...asAdmin,
      })
      await find(
        'approved',
        (e) => e.targetId === String(fact.id) && /as verified \(was pending\)/.test(e.summary),
        'fact verification recorded',
      )
      await payload.delete({ collection: 'approved-facts', id: fact.id, overrideAccess: true })

      // Publishing: recorded in the same transaction, so a refused publication leaves nothing.
      const state = await payload.findGlobal({ slug: 'publication', depth: 0 })
      await changePublication(payload, admin16 as never, 'preview', releaseID(state.previewRelease))
      const saved = await find(
        'preview',
        (e) => e.actorEmail === admin16.email,
        'saving a Preview is recorded',
      )
      await assert.rejects(changePublication(payload, admin16 as never, 'publish', 999999999))
      assert(
        !(await entries('publish')).some((e) => e.actorEmail === admin16.email),
        'a refused publication leaves no entry',
      )
      assert.match(saved.summary, /Saved a site Preview \(release #\d+\)/)

      // An entry inside a transaction that is rolled back is not kept.
      const req = await createLocalReq({ user: admin16 as never }, payload)
      req.transactionID = (await payload.db.beginTransaction()) || undefined
      await audit(payload, { action: 'deleted', summary: `${stamp} rolled back` }, req)
      await payload.db.rollbackTransaction(req.transactionID!)
      assert(
        !(await entries('deleted')).some((e) => e.summary === `${stamp} rolled back`),
        'rolled-back entries are not kept',
      )

      // Entries older than 12 months are removed; newer ones stay.
      await audit(payload, { action: 'deleted', summary: `${stamp} old`, actor: admin16 })
      const old = await find('deleted', (e) => e.summary === `${stamp} old`, 'old entry written')
      await db.execute(
        sql`UPDATE audit_log SET created_at = now() - interval '366 days' WHERE id = ${old.id}`,
      )
      await pruneAuditLog(payload)
      const left = await payload.find({
        collection: 'audit-log',
        where: { id: { in: [old.id, probe.id] } },
        overrideAccess: true,
        depth: 0,
      })
      assert.deepEqual(
        left.docs.map((d) => d.id),
        [probe.id],
        'only the old entry is removed',
      )
    } finally {
      for (const id of addedPages)
        await payload
          .delete({ collection: 'pages', id, overrideAccess: true })
          .catch(() => undefined)
      if (savedURL === undefined) delete process.env.PWNED_PASSWORDS_URL
      else process.env.PWNED_PASSWORDS_URL = savedURL
      if (savedProxy === undefined) delete process.env.TRUSTED_PROXY
      else process.env.TRUSTED_PROXY = savedProxy
    }
  }

  // 17. Signed-in sessions: people see and end their own; administrators anyone's; ending one
  //     removes it at once; "everywhere else" keeps this one; each is in the audit log.
  {
    const { sessionEndpoints } = await import('../src/cms/auth/session-endpoints')
    const { listSessions } = await import('../src/lib/auth/sessions')
    const savedURL = process.env.PWNED_PASSWORDS_URL
    process.env.PWNED_PASSWORDS_URL = 'http://127.0.0.1:9'
    try {
      const owner = await person('editor')
      const other = await person('editor')
      const admin17 = await person('admin')
      const ai17 = await person('ai')
      const password = randomBytes(18).toString('base64url')
      await payload.update({
        collection: 'users',
        id: owner.id,
        overrideAccess: true,
        data: { password } as never,
      })
      const browsers = [
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 Edg/140.0.0.0',
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
        'curl/8.9.1',
      ]
      const sids: string[] = []
      for (const ua of browsers) {
        const req = await createLocalReq({}, payload)
        req.payloadAPI = 'REST'
        req.headers = new Headers({ 'user-agent': ua })
        const result = await payload.login({
          collection: 'users',
          data: { email: owner.email, password },
          req,
        })
        sids.push(JSON.parse(Buffer.from(result.token!.split('.')[1], 'base64url').toString()).sid)
      }
      const [edge, iphone, script] = sids
      const call = async (
        name: 'list' | 'end' | 'end-all',
        user: Record<string, unknown> | null,
        target: number | string,
        data: Record<string, unknown> = {},
      ) => {
        const endpoint = sessionEndpoints.find((e) =>
          name === 'list' ? e.method === 'get' : e.path.endsWith(`/${name}`),
        )!
        const req = await createLocalReq({ user: user as never }, payload)
        req.routeParams = { id: String(target) }
        req.json = async () => data
        const res = await endpoint.handler(req)
        return { status: res.status, body: await res.json(), cookies: res.headers.getSetCookie() }
      }
      const as = (who: typeof owner, sid?: string) => ({ ...who, collection: 'users', _sid: sid })

      // The list: newest first, named, with this device marked.
      const listed = await call('list', as(owner, edge), owner.id)
      assert.equal(listed.status, 200)
      assert.deepEqual(
        listed.body.sessions.map((s: { device: string }) => s.device),
        ['A script or app', 'Safari on iPhone', 'Edge on Windows'],
      )
      assert.deepEqual(
        listed.body.sessions.map((s: { current: boolean }) => s.current),
        [false, false, true],
      )
      assert(listed.body.sessions.every((s: { method: string }) => s.method === 'password'))
      // Others' sessions: administrators only, and never an AI account's.
      assert.equal((await call('list', as(other), owner.id)).status, 403, 'not another editor')
      assert.equal((await call('list', as(admin17), owner.id)).status, 200, 'an administrator')
      assert.equal((await call('list', as(admin17), ai17.id)).status, 403, 'no AI accounts')
      assert.equal(
        (await call('end-all', as(other), owner.id)).status,
        403,
        'another editor cannot sign them out',
      )

      // Ending one session removes it (and its details) at once; this browser stays signed in.
      const one = await call('end', as(owner, edge), owner.id, { sid: script })
      assert.equal(one.status, 200)
      assert.equal(one.body.signedOut, false)
      assert.equal(one.cookies.length, 0, 'this browser keeps its cookie')
      const rows = async () =>
        (
          (
            await db.execute(
              sql`SELECT id FROM users_sessions WHERE _parent_id = ${owner.id} ORDER BY id`,
            )
          ).rows as { id: string }[]
        ).map((r) => r.id)
      assert.deepEqual(await rows(), [edge, iphone].sort())
      assert.equal(
        (await db.execute(sql`SELECT 1 FROM session_details WHERE sid = ${script}`)).rows.length,
        0,
        'the ended session’s details go too',
      )
      assert.equal(
        (await call('end', as(owner, edge), owner.id, { sid: script })).status,
        404,
        'an ended session cannot be ended again',
      )
      // Everywhere else: only this one is left.
      const rest = await call('end-all', as(owner, edge), owner.id, { keepCurrent: true })
      assert.equal(rest.body.ended, 1)
      assert.deepEqual(await rows(), [edge])
      // An administrator signs them out everywhere, including the last one.
      const all = await call('end-all', as(admin17), owner.id, { keepCurrent: true })
      assert.equal(all.body.ended, 1, 'keepCurrent means nothing for someone else’s sessions')
      assert.deepEqual(await rows(), [])
      assert.equal((await listSessions(payload, owner.id)).length, 0)
      // Ending your own current session signs this browser out.
      const again = await payload.login({
        collection: 'users',
        data: { email: owner.email, password },
        req: Object.assign(await createLocalReq({}, payload), { payloadAPI: 'REST' as const }),
      })
      const sid = JSON.parse(Buffer.from(again.token!.split('.')[1], 'base64url').toString()).sid
      const self = await call('end', as(owner, sid), owner.id, { sid })
      assert.equal(self.body.signedOut, true)
      assert(
        self.cookies.some((c) => /payload-token=;/.test(c)),
        'the session cookie is cleared',
      )

      const log = (
        await payload.find({
          collection: 'audit-log',
          where: { targetId: { equals: String(owner.id) } },
          sort: 'createdAt',
          overrideAccess: true,
          depth: 0,
          limit: 50,
        })
      ).docs.map((d) => `${d.action}: ${d.summary}`)
      assert(log.includes('session-ended: Signed out one of their sessions (A script or app)'))
      assert(
        log.includes('signed-out-everywhere: Signed out everywhere except this device (1 session)'),
      )
      assert(
        log.includes(`signed-out-everywhere: Signed ${owner.email} out everywhere (1 session)`),
      )
    } finally {
      if (savedURL === undefined) delete process.env.PWNED_PASSWORDS_URL
      else process.env.PWNED_PASSWORDS_URL = savedURL
    }
  }

  // 18. Security alerts: a new administrator (not the site's first) is an audit-log alert, shown
  //     on administrators' Overview for 14 days and emailed to every administrator.
  {
    const { recentAlerts } = await import('../src/lib/security-alerts')
    const sent: { to?: string; subject?: string; text?: string }[] = []
    const realSend = payload.sendEmail
    const smtp = process.env.SMTP_HOST
    const savedURL = process.env.PWNED_PASSWORDS_URL
    process.env.SMTP_HOST = 'smtp.example.test'
    process.env.PWNED_PASSWORDS_URL = 'http://127.0.0.1:9'
    payload.sendEmail = (async (message: (typeof sent)[number]) => {
      sent.push(message)
    }) as never
    try {
      const promoter = await person('admin')
      sent.length = 0
      const editor18 = await person('editor')
      assert.equal(sent.length, 0, 'a new editor is not an alert')
      const req = await createLocalReq({ user: promoter }, payload)
      await payload.update({
        collection: 'users',
        id: editor18.id,
        data: { role: 'admin' },
        overrideAccess: false,
        req,
      })
      assert.equal(sent.length, 1, 'one email for the promotion')
      const admins = await payload.find({
        collection: 'users',
        where: { role: { equals: 'admin' } },
        depth: 0,
        limit: 100,
        overrideAccess: true,
      })
      assert.deepEqual(
        sent[0].to!.split(',').sort(),
        admins.docs.map((u) => u.email).sort(),
        'to every administrator, the new one included',
      )
      assert.match(sent[0].subject!, new RegExp(`^${editor18.email} is now an administrator \\(`))
      assert(sent[0].text!.includes(`${promoter.email} made ${editor18.email} an administrator.`))
      assert(sent[0].text!.includes(`/admin/collections/users/${editor18.id}`))
      const entry = (
        await payload.find({
          collection: 'audit-log',
          where: {
            and: [
              { action: { equals: 'role-changed' } },
              { targetId: { equals: String(editor18.id) } },
            ],
          },
          depth: 0,
          overrideAccess: true,
        })
      ).docs
      assert.equal(entry.length, 1, 'recorded once')
      assert.equal(entry[0].alert, true)
      assert.equal(entry[0].summary, `Changed the role of ${editor18.email} from editor to admin`)
      assert.equal(entry[0].actorEmail, promoter.email)
      assert(
        (await recentAlerts(payload)).some((a) => a.id === entry[0].id),
        'on Overview',
      )

      // Taking the role away, or another edit, is not an alert.
      sent.length = 0
      await payload.update({
        collection: 'users',
        id: editor18.id,
        data: { name: 'Renamed admin' },
        overrideAccess: true,
      })
      await payload.update({
        collection: 'users',
        id: editor18.id,
        data: { role: 'editor' },
        overrideAccess: true,
      })
      assert.equal(sent.length, 0, 'no alert for other changes')
      // Created as an administrator (by the server, while others exist): an alert.
      const direct = await person('admin')
      assert.equal(sent.length, 1)
      assert(sent[0].text!.startsWith(`The server made ${direct.email} an administrator.`))

      // After 14 days it leaves Overview (it stays in the audit log).
      await db.execute(
        sql`UPDATE audit_log SET created_at = now() - interval '15 days' WHERE id = ${entry[0].id}`,
      )
      assert(!(await recentAlerts(payload)).some((a) => a.id === entry[0].id), 'gone after 14 days')
    } finally {
      payload.sendEmail = realSend
      if (smtp === undefined) delete process.env.SMTP_HOST
      else process.env.SMTP_HOST = smtp
      if (savedURL === undefined) delete process.env.PWNED_PASSWORDS_URL
      else process.env.PWNED_PASSWORDS_URL = savedURL
    }
  }

  // 19. AI connection keys expire after 90 days: an expired key (or one without a date) signs in
  //     nobody; one click renews the same key; administrators are emailed once from 14 days
  //     before; nobody sets the date through the API; the update gives working keys 90 days.
  {
    const live19 = await import('../src/lib/ai-live/connect')
    const { keepWorkingKeys } = await import('../src/migrations/20261215_233359_ai_key_expiry')
    // Earlier sections leave test accounts marked as the live connection: only one may be.
    await db.execute(sql`UPDATE users SET ai_connection = NULL WHERE ai_connection = 'live'`)
    const key19 = randomBytes(32).toString('hex')
    const ai19 = await person('ai', { aiConnection: 'live', aiReadOnly: true })
    const expiresIn = (sqlInterval: string | null) =>
      db.execute(
        sqlInterval === null
          ? sql`UPDATE users SET ai_key_expires_at = NULL WHERE id = ${ai19.id}`
          : sql`UPDATE users SET ai_key_expires_at = now() + ${sqlInterval}::interval WHERE id = ${ai19.id}`,
      )
    await payload.update({
      collection: 'users',
      id: ai19.id,
      overrideAccess: true,
      data: { enableAPIKey: true, apiKey: key19 } as never,
    })
    assert.equal(await signInWithKey(key19), null, 'a key without an expiry date signs in nobody')
    await keepWorkingKeys(db as never)
    assert.equal((await signInWithKey(key19))?.id, ai19.id, 'the update gives working keys 90 days')
    const status = await live19.aiStatus(payload)
    assert.equal(status.key?.expired, false)
    assert(status.key!.daysLeft >= 89 && status.key!.daysLeft <= 90, 'about 90 days')

    // Nobody sets the date through the API, not even an administrator.
    const admin19 = await person('admin')
    const before = status.key!.expiresAt
    await payload.update({
      collection: 'users',
      id: ai19.id,
      user: admin19,
      overrideAccess: false,
      data: { aiKeyExpiresAt: '2099-01-01T00:00:00.000Z', aiKeyReminded: true } as never,
    })
    assert.equal((await live19.aiStatus(payload)).key!.expiresAt, before, 'the date is unchanged')

    // From 14 days before: one email to every administrator, the next time the AI uses the key.
    await expiresIn('10 days')
    assert.equal((await live19.aiStatus(payload)).key!.renewSoon, true)
    const sent: { to?: string; subject?: string; text?: string }[] = []
    const realSend = payload.sendEmail
    const smtp = process.env.SMTP_HOST
    process.env.SMTP_HOST = 'smtp.example.test'
    payload.sendEmail = (async (message: (typeof sent)[number]) => {
      sent.push(message)
    }) as never
    try {
      await live19.remindIfExpiring(payload, 'https://site.example')
      await live19.remindIfExpiring(payload, 'https://site.example')
    } finally {
      payload.sendEmail = realSend
      if (smtp === undefined) delete process.env.SMTP_HOST
      else process.env.SMTP_HOST = smtp
    }
    assert.equal(sent.length, 1, 'reminded once')
    assert.equal(sent[0].subject, 'Renew your AI connection (site.example)')
    assert(sent[0].text!.includes('in 10 days') && sent[0].text!.includes('Renew'))

    // Expired: the key stops; one click renews the same key for 90 days and resets the reminder.
    await expiresIn('-1 minute')
    assert.equal(await signInWithKey(key19), null, 'an expired key signs in nobody')
    assert.equal((await live19.aiStatus(payload)).key!.expired, true)
    await live19.renewAIKey(payload)
    assert.equal((await signInWithKey(key19))?.id, ai19.id, 'the same key works after renewal')
    const renewed = (await live19.aiStatus(payload)).key!
    assert(!renewed.expired && !renewed.renewSoon && renewed.daysLeft === 90)
    const reminded = (
      await db.execute(sql`SELECT ai_key_reminded FROM users WHERE id = ${ai19.id}`)
    ).rows[0] as { ai_key_reminded: boolean }
    assert.equal(reminded.ai_key_reminded, false, 'the next period is reminded again')

    // Disconnecting clears it; there is nothing to renew then.
    await live19.disconnectAI(payload)
    assert.equal(await signInWithKey(key19), null)
    await assert.rejects(live19.renewAIKey(payload), /no AI connection to renew/)
  }

  // 20. Enquiry retention: older enquiries are removed after the site's period (12 months by
  //     default), not during an existing site's 30-day notice; only administrators choose the
  //     period; staff delete everything one person sent, and nobody else can.
  {
    const retention = await import('../src/lib/enquiry-retention')
    const { enquiryFromPerson } = await import('../src/cms/auth/enquiry-endpoints')
    const { giveNotice } = await import('../src/migrations/20261215_234811_enquiry_retention')
    const setRetention = (value: string | null, from: string | null = null) =>
      db.execute(
        sql`UPDATE site_settings SET enquiry_retention = ${value}, enquiry_retention_from = ${from}`,
      )
    const enquiry = async (
      email: string,
      monthsAgo: number,
      data: Record<string, unknown> = {},
    ) => {
      const doc = await payload.create({
        collection: 'form-submissions',
        overrideAccess: true,
        data: { name: 'Visitor', email, message: 'Hello', data: { email, ...data }, status: 'new' },
      })
      await db.execute(
        sql`UPDATE form_submissions SET created_at = now() - make_interval(months => ${monthsAgo}) WHERE id = ${doc.id}`,
      )
      return doc.id as number
    }
    const exists = async (id: number) =>
      (await db.execute(sql`SELECT 1 FROM form_submissions WHERE id = ${id}`)).rows.length === 1
    try {
      const old = await enquiry(`old-${stamp}@example.test`, 13)
      const recent = await enquiry(`recent-${stamp}@example.test`, 11)

      // Kept: nothing goes.
      await setRetention('keep')
      assert.equal(await retention.pruneEnquiries(payload), 0)
      // An existing site's 30 days' notice: nothing goes yet, and Overview says what will.
      await setRetention('12')
      await giveNotice(db as never)
      assert.equal(await retention.pruneEnquiries(payload), 0, 'nothing removed during the notice')
      const notice = await retention.retentionNotice(payload)
      assert(notice && notice.count >= 1 && notice.months === '12', 'the notice counts them')
      assert(new Date(notice.on).getTime() - Date.now() > 29 * 86_400_000, 'in 30 days')
      // After the notice, 12 months: the 13-month-old one goes; the 11-month-old one stays.
      await setRetention('12', new Date(Date.now() - 1000).toISOString())
      assert.equal(await retention.retentionNotice(payload), null)
      assert((await retention.pruneEnquiries(payload)) >= 1)
      assert.equal(await exists(old), false, 'older than 12 months: removed')
      assert.equal(await exists(recent), true, 'within 12 months: kept')
      const logged = (
        await payload.find({
          collection: 'audit-log',
          where: { summary: { contains: 'older than 12 months' } },
          overrideAccess: true,
          depth: 0,
        })
      ).docs
      assert(logged.length >= 1, 'the removal is in the audit log')
      assert(!logged.some((e) => e.summary.includes('@')), 'without addresses')
      // A shorter period applies at once.
      await setRetention('6')
      await retention.pruneEnquiries(payload)
      assert.equal(await exists(recent), false, 'older than 6 months: removed')

      // Only administrators choose the period; editors and AI accounts cannot.
      await setRetention('12')
      const editor20 = await person('editor')
      const ai20 = await person('ai')
      const admin20 = await person('admin')
      for (const user of [editor20, ai20])
        await payload
          .updateGlobal({
            slug: 'site-settings',
            user,
            overrideAccess: false,
            data: { enquiryRetention: 'keep' } as never,
          })
          .catch(() => null)
      const settings = async () =>
        (await payload.findGlobal({ slug: 'site-settings', overrideAccess: true })) as {
          enquiryRetention?: string
        }
      assert.equal((await settings()).enquiryRetention, '12', 'not editors or AI accounts')
      await payload.updateGlobal({
        slug: 'site-settings',
        user: admin20,
        overrideAccess: false,
        data: { enquiryRetention: '24', enquiryRetentionFrom: '2099-01-01T00:00:00.000Z' } as never,
      })
      const chosen = (await settings()) as {
        enquiryRetention?: string
        enquiryRetentionFrom?: string
      }
      assert.equal(chosen.enquiryRetention, '24', 'an administrator chooses')
      assert(!chosen.enquiryRetentionFrom, 'nobody sets the notice date through the API')

      // A person's enquiries, on request: the address in the email field (any case) or as a whole
      // answer; never a longer address that contains it.
      const bob = `bob-${stamp}@example.test`
      const mine = [
        await enquiry(bob.toUpperCase(), 0),
        await enquiry(`other-${stamp}@example.test`, 0, { contact: bob }),
      ]
      const notMine = await enquiry(`jim${bob}`, 0)
      const call = async (user: Record<string, unknown> | null, data: Record<string, unknown>) => {
        const req = await createLocalReq({ user: user as never }, payload)
        req.json = async () => data
        const res = await enquiryFromPerson.handler(req)
        return { status: res.status, body: await res.json() }
      }
      const staff = { ...editor20, collection: 'users' }
      assert.equal((await call(null, { email: bob })).status, 403, 'not signed in')
      assert.equal(
        (await call({ ...ai20, collection: 'users' }, { email: bob })).status,
        403,
        'no AI',
      )
      assert.equal((await call(staff, { email: 'not an address' })).status, 400)
      assert.deepEqual((await call(staff, { email: bob })).body, { count: 2 }, 'found first')
      assert(await exists(mine[0]), 'finding deletes nothing')
      assert.deepEqual((await call(staff, { email: bob, confirm: true })).body, { deleted: 2 })
      assert.equal(await exists(mine[0]), false)
      assert.equal(await exists(mine[1]), false)
      assert.equal(await exists(notMine), true, 'a longer address is not theirs')
      const erasure = (
        await payload.find({
          collection: 'audit-log',
          where: { summary: { contains: "at a person's request" } },
          overrideAccess: true,
          depth: 0,
          sort: '-createdAt',
        })
      ).docs[0]
      assert.equal(
        erasure?.summary,
        "Deleted 2 enquiries at a person's request (all from one address)",
      )
      assert.equal(erasure.actorEmail, editor20.email, 'an editor can do it')
      // Editors can also delete a single enquiry; AI accounts cannot.
      await assert.rejects(
        payload.delete({
          collection: 'form-submissions',
          id: notMine,
          user: ai20,
          overrideAccess: false,
        }),
      )
      await payload.delete({
        collection: 'form-submissions',
        id: notMine,
        user: editor20,
        overrideAccess: false,
      })
      assert.equal(await exists(notMine), false)
    } finally {
      await setRetention('12')
    }
  }

  // 21. Invitations: in the site's name, with a set-password link that works once for 7 days
  //     (not Payload's 1-hour reset email); only roles allowed a password get the link; without
  //     email the link is returned for the administrator to pass on.
  {
    const { inviteTeammate } = await import('../src/lib/invitation')
    const sent: { to?: string; subject?: string; text?: string; html?: string }[] = []
    const realSend = payload.sendEmail
    const saved = {
      smtp: process.env.SMTP_HOST,
      policy: process.env.PASSWORD_SIGN_IN,
      id: process.env.GOOGLE_CLIENT_ID,
      secret: process.env.GOOGLE_CLIENT_SECRET,
    }
    const restore = (key: string, value: string | undefined) =>
      value === undefined ? delete process.env[key] : (process.env[key] = value)
    payload.sendEmail = (async (message: (typeof sent)[number]) => {
      sent.push(message)
    }) as never
    const admin21 = await person('admin')
    const invited = async (role: 'admin' | 'editor') => {
      const email = `${stamp}-invited-${role}-${sent.length}-${created.length}@example.test`
      const result = await inviteTeammate(payload, admin21, {
        name: 'New Person',
        email,
        role,
        site: 'https://www.example.test',
      })
      const doc = (
        await payload.find({
          collection: 'users',
          where: { email: { equals: email } },
          depth: 0,
          overrideAccess: true,
          showHiddenFields: true,
        })
      ).docs[0] as unknown as {
        id: number
        role: string
        resetPasswordToken?: string | null
        resetPasswordExpiration?: string | null
      }
      created.push(doc.id)
      return { ...result, doc, email }
    }
    try {
      delete process.env.GOOGLE_CLIENT_ID
      delete process.env.GOOGLE_CLIENT_SECRET
      process.env.PASSWORD_SIGN_IN = 'all'
      process.env.SMTP_HOST = 'smtp.example.test'
      const one = await invited('editor')
      assert.equal(one.doc.role, 'editor')
      assert.equal(one.emailed, true)
      assert.equal(sent.length, 1, 'one invitation email')
      assert.equal(sent[0].to, one.email)
      assert.match(sent[0].subject!, /invited you to edit the .+ website$/)
      assert(one.doc.resetPasswordToken, 'a set-password token')
      assert(
        sent[0].text!.includes(
          `https://www.example.test/admin/reset/${one.doc.resetPasswordToken}`,
        ),
      )
      assert(sent[0].html!.includes('Set your password'))
      const days =
        (new Date(one.doc.resetPasswordExpiration!).getTime() - Date.now()) / (24 * 60 * 60 * 1000)
      assert(days > 6.9 && days <= 7, `the link lasts 7 days (got ${days.toFixed(2)})`)
      // The link sets the password once.
      await payload.resetPassword({
        collection: 'users',
        data: {
          token: one.doc.resetPasswordToken!,
          password: randomBytes(24).toString('base64url'),
        },
        overrideAccess: true,
      })
      await assert.rejects(
        payload.resetPassword({
          collection: 'users',
          data: {
            token: one.doc.resetPasswordToken!,
            password: randomBytes(24).toString('base64url'),
          },
          overrideAccess: true,
        }),
        'the link works once',
      )
      // Password sign-in for administrators only: an editor gets no link, and with no Google
      // there is nothing to email.
      process.env.PASSWORD_SIGN_IN = 'admins'
      sent.length = 0
      const two = await invited('editor')
      assert.equal(two.link, null)
      assert.equal(two.doc.resetPasswordToken ?? null, null)
      assert.equal(two.emailed, false)
      assert.equal(sent.length, 0)
      // With Google, the editor is invited to sign in with Google instead.
      process.env.GOOGLE_CLIENT_ID = 'test-id'
      process.env.GOOGLE_CLIENT_SECRET = 'test-secret'
      const three = await invited('editor')
      assert.equal(three.emailed, true)
      assert(!sent[0].text!.includes('Set your password'))
      assert(sent[0].text!.includes('Sign in with Google using'))
      // Without email, the link comes back for the administrator.
      delete process.env.SMTP_HOST
      process.env.PASSWORD_SIGN_IN = 'all'
      sent.length = 0
      const four = await invited('admin')
      assert.equal(four.emailed, false)
      assert.equal(sent.length, 0)
      assert.equal(four.link, `https://www.example.test/admin/reset/${four.doc.resetPasswordToken}`)
      // Only administrators invite: an editor cannot create the account.
      const editor21 = await person('editor')
      await assert.rejects(
        inviteTeammate(payload, editor21, {
          name: 'Nobody',
          email: `${stamp}-refused@example.test`,
          role: 'editor',
          site: 'https://www.example.test',
        }),
      )
    } finally {
      payload.sendEmail = realSend
      restore('SMTP_HOST', saved.smtp)
      restore('PASSWORD_SIGN_IN', saved.policy)
      restore('GOOGLE_CLIENT_ID', saved.id)
      restore('GOOGLE_CLIENT_SECRET', saved.secret)
    }
  }

  // 22. Roles (src/lib/roles.ts): contributors edit but never approve, sign off, delete, publish
  //     or read enquiries, and their changes go back to "editable default"; reviewers read and
  //     approve but change nothing else; only administrators and editors lock and publish.
  {
    const { canApprove, canLock, canUnlock } = await import('../src/lib/lock-rights')
    const { changePublication, releaseID } = await import('../src/lib/releases')
    const { destinationField, signOffField } = await import('../src/cms/access')
    const editor22 = await person('editor')
    const contributor = await person('contributor')
    const reviewer = await person('reviewer')
    const as = (user: unknown) => ({ user: user as never, overrideAccess: false })
    const refused = async (work: Promise<unknown>, what: string, reason: RegExp = /./) => {
      await assert.rejects(work, reason, what)
    }
    const service = await payload.create({
      collection: 'services',
      data: {
        title: `${stamp} Roles service`,
        summary: 'A service for the role checks.',
        claimsReviewed: true,
        _status: 'published',
      } as never,
      ...as(editor22),
    })
    try {
      // An editor's edit approves the fields they changed.
      const approved = (await payload.findByID({
        collection: 'services',
        id: service.id,
        depth: 0,
        overrideAccess: true,
      })) as unknown as { protection: Record<string, { state: string }> }
      assert.equal(approved.protection.title?.state, 'approved')

      // Contributors: edit and save; the change needs an editor again.
      const edited = (await payload.update({
        collection: 'services',
        id: service.id,
        data: { title: `${stamp} Roles service, edited`, claimsReviewed: true } as never,
        ...as(contributor),
      })) as unknown as {
        title: string
        claimsReviewed: boolean
        aiAssisted?: boolean
        protection: Record<string, { state: string }>
      }
      assert.equal(edited.title, `${stamp} Roles service, edited`)
      assert.equal(edited.protection.title.state, 'default', 'a contributor change is not approved')
      assert.equal(edited.claimsReviewed, false, 'a contributor cannot sign off claims')
      assert.notEqual(edited.aiAssisted, true, 'a person is not AI')
      const draft = await payload.create({
        collection: 'services',
        draft: true,
        data: { title: `${stamp} Contributor draft`, _status: 'draft' } as never,
        ...as(contributor),
      })
      await refused(
        payload.delete({ collection: 'services', id: draft.id, ...as(contributor) }),
        'contributors do not delete',
      )
      await payload.delete({ collection: 'services', id: draft.id, overrideAccess: true })
      await refused(
        payload.find({ collection: 'form-submissions', ...as(contributor) }),
        'contributors do not read enquiries',
      )
      const state = await payload.findGlobal({ slug: 'publication', depth: 0 })
      await refused(
        changePublication(
          payload,
          contributor as never,
          'preview',
          releaseID(state.previewRelease),
        ),
        'contributors do not publish',
      )
      const contributorReq = { req: { user: contributor } } as never
      assert.equal(signOffField(contributorReq), false)
      assert.equal(destinationField(contributorReq), false, "visitors' data stays with editors")
      assert.equal(canApprove(contributor), false)
      assert.equal(canLock(contributor), false)
      assert.equal(await canUnlock(payload, contributor), false)

      // Reviewers: read everything but enquiries, sign off, approve; change nothing else.
      assert.equal(
        (await payload.findByID({ collection: 'services', id: service.id, ...as(reviewer) })).id,
        service.id,
      )
      await refused(
        payload.find({ collection: 'form-submissions', ...as(reviewer) }),
        'reviewers do not read enquiries',
      )
      await refused(
        payload.create({
          collection: 'services',
          draft: true,
          data: { title: `${stamp} Reviewer draft`, _status: 'draft' } as never,
          ...as(reviewer),
        }),
        'reviewers do not create',
        /not allowed/,
      )
      const signed = (await payload.update({
        collection: 'services',
        id: service.id,
        data: { title: `${stamp} Reviewer rewrite`, claimsReviewed: true } as never,
        ...as(reviewer),
      })) as unknown as { title: string; claimsReviewed: boolean }
      assert.equal(signed.title, `${stamp} Roles service, edited`, 'reviewers do not edit')
      assert.equal(signed.claimsReviewed, true, 'reviewers sign off claims')
      await refused(
        payload.delete({ collection: 'services', id: service.id, ...as(reviewer) }),
        'reviewers do not delete',
      )
      const versions = await payload.findVersions({
        collection: 'services',
        where: { parent: { equals: service.id } },
        sort: 'createdAt',
        limit: 1,
        overrideAccess: true,
      })
      await refused(
        payload.restoreVersion({
          collection: 'services',
          id: versions.docs[0].id as never,
          ...as(reviewer),
        }),
        'reviewers do not restore versions',
        /Reviewers can approve content but not change it/,
      )
      await refused(
        payload.updateGlobal({ slug: 'theme', data: { accent: '#000000' }, ...as(reviewer) }),
        'reviewers do not change settings',
      )
      const home = (
        await payload.find({
          collection: 'pages',
          where: { slug: { equals: 'home' } },
          draft: true,
          depth: 0,
          limit: 1,
          overrideAccess: true,
        })
      ).docs[0] as unknown as { id: number; composition?: { content?: unknown[] } }
      if (home)
        await refused(
          payload.update({
            collection: 'pages',
            id: home.id,
            draft: true,
            data: { composition: { ...home.composition, content: [] } } as never,
            ...as(reviewer),
          }),
          'reviewers do not compose',
          /Reviewers can approve content but not change it/,
        )
      const image = (await payload.find({ collection: 'media', limit: 1, overrideAccess: true }))
        .docs[0]
      if (image)
        await refused(
          payload.update({
            collection: 'media',
            id: image.id,
            data: { alt: 'Changed by a reviewer' } as never,
            ...as(reviewer),
          }),
          'reviewers do not change images',
        )
      assert.equal(canApprove(reviewer), true)
      assert.equal(canLock(reviewer), false)
      assert.equal(await canUnlock(payload, reviewer), false)
      assert.equal(destinationField({ req: { user: reviewer } } as never), false)
      // Editors and administrators still lock, unlock and delete.
      assert.equal(canLock(editor22), true)
    } finally {
      await payload.delete({ collection: 'services', id: service.id, overrideAccess: true })
    }
  }

  // 23. Notifications (src/lib/notifications.ts): each role sees only its events, never their own
  //     actions, and "seen" is per person.
  {
    const { notificationsFor } = await import('../src/lib/notifications')
    const { audit } = await import('../src/lib/audit')
    const editor23 = await person('editor')
    const contributor23 = await person('contributor')
    const reviewer23 = await person('reviewer')
    const enquiry = await payload.create({
      collection: 'form-submissions',
      overrideAccess: true,
      data: { name: `${stamp} Visitor`, email: 'visitor@example.test', status: 'new' } as never,
    })
    const spam = await payload.create({
      collection: 'form-submissions',
      overrideAccess: true,
      data: { name: `${stamp} Spammer`, email: 'spam@example.test', status: 'spam' } as never,
    })
    await audit(payload, {
      action: 'unlock-requested',
      summary: `${stamp} Asked to unlock “Title”`,
      actor: contributor23 as never,
      target: { collection: 'pages', id: 1 },
    })
    await audit(payload, {
      action: 'publish',
      summary: `${stamp} Published v99 to Live`,
      actor: editor23 as never,
    })
    try {
      const titles = async (user: unknown) =>
        (await notificationsFor(payload, user as never)).items.map((item) => item.title)
      const mine = (list: string[]) => list.filter((title) => title.includes(stamp))
      const forEditor = mine(await titles(editor23))
      assert(forEditor.some((t) => t.startsWith(`New enquiry from ${stamp} Visitor`)))
      assert(!forEditor.some((t) => t.includes('Spammer')), 'spam is not a notification')
      assert(
        forEditor.some((t) => t.includes('Asked to unlock')),
        'editors can unlock here',
      )
      assert(!forEditor.some((t) => t.includes('Published v99')), 'not your own actions')
      const forContributor = mine(await titles(contributor23))
      assert(
        forContributor.some((t) => t.includes('Published v99')),
        'everyone sees publishing',
      )
      assert(!forContributor.some((t) => t.includes('enquiry')), 'no enquiries for contributors')
      assert(!forContributor.some((t) => t.includes('Asked to unlock')), 'nor unlock requests')
      const forReviewer = mine(await titles(reviewer23))
      assert(!forReviewer.some((t) => t.includes('enquiry')), 'no enquiries for reviewers')
      assert(forReviewer.some((t) => t.includes('Published v99')))
      // Seen: unread counts only what came after.
      const before = await notificationsFor(payload, reviewer23 as never)
      assert(before.unread > 0)
      const seen = { ...reviewer23, notificationsSeenAt: new Date().toISOString() }
      assert.equal((await notificationsFor(payload, seen as never)).unread, 0)
      // People can't set it through the API.
      await payload.update({
        collection: 'users',
        id: reviewer23.id,
        data: { notificationsSeenAt: '2000-01-01T00:00:00.000Z' } as never,
        user: reviewer23 as never,
        overrideAccess: false,
      })
      const stored = (await payload.findByID({
        collection: 'users',
        id: reviewer23.id,
        overrideAccess: true,
        showHiddenFields: true,
      })) as unknown as { notificationsSeenAt?: string | null }
      assert.notEqual(stored.notificationsSeenAt, '2000-01-01T00:00:00.000Z')
      assert.deepEqual(await notificationsFor(payload, { role: 'ai' } as never), {
        items: [],
        unread: 0,
      })
    } finally {
      for (const id of [enquiry.id, spam.id])
        await payload.delete({ collection: 'form-submissions', id, overrideAccess: true })
    }
  }

  // 24. Content search (src/lib/admin-search.ts) reads as the person searching: unsaved drafts are
  //     found, and enquiries only by those who may read them (approval records are left out of the
  //     text: tests/unit/admin-search.test.ts).
  {
    const { searchSite } = await import('../src/lib/admin-search')
    const editor24 = await person('editor')
    const contributor24 = await person('contributor')
    const word = `zq${stamp}`
    const page = await payload.create({
      collection: 'pages',
      overrideAccess: true,
      draft: true,
      data: {
        title: `${stamp} search page`,
        slug: `${stamp}-search`,
        summary: `Draft text ${word}`,
      } as never,
    })
    const enquiry = await payload.create({
      collection: 'form-submissions',
      overrideAccess: true,
      data: { name: `Visitor ${word}`, email: 'visitor@example.test', status: 'new' } as never,
    })
    try {
      const kinds = async (user: unknown) =>
        (await searchSite(payload, user as never, word)).map((hit) => hit.href)
      const forEditor = await kinds(editor24)
      assert(forEditor.includes(`/admin/collections/pages/${page.id}`), 'drafts are found')
      assert(forEditor.includes(`/admin/collections/form-submissions/${enquiry.id}`))
      const forContributor = await kinds(contributor24)
      assert(forContributor.includes(`/admin/collections/pages/${page.id}`))
      assert(
        !forContributor.some((href) => href.includes('form-submissions')),
        'contributors never find enquiries',
      )
      assert.deepEqual(
        await searchSite(payload, editor24 as never, 'a'),
        [],
        'one letter is not a search',
      )
    } finally {
      await payload.delete({ collection: 'pages', id: page.id, overrideAccess: true })
      await payload.delete({ collection: 'form-submissions', id: enquiry.id, overrideAccess: true })
    }
  }

  // 25. Find and replace (src/lib/find-replace.ts): people who can edit only; locked fields are
  //     kept; a record saved since the preview is skipped; contributors' changes need approval
  //     again; enquiries are never touched; each run is in the audit log.
  {
    const { applyReplace, findMatches } = await import('../src/lib/find-replace')
    const editor25 = await person('editor')
    const contributor25 = await person('contributor')
    const reviewer25 = await person('reviewer')
    const word = `Zq${stamp}`
    const page = await payload.create({
      collection: 'pages',
      overrideAccess: true,
      draft: true,
      data: {
        title: `${word} title`,
        slug: `${stamp}-replace`,
        summary: `About ${word} here`,
      } as never,
    })
    await payload.update({
      collection: 'pages',
      id: page.id,
      draft: true,
      data: { protection: { title: { state: 'locked', by: editor25.email } } } as never,
      user: editor25 as never,
      overrideAccess: false,
      context: { policyApproval },
    })
    const enquiry = await payload.create({
      collection: 'form-submissions',
      overrideAccess: true,
      data: { name: `Visitor ${word}`, email: 'visitor@example.test', status: 'new' } as never,
    })
    const options = { find: word, replace: 'Replaced' }
    try {
      await assert.rejects(
        findMatches(payload, reviewer25 as never, options),
        /can’t change content/,
      )
      await assert.rejects(
        applyReplace(payload, reviewer25 as never, options, [
          { key: `pages:${page.id}`, updatedAt: '' },
        ]),
        /can’t change content/,
      )
      await assert.rejects(
        findMatches(payload, editor25 as never, { find: 'a', replace: 'b' }),
        /two characters/,
      )
      const found = await findMatches(payload, editor25 as never, options)
      assert.deepEqual(
        found.map((r) => r.key),
        [`pages:${page.id}`],
        'enquiries are never matched',
      )
      const plan = found[0]
      assert.deepEqual(
        plan.fields.map((f) => [f.field, f.locked, f.count]),
        [
          ['title', true, 0],
          ['summary', false, 1],
        ],
      )
      // Saved since the preview: skipped, nothing overwritten.
      const stale = await applyReplace(payload, contributor25 as never, options, [
        { key: plan.key, updatedAt: '2000-01-01T00:00:00.000Z' },
      ])
      assert.equal(stale.changed.length, 0)
      assert.match(stale.skipped[0].reason, /since you searched/)
      // A contributor's replacement is saved, but the field needs an editor's approval again.
      await payload.update({
        collection: 'pages',
        id: page.id,
        draft: true,
        data: { summary: `About ${word} here.` } as never,
        user: editor25 as never,
        overrideAccess: false,
      })
      const fresh = (await findMatches(payload, contributor25 as never, options))[0]
      const done = await applyReplace(payload, contributor25 as never, options, [
        { key: fresh.key, updatedAt: fresh.updatedAt },
      ])
      assert.equal(done.changed.length, 1, JSON.stringify(done.skipped))
      const after = (await payload.findByID({
        collection: 'pages',
        id: page.id,
        draft: true,
        overrideAccess: true,
      })) as unknown as {
        title: string
        summary: string
        protection: Record<string, { state: string }>
      }
      assert.equal(after.summary, 'About Replaced here.')
      assert.equal(after.title, `${word} title`, 'the locked title is kept')
      assert.equal(
        after.protection.summary?.state,
        'default',
        'a contributor change needs approval',
      )
      assert.equal(after.protection.title?.state, 'locked')
      const stillThere = await payload.findByID({
        collection: 'form-submissions',
        id: enquiry.id,
        overrideAccess: true,
      })
      assert.equal((stillThere as { name: string }).name, `Visitor ${word}`)
      const logged = await payload.find({
        collection: 'audit-log',
        where: {
          and: [
            { action: { equals: 'find-replace' } },
            { actorEmail: { equals: contributor25.email } },
          ],
        },
        overrideAccess: true,
      })
      assert.equal(logged.docs.length, 1)
    } finally {
      // Locked content can't be deleted: unlock it first.
      await payload.update({
        collection: 'pages',
        id: page.id,
        draft: true,
        data: { protection: {} } as never,
        user: editor25 as never,
        overrideAccess: false,
        context: { policyApproval },
      })
      await payload.delete({ collection: 'pages', id: page.id, overrideAccess: true })
      await payload.delete({ collection: 'form-submissions', id: enquiry.id, overrideAccess: true })
    }
  }

  // 26. Activity log (src/lib/activity.ts): people's changes with readable before and after, in the
  //     same transaction as the change; never AI, server or refused changes; never password
  //     values; read by editors and administrators only.
  {
    const { listActivity } = await import('../src/lib/activity')
    const editor26 = await person('editor')
    const contributor26 = await person('contributor')
    const reviewer26 = await person('reviewer')
    const as = (user: unknown) => ({ user: user as never, overrideAccess: false })
    const entries = async (where: { collection?: string; id?: string; global?: string }) =>
      (await listActivity(payload, editor26 as never, where))!.entries
    const page = await payload.create({
      collection: 'pages',
      ...as(contributor26),
      draft: true,
      data: {
        title: `Activity ${stamp}`,
        slug: `${stamp}-activity`,
        summary: 'First words.',
      } as never,
    })
    const target = { collection: 'pages', id: String(page.id) }
    try {
      assert.deepEqual(
        (await entries(target)).map((e) => [e.action, e.actor]),
        [['created', contributor26.email]],
      )
      await payload.update({
        collection: 'pages',
        id: page.id,
        ...as(editor26),
        draft: true,
        data: { summary: 'Second words.', pagePassword: 'not-for-the-log-1' } as never,
      })
      const [changed] = await entries(target)
      assert.equal(changed.action, 'changed')
      assert.equal(changed.actor, editor26.email)
      assert.equal(changed.actorRole, 'editor')
      assert.deepEqual(
        changed.changes.find((c) => c.field === 'Summary'),
        { field: 'Summary', before: 'First words.', after: 'Second words.' },
      )
      assert.ok(changed.changes.some((c) => /password/i.test(c.field) && c.hidden))
      const { rows } = await db.execute(
        sql`SELECT count(*)::int AS n FROM designos_activity WHERE changes::text LIKE '%not-for-the-log%'`,
      )
      assert.equal((rows[0] as { n: number }).n, 0, 'password values are never stored')
      // Approvals and locks are named.
      await payload.update({
        collection: 'pages',
        id: page.id,
        ...as(editor26),
        draft: true,
        data: { protection: { summary: { state: 'locked', by: editor26.email } } } as never,
        context: { policyApproval },
      })
      // (An editor's own edit already approved the summary.)
      assert.deepEqual(
        (await entries(target))[0].changes.find((c) => c.field === 'Approvals & locks › Summary'),
        { field: 'Approvals & locks › Summary', before: 'Approved', after: 'Locked' },
      )
      // A refused change leaves no entry (it shares the change's transaction).
      const before = (await entries(target)).length
      await assert.rejects(
        payload.update({
          collection: 'pages',
          id: page.id,
          ...as(contributor26),
          draft: true,
          data: { summary: 'Refused words.' } as never,
        }),
      )
      assert.equal((await entries(target)).length, before, 'a refused change is not logged')
      // Changes by the server itself are not people's activity.
      await payload.update({
        collection: 'pages',
        id: page.id,
        overrideAccess: true,
        draft: true,
        data: { title: `Activity ${stamp} (server)` } as never,
      })
      assert.equal((await entries(target)).length, before)
      // Settings changes are recorded too.
      const settings = (await payload.findGlobal({ slug: 'site-settings', depth: 0 })) as {
        companyName?: string
      }
      await payload.updateGlobal({
        slug: 'site-settings',
        ...as(editor26),
        data: { companyName: `${settings.companyName} ${stamp}` } as never,
      })
      const [setting] = await entries({ global: 'site-settings' })
      assert.equal(setting.actor, editor26.email)
      assert.ok(setting.changes.some((c) => c.after === `${settings.companyName} ${stamp}`))
      await payload.updateGlobal({
        slug: 'site-settings',
        overrideAccess: true,
        data: { companyName: settings.companyName } as never,
      })
      // Only editors and administrators read it.
      assert.equal(await listActivity(payload, contributor26 as never, {}), null)
      assert.equal(await listActivity(payload, reviewer26 as never, {}), null)
      assert.equal(await listActivity(payload, null, {}), null)
    } finally {
      await payload.update({
        collection: 'pages',
        id: page.id,
        ...as(editor26),
        draft: true,
        data: { protection: {} } as never,
        context: { policyApproval },
      })
      await payload.delete({ collection: 'pages', id: page.id, ...as(editor26) })
    }
    assert.deepEqual(
      (await entries(target)).map((e) => e.action)[0],
      'deleted',
      'deleting is recorded',
    )
  }

  // 27. Preview comments (src/lib/preview-comments.ts): signed-in people only, never AI; editors,
  //     contributors and the author resolve; only the author or an administrator deletes.
  {
    const comments = await import('../src/lib/preview-comments')
    const reviewer27 = await person('reviewer')
    const contributor27 = await person('contributor')
    const editor27 = await person('editor')
    const ai27 = await person('ai')
    const path = `/${stamp}-comments`
    const refused = async (work: () => Promise<unknown>, status: number, why: string) =>
      assert.equal(
        await work().then(
          () => 'allowed',
          (error: { status?: number }) => error.status,
        ),
        status,
        why,
      )
    await refused(
      () => comments.addPreviewComment(payload, null, { path, body: 'x' }),
      401,
      'signed-out people cannot comment',
    )
    await refused(
      () => comments.listPreviewComments(payload, ai27 as never, { path }),
      401,
      'AI accounts cannot read comments',
    )
    await refused(
      () => comments.addPreviewComment(payload, ai27 as never, { path, body: 'x' }),
      401,
      'AI accounts cannot comment',
    )
    await refused(
      () =>
        comments.addPreviewComment(payload, reviewer27 as never, { path: 'https://x', body: 'x' }),
      400,
      'only page addresses',
    )
    await refused(
      () =>
        comments.addPreviewComment(payload, reviewer27 as never, { path, body: 'x'.repeat(2001) }),
      400,
      'comments have a length limit',
    )
    // Reviewers comment; the /preview prefix and a trailing slash name the same page.
    const mine = await comments.addPreviewComment(payload, reviewer27 as never, {
      path: `/preview${path}/`,
      body: '  The second paragraph repeats the first.  ',
      quote: 'We   build websites',
    })
    assert.equal(mine.path, path)
    assert.equal(mine.body, 'The second paragraph repeats the first.')
    assert.equal(mine.quote, 'We build websites')
    assert.ok(mine.canResolve && mine.canDelete && mine.mine)
    const seen = (await comments.listPreviewComments(payload, contributor27 as never, { path }))
      .comments[0]
    assert.equal(seen.id, mine.id)
    assert.ok(seen.canResolve && !seen.canDelete && !seen.mine, 'contributors resolve, not delete')
    const other = await comments.addPreviewComment(payload, editor27 as never, {
      path,
      body: 'Fix.',
    })
    await refused(
      () => comments.resolvePreviewComment(payload, reviewer27 as never, other.id, true),
      403,
      'reviewers resolve only their own',
    )
    await refused(
      () => comments.deletePreviewComment(payload, contributor27 as never, mine.id),
      403,
      'only the author or an administrator deletes',
    )
    const resolved = await comments.resolvePreviewComment(
      payload,
      contributor27 as never,
      mine.id,
      true,
    )
    assert.ok(resolved.resolvedAt && resolved.resolvedBy)
    assert.deepEqual(
      (
        await comments.listPreviewComments(payload, editor27 as never, { path, status: 'open' })
      ).comments.map((c) => c.id),
      [other.id],
    )
    await comments.resolvePreviewComment(payload, reviewer27 as never, mine.id, false)
    await comments.deletePreviewComment(payload, reviewer27 as never, mine.id)
    await comments.deletePreviewComment(payload, editor27 as never, other.id)
    assert.equal(
      (await comments.listPreviewComments(payload, editor27 as never, { path })).comments.length,
      0,
    )
  }

  // 28. Script slots (src/lib/site-scripts.ts): only administrators choose the outside code that
  //     runs in visitors' browsers; editors' changes to them are ignored and AI is refused; a
  //     script must load from a host on the allowlist.
  {
    const admin28 = await person('admin')
    const editor28 = await person('editor')
    const ai28 = await person('ai')
    const as = (user: unknown) => ({ user: user as never, overrideAccess: false })
    const before = await payload.findGlobal({ slug: 'site-settings', depth: 0 })
    const scripts = (doc: unknown) =>
      ((doc as { scripts?: { src?: string }[] }).scripts || []).map((s) => s.src)
    const hosts = [{ origin: 'https://widget.example.com' }]
    const widget = {
      label: 'Widget',
      src: 'https://widget.example.com/w.js',
      category: 'marketing',
    }
    try {
      await payload.updateGlobal({
        slug: 'site-settings',
        data: { scriptHosts: hosts, scripts: [widget] } as never,
        ...as(admin28),
      })
      assert.deepEqual(
        scripts(await payload.findGlobal({ slug: 'site-settings', depth: 0 })),
        [widget.src],
        'administrators add scripts',
      )
      // An editor's change to scripts or hosts is not saved.
      await payload.updateGlobal({
        slug: 'site-settings',
        data: {
          scriptHosts: [...hosts, { origin: 'https://evil.example.net' }],
          scripts: [{ ...widget, src: 'https://evil.example.net/x.js' }],
        } as never,
        ...as(editor28),
      })
      const afterEditor = await payload.findGlobal({ slug: 'site-settings', depth: 0 })
      assert.deepEqual(scripts(afterEditor), [widget.src], 'editors cannot change scripts')
      assert.equal((afterEditor.scriptHosts || []).length, 1, 'editors cannot add hosts')
      // AI never writes settings directly (it uses the bridge, which offers no such field).
      assert.notEqual(
        await payload
          .updateGlobal({
            slug: 'site-settings',
            data: { scripts: [] } as never,
            ...as(ai28),
          })
          .then(
            () => 'allowed',
            () => 'refused',
          ),
        'allowed',
        'AI cannot change scripts',
      )
      assert.deepEqual(scripts(await payload.findGlobal({ slug: 'site-settings', depth: 0 })), [
        widget.src,
      ])
      // Off the allowlist, plain http and inline code are refused.
      for (const src of [
        'https://evil.example.net/x.js',
        'http://widget.example.com/w.js',
        'javascript:alert(1)',
      ])
        assert.equal(
          await payload
            .updateGlobal({
              slug: 'site-settings',
              data: { scriptHosts: hosts, scripts: [{ ...widget, src }] } as never,
              ...as(admin28),
            })
            .then(
              () => 'allowed',
              (error: { status?: number }) => error.status,
            ),
          400,
          `refused: ${src}`,
        )
      assert.equal(
        await payload
          .updateGlobal({
            slug: 'site-settings',
            data: { scriptHosts: [{ origin: 'https://widget.example.com/path' }] } as never,
            ...as(admin28),
          })
          .then(
            () => 'allowed',
            (error: { status?: number }) => error.status,
          ),
        400,
        'hosts are origins only',
      )
    } finally {
      await payload.updateGlobal({
        slug: 'site-settings',
        data: {
          scriptHosts: before.scriptHosts ?? [],
          scripts: before.scripts ?? [],
        } as never,
        overrideAccess: true,
      })
    }
  }

  // 29. Rotating the site secret (docs/OPERATIONS.md#secrets): what it signs stops working, but
  //     nobody is locked out of two-step sign-in. Authenticator secrets are sealed and recovery
  //     codes keyed with keys derived from it, so the previous secret is kept for reading only
  //     (PAYLOAD_SECRET_PREVIOUS, or the stored 'payload-previous'), and each secret is sealed again
  //     with the new key at its owner's next sign-in.
  {
    const factor = await import('../src/lib/auth/two-factor')
    const { totp, currentStep } = await import('../src/lib/auth/totp')
    const shares = await import('../src/lib/preview-access')
    const original = {
      secret: process.env.PAYLOAD_SECRET,
      previous: process.env.PAYLOAD_SECRET_PREVIOUS,
      earlier: process.env.DESIGNOS_EARLIER_SECRETS,
    }
    const secretA = original.secret!
    const secretB = randomBytes(48).toString('base64url')
    const editor29 = await person('editor')
    const pending29 = await person('editor')
    const check = (input: Record<string, string>) =>
      factor.checkSecondFactor(payload, editor29.id, input)
    // Each check below uses a fresh step: forget the last one used.
    const anyStep = async () =>
      db.execute(sql`UPDATE users SET totp_last_step = NULL WHERE id = ${editor29.id}`)
    const sealedSecret = async () =>
      (
        (await db.execute(sql`SELECT totp_secret AS s FROM users WHERE id = ${editor29.id}`))
          .rows[0] as { s: string }
      ).s
    try {
      const setup = (await factor.setupDetails(payload, editor29.id))!
      const enrolled = await check({ code: totp(setup.secret, currentStep()) })
      assert.equal(enrolled.ok, true)
      const recovery = (enrolled as { recoveryCodes: string[] }).recoveryCodes
      const pendingSetup = (await factor.setupDetails(payload, pending29.id))!
      const share = shares.makeShareToken(0, 1).token
      const sealedBefore = await sealedSecret()

      // Rotated without keeping the previous secret: a clear refusal, never a server error.
      process.env.PAYLOAD_SECRET = secretB
      delete process.env.PAYLOAD_SECRET_PREVIOUS
      delete process.env.DESIGNOS_EARLIER_SECRETS
      await anyStep()
      const refused = await check({ code: totp(setup.secret, currentStep()) })
      assert.equal(refused.ok, false)
      assert.equal((refused as { status: number }).status, 409)
      assert.match((refused as { error: string }).error, /ask an administrator/i)
      assert.equal((await check({ recoveryCode: recovery[0] })).ok, false)
      // Someone part-way through setting up simply starts again with a new secret.
      const restarted = (await factor.setupDetails(payload, pending29.id))!
      assert.notEqual(restarted.secret, pendingSetup.secret, 'an unreadable setup starts again')

      // With the previous secret kept, codes and recovery codes still work...
      process.env.PAYLOAD_SECRET_PREVIOUS = secretA
      await anyStep()
      assert.equal((await check({ code: totp(setup.secret, currentStep()) })).ok, true)
      assert.notEqual(await sealedSecret(), sealedBefore, 'sealed again with the new key')
      assert.equal((await check({ recoveryCode: recovery[0] })).ok, true)
      assert.equal((await check({ recoveryCode: recovery[0] })).ok, false, 'still counts once')
      // ...but what the old secret signed does not.
      assert.equal(shares.verifyShareToken(share, 0), null, 'old share links stop working')
      assert.notEqual(
        factor.markerValue('sid', editor29.id),
        (() => {
          process.env.PAYLOAD_SECRET = secretA
          const old = factor.markerValue('sid', editor29.id)
          process.env.PAYLOAD_SECRET = secretB
          return old
        })(),
        'sessions completed with the old secret must sign in again',
      )

      // Once sealed again, the previous secret is no longer needed for codes.
      delete process.env.PAYLOAD_SECRET_PREVIOUS
      await anyStep()
      assert.equal((await check({ code: totp(setup.secret, currentStep()) })).ok, true)
      assert.equal(
        factor.openSealed(await sealedSecret())?.stale,
        false,
        'opens with the current key alone',
      )
      // Recovery codes are keyed hashes and cannot be redone without the codes themselves: they
      // need the previous secret (or new codes).
      assert.equal((await check({ recoveryCode: recovery[1] })).ok, false)
      process.env.PAYLOAD_SECRET_PREVIOUS = secretA
      assert.equal((await check({ recoveryCode: recovery[1] })).ok, true)
      const fresh = await factor.replaceRecoveryCodes(payload, editor29.id)
      delete process.env.PAYLOAD_SECRET_PREVIOUS
      assert.equal((await check({ recoveryCode: fresh[0] })).ok, true, 'new codes need nothing old')

      // A stored secret: the loader offers the stored previous one for reading, and a code preview
      // reads with the live site's own (its copy of the database was sealed with it).
      const url = process.env.DATABASE_URL!
      const scratchName = `${stamp}_rotate`
      const admin = new pg.Client({ connectionString: url })
      await admin.connect()
      try {
        await admin.query(`CREATE DATABASE ${scratchName}`)
        const target = new URL(url)
        target.pathname = `/${scratchName}`
        const live: Record<string, string | undefined> = { DATABASE_URL: target.href }
        await siteSecret.applySiteSecret(live)
        assert.deepEqual(JSON.parse(live.DESIGNOS_EARLIER_SECRETS!), [], 'nothing earlier yet')
        const scratch = new pg.Client({ connectionString: target.href })
        await scratch.connect()
        try {
          // The documented rotation: keep the current value as the previous one, then replace it.
          await scratch.query(
            `INSERT INTO designos_secrets (name, value) SELECT 'payload-previous', value FROM designos_secrets WHERE name = 'payload'
             ON CONFLICT (name) DO UPDATE SET value = EXCLUDED.value`,
          )
          await scratch.query(
            `UPDATE designos_secrets SET value = replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '') WHERE name = 'payload'`,
          )
        } finally {
          await scratch.end()
        }
        const rotated: Record<string, string | undefined> = { DATABASE_URL: target.href }
        await siteSecret.applySiteSecret(rotated)
        assert.notEqual(rotated.PAYLOAD_SECRET, live.PAYLOAD_SECRET, 'rotated')
        assert.deepEqual(JSON.parse(rotated.DESIGNOS_EARLIER_SECRETS!), [live.PAYLOAD_SECRET])
        const preview: Record<string, string | undefined> = {
          DATABASE_URL: target.href,
          VERCEL_ENV: 'preview',
        }
        await siteSecret.applySiteSecret(preview)
        assert.deepEqual(JSON.parse(preview.DESIGNOS_EARLIER_SECRETS!), [
          rotated.PAYLOAD_SECRET,
          live.PAYLOAD_SECRET,
        ])
      } finally {
        await admin.query(`DROP DATABASE IF EXISTS ${scratchName} WITH (FORCE)`)
        await admin.end()
      }
    } finally {
      process.env.PAYLOAD_SECRET = original.secret
      for (const [name, value] of [
        ['PAYLOAD_SECRET_PREVIOUS', original.previous],
        ['DESIGNOS_EARLIER_SECRETS', original.earlier],
      ] as const)
        if (value === undefined) delete process.env[name]
        else process.env[name] = value
    }
  }

  console.log(
    'PASS: API keys only for the live AI connection (no self-issued, admin-issued or server-issued keys for people; keys unreadable; legacy keys refused and cleared by migration; demotion revokes). AI writes only through the bridge (direct update, create, duplicate, restore, global and folder writes refused); retried requests apply once; writes and log entries commit together. AI changes reset the human sign-offs that vouch for them. Records shown by locked content are locked for AI and deletion. Wrong passwords throttle instead of locking accounts. The site secret survives database credential changes and stays the same for existing sites. Releases read through the API hide page-password hashes; page-password redirects stay on the site; enquiries keep what was sent; email and password changes need a recent sign-in; refused sign-ins look like wrong passwords. Password sessions count only after a two-step code; codes and recovery codes count once; two-step secrets are encrypted and hidden; resets end sessions. Breached passwords are refused (hash prefix only; allowed when the service is down). The audit log records sign-ins, accounts, roles, passwords, publishing, sign-offs and deletions with who and from where; only administrators read it, nobody can change it through the API, rolled-back changes leave no entry and old entries are removed. People see and end their own sessions and administrators anyone’s; ended sessions stop at once and are logged. A new administrator alerts every administrator. AI connection keys expire after 90 days, with a reminder and one-click renewal. Enquiries are removed after the retention period (not during the notice), and staff delete a person’s enquiries on request. Invitations come in the site’s name with a set-password link that works once for 7 days, only for roles allowed a password. Contributors edit but never approve, sign off, delete, publish or read enquiries, and their changes need approval again; reviewers read and approve but change nothing else; only editors and administrators lock and publish. Notifications show each role only its events, never their own actions. Content search finds only what the person may open. Find and replace keeps locks, skips stale records and logs each run. The activity log records people only, with readable before and after. Preview comments are for signed-in people only, never AI, and only authors or administrators delete them. Only administrators choose scripts, each from an allowed https host. Rotating the site secret ends what it signed but locks nobody out of two-step sign-in: the previous secret is kept for reading, and secrets are sealed again with the new key.',
  )
} catch (error) {
  console.error(error)
  process.exitCode = 1
} finally {
  for (const id of created.reverse())
    await payload.delete({ collection: 'users', id, overrideAccess: true }).catch(() => undefined)
  process.exit(process.exitCode ?? 0)
}
