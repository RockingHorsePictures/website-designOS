import nextEnv from '@next/env'
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
nextEnv.loadEnvConfig(process.cwd())
if (process.env.SITE_ENV !== 'local') throw new Error('Disposable local database only.')
const { getPayload, createLocalReq } = await import('payload')
const { default: config } = await import('../payload.config')
const { aiBridge } = await import('../src/cms/ai-bridge')
const { readOnlyAI } = await import('../src/cms/access')
const { policyApproval } = await import('../src/cms/protection')
const live = await import('../src/lib/ai-live/connect')
const { runAIRequest } = await import('../src/lib/ai-live/request')
const { listAIChanges, undoAIChange, undoAIChanges } = await import('../src/lib/ai-live/changes')
const { changePublication, releaseID } = await import('../src/lib/releases')
const { default: sharp } = await import('sharp')
const payload = await getPayload({ config })
const admin = {
  ...(await payload.find({ collection: 'users', where: { role: { equals: 'admin' } }, limit: 1 }))
    .docs[0],
  collection: 'users' as const,
}
const stamp = `live${Date.now()}`
const created: [string, number][] = []
const asAI = async (key: string) => {
  const { user } = await payload.auth({
    headers: new Headers({ Authorization: `users API-Key ${key}` }),
  })
  return user ? ({ ...user, collection: 'users' } as never) : null
}
// Live writes say why (Changes by AI shows it); tests give a default.
const write = (user: never, input: Parameters<typeof runAIRequest>[2]) =>
  runAIRequest(
    payload,
    user,
    { rationale: 'Test change.', ...input },
    { readOnly: readOnlyAI(user), live: true },
  )
const existingLive = await live.liveAIUser(payload)

after(async () => {
  const approvals = await createLocalReq({ user: admin, context: { policyApproval } }, payload)
  for (const [collection, id] of created) {
    await payload
      .update({
        collection: collection as 'services',
        id,
        data: { protection: {} },
        req: approvals,
      })
      .catch(() => {})
    await payload.delete({ collection: collection as 'services', id }).catch(() => {})
  }
  const user = await live.liveAIUser(payload)
  if (user && !existingLive)
    await payload.delete({ collection: 'users', id: user.id, overrideAccess: true })
  // A connection that was here before the test keeps the edit window it had.
  else if (user && existingLive)
    await payload.update({
      collection: 'users',
      id: user.id,
      overrideAccess: true,
      data: {
        aiReadOnly: existingLive.aiReadOnly,
        aiWriteUntil: existingLive.aiWriteUntil ?? null,
      } as never,
    })
  const pg = (payload.db as unknown as { drizzle: { execute: (q: unknown) => Promise<unknown> } })
    .drizzle
  const { sql } = await import('@payloadcms/db-postgres')
  await pg.execute(sql`DELETE FROM designos_ai_changes WHERE title LIKE ${`%${stamp}%`}`)
  await payload.destroy()
})

// Cases run in order and build on each other.
let key: string
let ai: Awaited<ReturnType<typeof asAI>>
let service: { id: number }
let human: Awaited<ReturnType<typeof createLocalReq>>
let mine: Awaited<ReturnType<typeof listAIChanges>>[number] | undefined
let png: Buffer
let racer: { id: number }
const read = async () =>
  (await write(ai!, { action: 'read', collection: 'services', id: service.id })) as {
    updatedAt: string
    summary?: string
  }
const additionOf = async (docID: number) =>
  (await listAIChanges(payload, null, 20)).find(
    (c) => c.action !== 'update' && c.doc_id === String(docID),
  )!
const latest = () =>
  payload.findByID({ collection: 'services', id: racer.id, draft: true, depth: 0 })

