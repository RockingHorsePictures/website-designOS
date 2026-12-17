// The access matrix (docs/ROADMAP_1.0.md, Phase 10): what anonymous visitors and each role may do
// with every collection, global and access-controlled field, generated from the config and checked
// against tests/security/access-matrix.json. A change to access fails here until the snapshot is
// updated (npm run test:access -- --update) and reviewed with the change. Invariants that must hold
// whatever the snapshot says are asserted too. Disposable local database only.
import nextEnv from '@next/env'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
nextEnv.loadEnvConfig(process.cwd())
if (process.env.SITE_ENV !== 'local') throw new Error('Disposable local database only.')
const { getPayload, createLocalReq } = await import('payload')
const { default: config } = await import('../payload.config')
const payload = await getPayload({ config })

const snapshotFile = 'tests/security/access-matrix.json'
const roles = ['anonymous', 'admin', 'editor', 'contributor', 'reviewer', 'ai'] as const
type Role = (typeof roles)[number]
type Access = (args: Record<string, unknown>) => unknown
// Payload's own per-person records (document locks, admin preferences) and its migration records,
// which have no REST endpoint (and GraphQL is off): not site content.
const housekeeping = ['payload-locked-documents', 'payload-preferences', 'payload-migrations']
// What only people may set (AI_SITE_CONTRACT.md): reviews, sign-offs and what may be cited.
const humanOnly = /\.(claimsReviewed|lastReviewed|reviewedBy|citable|verification|verifiedAt)$/

const stamp = `acc${Date.now()}`
const created: number[] = []
const letters = async (
  entries: [string, Access | undefined][],
  req: Awaited<ReturnType<typeof createLocalReq>>,
) => {
  let out = ''
  for (const [letter, fn] of entries) {
    if (!fn) continue
    const result = await fn({ req })
    if (result === true) out += letter
    else if (result && typeof result === 'object') out += `${letter}*`
  }
  return out
}
type Field = {
  name?: string
  type: string
  access?: Record<string, Access | undefined>
  fields?: Field[]
  tabs?: { name?: string; fields: Field[] }[]
  blocks?: { slug: string; fields: Field[] }[]
}
function* controlled(fields: Field[], prefix: string): Generator<[string, Field]> {
  for (const field of fields) {
    const here = field.name ? `${prefix}${field.name}` : prefix.replace(/\.$/, '')
    if (field.name && Object.values(field.access ?? {}).some(Boolean)) yield [here, field]
    const inner = field.name ? `${here}.` : prefix
    if (field.fields) yield* controlled(field.fields, inner)
    for (const tab of field.tabs ?? [])
      yield* controlled(tab.fields, tab.name ? `${inner}${tab.name}.` : inner)
    for (const block of field.blocks ?? [])
      yield* controlled(block.fields, `${inner}${block.slug}.`)
  }
}

