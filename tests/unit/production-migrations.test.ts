import { describe, expect, it } from 'vitest'
import {
  beforeProductionMigrate,
  endpointID,
  neonBackup,
  unconfirmedDestructive,
} from '../../scripts/production-migrations.mjs'

const url = 'postgresql://u:p@ep-cool-darkness-a5b6c7d8-pooler.c-5.us-east-2.aws.neon.tech/db'
const plain = { name: '20270101_000000_add', source: 'export async function up() {}' }
const destructive = {
  name: '20270102_000000_drop',
  source: "export const destructive = { reason: 'drops x' }",
}
type Call = { method: string; url: string; body?: unknown; auth?: string }
function fakeNeon(branches: { id: string; name: string; parent_id: string; created_at: string }[]) {
  const calls: Call[] = []
  const fetch = async (address: string, init: RequestInit) => {
    const headers = init.headers as Record<string, string>
    calls.push({
      method: init.method!,
      url: address.replace('https://console.neon.tech/api/v2/projects/proj-1', ''),
      body: init.body ? JSON.parse(String(init.body)) : undefined,
      auth: headers.Authorization,
    })
    const route = calls.at(-1)!.url
    const json =
      route === '/endpoints'
        ? { endpoints: [{ id: 'ep-cool-darkness-a5b6c7d8', branch_id: 'br-main' }] }
        : route === '/branches' && init.method === 'POST'
          ? {
              branch: {
                id: 'br-new',
                name: (calls.at(-1)!.body as { branch: { name: string } }).branch.name,
              },
            }
          : route === '/branches'
            ? { branches }
            : {}
    return new Response(JSON.stringify(json), { status: init.method === 'POST' ? 201 : 200 })
  }
  return { calls, fetch: fetch as unknown as typeof globalThis.fetch }
}
const backups = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    id: `br-${i}`,
    name: `designos-before-abc123${i}-2026121${i}`,
    parent_id: 'br-main',
    created_at: `2026-12-1${i}T00:00:00Z`,
  }))

describe('pre-migration Neon backup', () => {
  it('finds the endpoint behind pooled and direct hosts', () => {
    expect(endpointID(url)).toBe('ep-cool-darkness-a5b6c7d8')
    expect(endpointID(url.replace('-pooler', ''))).toBe('ep-cool-darkness-a5b6c7d8')
  })
  it('branches the database’s own branch and keeps the last 5 backups', async () => {
    const neon = fakeNeon([
      ...backups(6),
      { id: 'br-other', name: 'feature-x', parent_id: 'br-main', created_at: '2020-01-01' },
    ])
    const name = await neonBackup({
      apiKey: 'secret',
      projectId: 'proj-1',
      databaseURL: url,
      commit: 'abc1234def',
      now: new Date('2026-12-16T10:11:12Z'),
      fetch: neon.fetch,
    })
    expect(name).toBe('designos-before-abc1234-20261216-101112')
    expect(neon.calls.map((c) => `${c.method} ${c.url}`)).toEqual([
      'GET /endpoints',
      'POST /branches',
      'GET /branches',
      'DELETE /branches/br-0',
    ])
    expect(neon.calls[1].body).toEqual({ branch: { parent_id: 'br-main', name } })
    expect(neon.calls.every((c) => c.auth === 'Bearer secret')).toBe(true)
  })
  it('fails clearly when the endpoint is not in the project', async () => {
    const neon = fakeNeon([])
    await expect(
      neonBackup({
        apiKey: 'k',
        projectId: 'proj-1',
        databaseURL: url.replace('cool-darkness', 'other'),
        commit: 'abc1234',
        fetch: neon.fetch,
      }),
    ).rejects.toThrow(/Check NEON_PROJECT_ID/)
  })
})

describe('before a production deployment migrates', () => {
  const client = (applied: string[]) => ({
    query: async (sql: string) =>
      sql.includes('to_regclass')
        ? { rows: [{ t: 'payload_migrations' }] }
        : { rows: applied.map((name) => ({ name })) },
  })
  const env = {
    VERCEL_GIT_COMMIT_SHA: 'abc1234def',
    NEON_API_KEY: 'secret',
    NEON_PROJECT_ID: 'proj-1',
    DATABASE_URL: url,
  }
  const run = (
    applied: string[],
    extra: Record<string, string> = {},
    files = [plain, destructive],
  ) => {
    const neon = fakeNeon([])
    const said: string[] = []
    return beforeProductionMigrate(client(applied), {
      env: { ...env, ...extra } as never,
      files,
      fetch: neon.fetch,
      log: (line: string) => said.push(line),
    }).then((stop) => ({ stop, calls: neon.calls, said }))
  }
  it('does nothing when there is nothing to migrate, or nothing to lose', async () => {
    const { stop, calls } = await run([plain.name, destructive.name])
    expect(stop).toBeNull()
    expect(calls).toEqual([])
    // A new site's first deployment: every migration is pending, including old destructive ones.
    const fresh = await run([], { NEON_API_KEY: '' })
    expect(fresh.stop).toBeNull()
    expect(fresh.calls).toEqual([])
    expect(fresh.said).toEqual(['A new database: nothing to back up before the first migrations.'])
  })
  it('holds destructive migrations until they are named, before any backup', async () => {
    const held = await run(['20260101_000000_first'])
    expect(held.stop).toContain('DESIGNOS_CONFIRM_DESTRUCTIVE=20270102_000000_drop')
    expect(held.calls).toEqual([])
    expect(unconfirmedDestructive([destructive], 'other, 20270102_000000_drop')).toEqual([])
    const confirmed = await run(['20260101_000000_first'], {
      DESIGNOS_CONFIRM_DESTRUCTIVE: '20270102_000000_drop',
    })
    expect(confirmed.stop).toBeNull()
    expect(confirmed.said[0]).toMatch(
      /^Backed up the database to the Neon branch designos-before-abc1234-/,
    )
  })
  it('stops without the Neon settings or when the backup fails, unless skipped for this commit', async () => {
    const missing = await run([destructive.name], { NEON_API_KEY: '' })
    expect(missing.stop).toContain('Add NEON_API_KEY')
    expect(missing.stop).toContain('DESIGNOS_SKIP_BACKUP=abc1234')
    const failing = await beforeProductionMigrate(client([destructive.name]), {
      env: env as never,
      files: [plain, destructive],
      fetch: (async () => new Response('{"message":"nope"}', { status: 500 })) as never,
      log: () => {},
    })
    expect(failing).toContain(
      'could not be backed up before migrating: Neon GET /endpoints failed (500: nope)',
    )
    expect(failing).not.toContain('secret')
    const skipped = await run([destructive.name], {
      NEON_API_KEY: '',
      DESIGNOS_SKIP_BACKUP: 'abc1234',
    })
    expect(skipped.stop).toBeNull()
    const otherCommit = await run([destructive.name], {
      NEON_API_KEY: '',
      DESIGNOS_SKIP_BACKUP: 'fff9999',
    })
    expect(otherCommit.stop).toContain('Add NEON_API_KEY')
  })
})