// 1. Connecting: the owner approves a code; the key is handed over exactly once.
test('the owner approves a connection code, every administrator is emailed, and the key is handed over exactly once', async () => {
  const started = await live.startConnection(payload, 'Test tool', {
    ip: '203.0.113.7',
    userAgent: 'node',
  })
  assert.match(started.code, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/)
  // The administrator sees who asked, from where and when, and whether it replaces a connection.
  const review = await live.pendingConnection(payload, started.code.toLowerCase())
  assert.deepEqual(
    { ...review, replacesConnection: undefined },
    {
      code: started.code,
      label: 'Test tool',
      ip: '203.0.113.7',
      userAgent: 'node',
      minutesAgo: 0,
      replacesConnection: undefined,
    },
  )
  assert.equal(review!.replacesConnection, Boolean(existingLive?.enableAPIKey))
  assert.equal(
    (await live.collectConnection(payload, started.code, started.secret)).status,
    'pending',
  )
  // Every administrator is emailed when a connection is approved.
  const sent: { to?: string; subject?: string; text?: string }[] = []
  const realSend = payload.sendEmail
  const smtp = process.env.SMTP_HOST
  process.env.SMTP_HOST = 'smtp.example.test'
  payload.sendEmail = (async (message: (typeof sent)[number]) => {
    sent.push(message)
  }) as never
  try {
    await live.decideConnection(
      payload,
      started.code,
      true,
      { email: 'owner@example.test' },
      'https://site.example',
    )
  } finally {
    payload.sendEmail = realSend
    if (smtp === undefined) delete process.env.SMTP_HOST
    else process.env.SMTP_HOST = smtp
  }
  const admins = await payload.find({
    collection: 'users',
    where: { role: { equals: 'admin' } },
    depth: 0,
    limit: 100,
    overrideAccess: true,
  })
  assert.equal(sent.length, 1, 'one notification email')
  assert.deepEqual(
    sent[0].to!.split(',').sort(),
    admins.docs.map((u) => u.email).sort(),
    'it goes to every administrator',
  )
  assert.equal(sent[0].subject, 'An AI tool was connected (site.example)')
  for (const detail of ['owner@example.test', 'Test tool', '203.0.113.7', 'Disconnect'])
    assert(sent[0].text!.includes(detail), `the email names ${detail}`)
  assert.equal((await live.collectConnection(payload, started.code, 'wrong')).status, 'expired')
  const collected = await live.collectConnection(payload, started.code, started.secret)
  assert.equal(collected.status, 'approved')
  key = (collected as { key: string }).key
  assert.equal(
    (await live.collectConnection(payload, started.code, started.secret)).status,
    'expired',
    'the key is handed over once',
  )
})

test('a second request warns that it replaces the connection, and a declined one is denied', async () => {
  const declined = await live.startConnection(payload, 'Other tool')
  assert.equal(
    (await live.pendingConnection(payload, declined.code))!.replacesConnection,
    true,
    'a second request warns that it replaces the connection',
  )
  await live.decideConnection(payload, declined.code, false)
  assert.equal(
    (await live.collectConnection(payload, declined.code, declined.secret)).status,
    'denied',
  )
})

test('the key lasts 90 days; the approval and the refusal are in the audit log, and the approval is a security alert shown on Overview', async () => {
  // Both are in the audit log; the approval is a security alert, shown on Overview.
  const logged = async (action: string) =>
    (
      await payload.find({
        collection: 'audit-log',
        where: { action: { equals: action } },
        sort: '-createdAt',
        limit: 1,
        depth: 0,
        overrideAccess: true,
      })
    ).docs[0]
  // The approved key lasts 90 days (src/lib/ai-live/expiry.ts).
  const approvedKey = (await live.aiStatus(payload)).key
  assert(
    approvedKey && !approvedKey.expired && approvedKey.daysLeft === 90,
    'the key lasts 90 days',
  )
  const connected = await logged('ai-connected')
  assert(connected, 'the connection is in the audit log')
  assert.equal(connected.alert, true, 'and is a security alert')
  assert.match(
    connected.summary,
    /Connected an AI tool \(Test tool, requested from 203\.0\.113\.7\)/,
  )
  assert((await logged('ai-connection-refused'))?.summary.includes('Other tool'))
  const { recentAlerts } = await import('../src/lib/security-alerts')
  assert(
    (await recentAlerts(payload)).some((a) => a.id === connected.id),
    'administrators see it on Overview',
  )
})