type Matrix = {
  collections: Record<string, Record<Role, string>>
  globals: Record<string, Record<Role, string>>
  fields: Record<string, Record<Role, string>>
}
const matrix: Matrix = { collections: {}, globals: {}, fields: {} }
try {
  for (const role of roles) {
    let user = null
    if (role !== 'anonymous') {
      const doc = await payload.create({
        collection: 'users',
        overrideAccess: true,
        data: {
          name: `${stamp} ${role}`,
          email: `${stamp}-${role}@example.test`,
          password: randomBytes(24).toString('base64url'),
          role,
        } as never,
      })
      created.push(doc.id as number)
      user = { ...doc, collection: 'users' }
    }
    const req = await createLocalReq({ user: user as never }, payload)
    for (const collection of payload.config.collections) {
      const a = collection.access as unknown as Record<string, Access | undefined>
      ;(matrix.collections[collection.slug] ??= {} as Record<Role, string>)[role] = await letters(
        [
          ['c', a.create],
          ['r', a.read],
          ['u', a.update],
          ['d', a.delete],
          ['v', a.readVersions],
          ['a', collection.auth ? a.admin : undefined],
          ['l', collection.auth ? a.unlock : undefined],
        ],
        req,
      )
      for (const [path, field] of controlled(collection.fields as Field[], '')) {
        const f = field.access!
        ;(matrix.fields[`${collection.slug}.${path}`] ??= {} as Record<Role, string>)[role] =
          await letters(
            [
              ['c', f.create],
              ['r', f.read],
              ['u', f.update],
            ],
            req,
          )
      }
    }
    for (const global of payload.config.globals) {
      const a = global.access as unknown as Record<string, Access | undefined>
      ;(matrix.globals[global.slug] ??= {} as Record<Role, string>)[role] = await letters(
        [
          ['r', a.read],
          ['u', a.update],
          ['v', a.readVersions],
        ],
        req,
      )
      for (const [path, field] of controlled(global.fields as Field[], '')) {
        const f = field.access!
        ;(matrix.fields[`global:${global.slug}.${path}`] ??= {} as Record<Role, string>)[role] =
          await letters(
            [
              ['c', f.create],
              ['r', f.read],
              ['u', f.update],
            ],
            req,
          )
      }
    }
  }
  const sorted = (o: Record<string, unknown>) =>
    Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b)))
  const result = {
    note: 'Generated by npm run test:access -- --update. c create, r read, u update, d delete, v read versions, a use the admin, l unlock; * only some records.',
    collections: sorted(matrix.collections),
    globals: sorted(matrix.globals),
    fields: sorted(matrix.fields),
  }
  const text = JSON.stringify(result, null, 2) + '\n'

  // Invariants, whatever the snapshot says.
  const ops = (kind: 'collections' | 'globals', role: Role) =>
    Object.entries(matrix[kind]).map(([slug, row]) => [slug, row[role]] as const)
  const content = (slug: string) => !housekeeping.includes(slug)
  for (const [slug, can] of [...ops('collections', 'anonymous'), ...ops('globals', 'anonymous')])
    assert.match(can, /^(r\*?)?$/, `anonymous visitors only ever read (${slug}: ${can})`)
  for (const [slug, can] of ops('collections', 'ai').filter(([slug]) => content(slug)))
    assert.doesNotMatch(can, /d/, `AI never deletes (${slug}: ${can})`)
  for (const slug of ['users', 'site-releases', 'audit-log', 'ai-usage', 'form-submissions'])
    assert.doesNotMatch(matrix.collections[slug].ai, /[cud]/, `AI never changes ${slug}`)
  for (const [slug, can] of ops('collections', 'reviewer').filter(([slug]) => content(slug)))
    assert.doesNotMatch(can, /[cd]/, `reviewers create and delete nothing (${slug}: ${can})`)
  for (const [slug, can] of ops('collections', 'contributor').filter(([slug]) => content(slug)))
    assert.doesNotMatch(can, /d/, `contributors delete nothing (${slug}: ${can})`)
  for (const role of roles) {
    assert.doesNotMatch(
      matrix.collections['audit-log'][role],
      /[cud]/,
      `nobody edits the audit log`,
    )
    assert.doesNotMatch(
      matrix.globals['payload-jobs-stats'][role],
      /u/,
      `nobody moves the job schedule`,
    )
    if (role !== 'admin') {
      assert.equal(
        matrix.collections['audit-log'][role],
        '',
        `only administrators read the audit log`,
      )
      assert.equal(
        matrix.globals['payload-jobs-stats'][role],
        '',
        `only administrators read the job schedule`,
      )
    }
  }
  const reviews = Object.entries(matrix.fields).filter(([path]) => humanOnly.test(path))
  for (const slug of ['pages', 'posts', 'services', 'case-studies'])
    for (const name of ['claimsReviewed', 'lastReviewed', 'reviewedBy'])
      assert.ok(matrix.fields[`${slug}.${name}`], `${slug}.${name} has its own access rule`)
  for (const name of ['citable', 'verification', 'verifiedAt'])
    assert.ok(
      matrix.fields[`approved-facts.${name}`],
      `approved-facts.${name} has its own access rule`,
    )
  for (const [path, row] of reviews) {
    assert.doesNotMatch(row.ai, /[cu]/, `AI never sets ${path}`)
    assert.doesNotMatch(row.contributor, /[cu]/, `contributors never set ${path}`)
  }

  if (process.argv.includes('--update')) {
    writeFileSync(snapshotFile, text)
    console.log(`Wrote ${snapshotFile}. Review the change to it with the change to access.`)
  } else {
    const expected = JSON.parse(readFileSync(snapshotFile, 'utf8')) as typeof result
    const changes: string[] = []
    for (const kind of ['collections', 'globals', 'fields'] as const) {
      const was = expected[kind] as Record<string, Record<string, string>>
      const now = result[kind] as Record<string, Record<string, string>>
      for (const key of new Set([...Object.keys(was), ...Object.keys(now)]))
        for (const role of roles)
          if (was[key]?.[role] !== now[key]?.[role])
            changes.push(
              `${kind} ${key} ${role}: ${JSON.stringify(was[key]?.[role] ?? null)} → ${JSON.stringify(now[key]?.[role] ?? null)}`,
            )
    }
    assert.deepEqual(
      changes,
      [],
      `Access changed. If that is intended, run npm run test:access -- --update and review ${snapshotFile}.`,
    )
    console.log(
      `✓ access matches ${snapshotFile}: ${Object.keys(result.collections).length} collections, ${Object.keys(result.globals).length} globals and ${Object.keys(result.fields).length} fields with their own rules, for anonymous visitors and ${roles.length - 1} roles`,
    )
  }
  console.log(
    '✓ visitors only read; AI never deletes or changes accounts, releases, the audit log or enquiries; reviewers create and delete nothing; contributors delete nothing; only people set reviews, sign-offs, citability and verification; only administrators read the audit log and the job schedule, which nobody changes through the API',
  )
} catch (error) {
  console.error(error)
  process.exitCode = 1
} finally {
  for (const id of created)
    await payload.delete({ collection: 'users', id, overrideAccess: true }).catch(() => undefined)
  process.exit(process.exitCode ?? 0)
}