test('the key signs in as the live AI account', async () => {
  ai = await asAI(key)
  assert(ai, 'the key signs in as the live AI account')
  assert.equal((ai as { role: string }).role, 'ai')
})

// 2. Off by default: reading works, writing does not.
test('AI edits are off by default: reading works, writing does not', async () => {
  service = await payload.create({
    collection: 'services',
    data: {
      title: `Service ${stamp}`,
      slug: `service-${stamp}`,
      summary: 'Before.',
      _status: 'published',
    } as never,
  })
  created.push(['services', service.id])
  assert(readOnlyAI(ai as never))
  await assert.rejects(
    write(ai!, {
      action: 'update',
      collection: 'services',
      id: service.id,
      data: { summary: 'x' },
      expectedUpdatedAt: (await read()).updatedAt,
    }),
    /switched off/,
  )
})

// 3. Allowed for a day: drafts are saved, but only from a fresh read.
test('allowed for a day, AI drafts are saved, but only from a fresh read', async () => {
  await live.setAIEditing(payload, new Date(Date.now() + 86_400_000))
  ai = await asAI(key)
  assert(!readOnlyAI(ai as never))
  await assert.rejects(
    write(ai!, {
      action: 'update',
      collection: 'services',
      id: service.id,
      data: { summary: 'x' },
    }),
    /expectedUpdatedAt/,
  )
  await assert.rejects(
    write(ai!, {
      action: 'update',
      collection: 'services',
      id: service.id,
      data: { summary: 'x' },
      expectedUpdatedAt: '2000-01-01T00:00:00.000Z',
    }),
    /changed since you read it/,
  )
  const fresh = (await read()).updatedAt
  await write(ai!, {
    action: 'update',
    collection: 'services',
    id: service.id,
    data: { title: `AI title ${stamp}`, summary: 'AI summary.' },
    expectedUpdatedAt: fresh,
  })
})

test('the AI can organise media folders, creating and renaming them', async () => {
  const folder = (await write(ai!, {
    action: 'create',
    collection: 'payload-folders',
    data: { name: `AI folder ${stamp}`, folderType: ['media'] },
  })) as { id: number; updatedAt: string }
  created.push(['payload-folders', folder.id])
  await write(ai!, {
    action: 'update',
    collection: 'payload-folders',
    id: folder.id,
    data: { name: `Renamed ${stamp}` },
    expectedUpdatedAt: folder.updatedAt,
  })
  assert.equal(
    (await payload.findByID({ collection: 'payload-folders', id: folder.id })).name,
    `Renamed ${stamp}`,
  )
})

// 4. Changes are listed, and Undo keeps the person's later edit.
test('AI changes are listed with their reason, batch and readable before and after values; a write without a reason or with a bad batch is refused', async () => {
  // A person edits the summary afterwards.
  human = await createLocalReq({ user: admin }, payload)
  await payload.update({
    collection: 'services',
    id: service.id,
    data: { summary: 'Person summary.' },
    draft: true,
    req: human,
  })
  const changes = await listAIChanges(payload, null, 20)
  mine = changes.find((c) => c.collection === 'services' && c.doc_id === String(service.id))
  assert(mine, 'the AI change is listed')
  assert.deepEqual(mine!.fields.sort(), ['summary', 'title'])
  // Each change says why, belongs to a batch, and shows readable before and after values.
  assert.equal(mine!.rationale, 'Test change.')
  assert.match(String(mine!.batch_id), /^single-/)
  assert.deepEqual(
    mine!.diff.find((c) => c.field === 'Title'),
    { field: 'Title', before: `Service ${stamp}`, after: `AI title ${stamp}` },
  )
  await assert.rejects(
    runAIRequest(
      payload,
      ai!,
      {
        action: 'update',
        collection: 'services',
        id: service.id,
        data: { summary: 'No reason given.' },
        expectedUpdatedAt: (await read()).updatedAt,
      },
      { readOnly: false, live: true },
    ),
    /need a rationale/,
  )
  await assert.rejects(
    write(ai!, {
      action: 'update',
      collection: 'services',
      id: service.id,
      data: { summary: 'Bad batch.' },
      expectedUpdatedAt: (await read()).updatedAt,
      batchId: 'not a batch!',
    }),
    /batchId must be/,
  )
})

test('Undo reverts the AI change but keeps the person’s later edit, works once, and only for a person', async () => {
  const undo = await undoAIChange(payload, admin as never, mine!.id)
  assert.deepEqual(undo, { restored: ['title'], skipped: ['summary'] })
  const after = await payload.findByID({ collection: 'services', id: service.id, draft: true })
  assert.equal(after.title, `Service ${stamp}`, 'the AI change is undone')
  assert.equal(after.summary, 'Person summary.', 'the person’s later edit is kept')
  await assert.rejects(undoAIChange(payload, admin as never, mine!.id), /already undone/)
  await assert.rejects(undoAIChange(payload, ai!, mine!.id), /Only a person/)
})

// 5. Locked fields stay locked; additions can be undone; AI never publishes.
test('locked fields stay locked for AI', async () => {
  const approvals = await createLocalReq({ user: admin, context: { policyApproval } }, payload)
  await payload.update({
    collection: 'services',
    id: service.id,
    data: { protection: { title: { state: 'locked' } } },
    req: approvals,
  })
  await assert.rejects(
    write(ai!, {
      action: 'update',
      collection: 'services',
      id: service.id,
      data: { title: 'Locked?' },
      expectedUpdatedAt: (await read()).updatedAt,
    }),
    /locked/,
  )
})

test('undoing an AI addition removes it, and only once the person confirms', async () => {
  const added = (await write(ai!, {
    action: 'create',
    collection: 'clients',
    data: { name: `AI client ${stamp}` },
  })) as { id: number }
  const addition = (await listAIChanges(payload, null, 5)).find((c) => c.action === 'create')!
  assert.equal(addition.doc_id, String(added.id))
  // Undoing an addition removes it, so it needs the person's confirmation.
  await assert.rejects(
    undoAIChange(payload, admin as never, addition.id),
    (error: { status?: number; message: string }) =>
      error.status === 428 && /Undoing this removes/.test(error.message),
  )
  assert.equal(
    (await payload.find({ collection: 'clients', where: { id: { equals: added.id } } })).totalDocs,
    1,
    'nothing is removed without confirmation',
  )
  await undoAIChange(payload, admin as never, addition.id, { confirmDelete: true })
  assert.equal(
    (await payload.find({ collection: 'clients', where: { id: { equals: added.id } } })).totalDocs,
    0,
    'undoing an addition removes it',
  )
})

test('the AI’s own later edits do not stop the undo of an addition', async () => {
  const edited = (await write(ai!, {
    action: 'create',
    collection: 'clients',
    data: { name: `AI edited ${stamp}` },
  })) as { id: number; updatedAt: string }
  await write(ai!, {
    action: 'update',
    collection: 'clients',
    id: edited.id,
    data: { name: `AI renamed ${stamp}` },
    expectedUpdatedAt: edited.updatedAt,
  })
  await undoAIChange(payload, admin as never, (await additionOf(edited.id)).id, {
    confirmDelete: true,
  })
  assert.equal(
    (await payload.find({ collection: 'clients', where: { id: { equals: edited.id } } })).totalDocs,
    0,
    'the AI’s own later edit does not stop the undo',
  )
})

test('once a person has saved an AI addition, undo refuses rather than discard their work', async () => {
  const personal = (await write(ai!, {
    action: 'create',
    collection: 'clients',
    data: { name: `AI client two ${stamp}` },
  })) as { id: number }
  created.push(['clients', personal.id])
  await payload.update({
    collection: 'clients',
    id: personal.id,
    data: { name: `Person named ${stamp}` },
    req: human,
  })
  await assert.rejects(
    undoAIChange(payload, admin as never, (await additionOf(personal.id)).id, {
      confirmDelete: true,
    }),
    /has been changed since the AI added it/,
  )
  assert.equal(
    (await payload.findByID({ collection: 'clients', id: personal.id })).name,
    `Person named ${stamp}`,
    'the person’s record is kept',
  )
})

test('an image the AI uploaded is not deleted while a page uses it, in any of the site’s languages', async () => {
  png = await sharp({
    create: { width: 8, height: 8, channels: 3, background: '#336699' },
  })
    .png()
    .toBuffer()
  const image = (await runAIRequest(
    payload,
    ai!,
    {
      action: 'upload',
      collection: 'media',
      data: { alt: `AI image ${stamp}` },
      rationale: 'Adds the image for the team page.',
    },
    {
      readOnly: readOnlyAI(ai!),
      live: true,
      upload: { data: png, name: `${stamp}.png`, mimetype: 'image/png', size: png.byteLength },
    },
  )) as { id: number }
  const languages = (await payload.findGlobal({ slug: 'site-settings', depth: 0 })).languages
  await payload.updateGlobal({
    slug: 'site-settings',
    data: { languages: ['fr'] } as never,
    req: human,
  })
  const uses = (await payload.create({
    collection: 'pages',
    data: {
      title: `Uses image ${stamp}`,
      slug: `uses-image-${stamp}`,
      summary: 'Uses an image.',
    },
    draft: true,
    req: human,
  })) as { id: number }
  created.push(['pages', uses.id])
  const withImage = (media: number | null) => ({
    root: { props: {} },
    content: media
      ? [
          {
            type: 'Media',
            props: {
              id: 'pic',
              media: { image: media, alt: '', decorative: true },
              caption: '',
              size: 'content',
            },
          },
        ]
      : [],
  })
  await payload.update({
    collection: 'pages',
    id: uses.id,
    locale: 'fr',
    data: { composition: withImage(image.id) },
    draft: true,
    req: human,
  })
  const upload = await additionOf(image.id)
  await assert.rejects(
    undoAIChange(payload, admin as never, upload.id, { confirmDelete: true }),
    new RegExp(`is still used \\(Uses image ${stamp} → Composition\\)`),
  )
  assert(await payload.findByID({ collection: 'media', id: image.id }), 'the image is kept')
  await payload.update({
    collection: 'pages',
    id: uses.id,
    locale: 'fr',
    data: { composition: withImage(null) },
    draft: true,
    req: human,
  })
  await undoAIChange(payload, admin as never, upload.id, { confirmDelete: true })
  assert.equal(
    (await payload.find({ collection: 'media', where: { id: { equals: image.id } } })).totalDocs,
    0,
    'once unused, undo removes the image',
  )
  await payload.updateGlobal({
    slug: 'site-settings',
    data: { languages: languages ?? [] } as never,
    req: human,
  })
})

test('image descriptions the AI writes are drafts until a person confirms or edits them, and an empty one is never confirmed', async () => {
  // Image descriptions the AI writes are AI drafts for a person to check; it cannot mark them as
  // a person's. A person confirms one as it is, or edits it.
  const described = (await runAIRequest(
    payload,
    ai!,
    {
      action: 'upload',
      collection: 'media',
      data: { alt: `AI described ${stamp}` },
      rationale: 'Adds a described image.',
    },
    {
      readOnly: readOnlyAI(ai!),
      live: true,
      upload: { data: png, name: `d${stamp}.png`, mimetype: 'image/png', size: png.byteLength },
    },
  )) as { id: number; updatedAt: string; altSource: string }
  created.push(['media', described.id])
  assert.equal(described.altSource, 'ai-draft', 'an AI upload’s description is an AI draft')
  const media = () => payload.findByID({ collection: 'media', id: described.id, depth: 0 })
  await write(ai!, {
    action: 'update',
    collection: 'media',
    id: described.id,
    data: { alt: `AI rewrote ${stamp}`, altSource: 'manual' },
    expectedUpdatedAt: (await media()).updatedAt,
  })
  assert.equal((await media()).altSource, 'ai-draft', 'the AI cannot mark it as a person’s')
  await payload.update({
    collection: 'media',
    id: described.id,
    data: { altSource: 'manual' },
    req: human,
  })
  assert.equal((await media()).altSource, 'manual', 'a person confirms it as it is')
  await write(ai!, {
    action: 'update',
    collection: 'media',
    id: described.id,
    data: { alt: `AI again ${stamp}` },
    expectedUpdatedAt: (await media()).updatedAt,
  })
  assert.equal((await media()).altSource, 'ai-draft', 'a new AI description needs checking again')
  await payload.update({
    collection: 'media',
    id: described.id,
    data: { alt: `Person wrote ${stamp}` },
    req: human,
  })
  assert.equal((await media()).altSource, 'manual', 'a person’s own description')
  await payload.update({ collection: 'media', id: described.id, data: { alt: '' }, req: human })
  await payload.update({
    collection: 'media',
    id: described.id,
    data: { altSource: 'manual' },
    req: human,
  })
  assert.equal((await media()).altSource, 'needs-review', 'an empty description is never confirmed')
})

test('AI never publishes', async () => {
  const state = await payload.findGlobal({ slug: 'publication', depth: 0 })
  await assert.rejects(
    changePublication(payload, ai!, 'preview', releaseID(state.previewRelease)),
    /Only a person/,
  )
  // Nor marks a record saved or published: its writes stay drafts for a person to save.
  const current = await read()
  for (const data of [
    { summary: 'Published?', _status: 'published' },
    { _status: 'draft' },
    { publishedAt: '2020-01-01T00:00:00.000Z' },
  ])
    await assert.rejects(
      write(ai!, {
        action: 'update',
        collection: 'services',
        id: service.id,
        data,
        expectedUpdatedAt: current.updatedAt,
      }),
      /saves drafts; a person saves and publishes them/,
    )
  await assert.rejects(
    write(ai!, {
      action: 'create',
      collection: 'clients',
      data: { name: `Published client ${stamp}`, _status: 'published' },
    }),
    /Leave out _status/,
  )
  const after = await read()
  assert.equal(after.updatedAt, current.updatedAt, 'nothing was written')
})

test('Undo all: a task’s writes share a batch and are undone together; a record the batch added is removed once, only after the person confirms, and only by a person', async () => {
  // A record the batch added is removed once (taking its later edits with it).
  const batch = `task-${stamp}`
  const extra = (await write(ai!, {
    action: 'create',
    collection: 'clients',
    data: { name: `Batch client ${stamp}` },
    batchId: batch,
    rationale: 'Adds the client for the task.',
  })) as { id: number; updatedAt: string }
  await write(ai!, {
    action: 'update',
    collection: 'clients',
    id: extra.id,
    data: { name: `Batch renamed ${stamp}` },
    expectedUpdatedAt: extra.updatedAt,
    batchId: batch,
  })
  const svc = await read()
  await write(ai!, {
    action: 'update',
    collection: 'services',
    id: service.id,
    data: { summary: `Batch summary ${stamp}` },
    expectedUpdatedAt: svc.updatedAt,
    batchId: batch,
  })
  const inBatch = (await listAIChanges(payload, null, 50)).filter((c) => c.batch_id === batch)
  assert.equal(inBatch.length, 3)
  assert.equal(inBatch.at(-1)!.rationale, 'Adds the client for the task.')
  const ids = inBatch.map((c) => c.id)
  const unconfirmed = await undoAIChanges(payload, admin as never, ids)
  assert.deepEqual(
    unconfirmed.map((r) => r.ok),
    [true, false, false],
    'the edit to an existing record is undone; the addition and its edit wait',
  )
  assert.match(String(unconfirmed[1].error), /Undoing this removes/)
  assert.equal((await read()).summary, svc.summary, 'the service summary is restored')
  const confirmed = await undoAIChanges(payload, admin as never, ids, { confirmDelete: true })
  assert.deepEqual(
    confirmed.map((r) => [r.ok, r.removed]),
    [
      [true, true],
      [true, true],
    ],
  )
  assert.equal(
    (await payload.find({ collection: 'clients', where: { id: { equals: extra.id } } })).totalDocs,
    0,
  )
  assert.equal(
    (await listAIChanges(payload, null, 50)).filter((c) => c.batch_id === batch && !c.undone_at)
      .length,
    0,
    'the whole batch is undone',
  )
  await assert.rejects(undoAIChanges(payload, ai!, ids), /Only a person/)
})

// Writes at the same moment.
test('of several AI writes from the same read, exactly one is saved and the rest are told the record changed', async () => {
  racer = await payload.create({
    collection: 'services',
    draft: true,
    data: { title: `Race ${stamp}`, _status: 'draft' } as never,
  })
  created.push(['services', racer.id])
  const from = String((await latest()).updatedAt)
  const together = await Promise.allSettled(
    Array.from({ length: 6 }, (_, i) =>
      write(ai!, {
        action: 'update',
        collection: 'services',
        id: racer.id,
        data: { summary: `AI ${i}` },
        expectedUpdatedAt: from,
      }),
    ),
  )
  assert.equal(together.filter((r) => r.status === 'fulfilled').length, 1, 'one write is saved')
  for (const r of together)
    if (r.status === 'rejected') assert.match(String(r.reason), /changed since you read it/)
})

test('an AI write racing a person’s save never overwrites it: whichever goes first, the person’s value remains', async () => {
  for (let round = 0; round < 12; round++) {
    const seen = String((await latest()).updatedAt)
    const person = await createLocalReq({ user: admin }, payload)
    const [, saved] = await Promise.allSettled([
      write(ai!, {
        action: 'update',
        collection: 'services',
        id: racer.id,
        data: { summary: `AI ${round}` },
        expectedUpdatedAt: seen,
      }),
      payload.update({
        collection: 'services',
        id: racer.id,
        data: { summary: `Person ${round}` },
        draft: true,
        req: person,
      }),
    ])
    assert.equal(saved.status, 'fulfilled')
    assert.equal((await latest()).summary, `Person ${round}`, 'the person’s save remains')
  }
})

// 6. Code previews stay read-only; the time limit and Disconnect end write access.
test('code previews stay read-only for AI', async () => {
  const saved = process.env.VERCEL_ENV
  process.env.VERCEL_ENV = 'preview'
  try {
    await assert.rejects(
      payload.update({
        collection: 'clients',
        id: 1,
        data: {},
        user: ai!,
        context: { aiBridge },
        overrideAccess: false,
      } as never),
      /code preview/i,
    )
  } finally {
    if (saved === undefined) delete process.env.VERCEL_ENV
    else process.env.VERCEL_ENV = saved
  }
})

test('connecting another tool stops the replaced key and switches AI edits off: a new connection starts read-only', async () => {
  // The owner allowed edits for the one it replaces, whose key stops working.
  await live.setAIEditing(payload, new Date(Date.now() + 86_400_000))
  assert(!readOnlyAI((await asAI(key)) as never))
  const another = await live.startConnection(payload, 'Second tool', {})
  await live.decideConnection(payload, another.code, true)
  const replaced = key
  key = ((await live.collectConnection(payload, another.code, another.secret)) as { key: string })
    .key
  assert.equal(await asAI(replaced), null, 'the replaced key stops working')
  assert(readOnlyAI((await asAI(key)) as never), 'a new connection starts read-only')
})

test('edits stop when the time runs out, and Disconnect revokes the key', async () => {
  await live.setAIEditing(payload, new Date(Date.now() + 86_400_000))
  await live.setAIEditing(payload, new Date(Date.now() - 1000))
  assert(readOnlyAI((await asAI(key)) as never), 'edits stop when the time runs out')
  await live.disconnectAI(payload)
  assert.equal(await asAI(key), null, 'Disconnect revokes the key')
})
