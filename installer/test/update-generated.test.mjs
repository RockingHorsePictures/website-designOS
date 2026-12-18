// Schema snapshots and generated files in updates.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { mergeSnapshots, upgrade } from '../../scripts/upgrade.mjs'
import { conflictsFile } from '../../scripts/update-conflicts.mjs'
import { testOptions } from './helpers.mjs'

test('a site snapshot that sorts after the release’s also gets the release’s change', () => {
  const base = { id: 'b', prevId: '0', tables: { users: { columns: { email: {} } } }, enums: {} }
  const siteEarly = {
    id: 's1',
    prevId: 'b',
    tables: { users: { columns: { email: {} } }, awards: { columns: { title: {} } } },
    enums: {},
  }
  // The site generated a migration after the release's (its timestamp sorts later).
  const siteLate = {
    id: 's2',
    prevId: 's1',
    tables: {
      users: { columns: { email: {} } },
      awards: { columns: { title: {}, year: {} } },
    },
    enums: {},
  }
  const release = {
    id: 'r',
    prevId: 'b',
    tables: { users: { columns: { email: {}, api_key: {} } } },
    enums: { users_ai_connection: ['live'] },
  }
  const out = mergeSnapshots(
    base,
    [
      { name: 'src/migrations/20270102_000000_awards.json', json: siteEarly },
      { name: 'src/migrations/20270301_000000_award_year.json', json: siteLate },
    ],
    [{ name: 'src/migrations/20270201_000000_api_keys.json', json: release }],
  )
  assert.deepEqual(Object.keys(out).sort(), [
    'src/migrations/20270201_000000_api_keys.json',
    'src/migrations/20270301_000000_award_year.json',
  ])
  const late = out['src/migrations/20270301_000000_award_year.json']
  assert.deepEqual(Object.keys(late.tables.users.columns).sort(), ['api_key', 'email'])
  assert.deepEqual(Object.keys(late.tables.awards.columns).sort(), ['title', 'year'])
  assert.deepEqual(late.enums, { users_ai_connection: ['live'] })
  assert.equal(late.id, 's2')
  assert.equal(late.prevId, 's1')
  const merged = out['src/migrations/20270201_000000_api_keys.json']
  assert.deepEqual(Object.keys(merged.tables).sort(), ['awards', 'users'])
  assert.equal(merged.id, 'r')
})

const git = (cwd, ...args) => execFileSync('git', args, { cwd, stdio: 'pipe' }).toString()
const identity = (cwd) => {
  git(cwd, 'config', 'user.name', 'Design OS test')
  git(cwd, 'config', 'user.email', 'test@example.test')
}
const read = (dir, name) => readFileSync(path.join(dir, name), 'utf8').replace(/\r\n/g, '\n')
const types = 'src/payload-types.ts'
function setup() {
  const temp = mkdtempSync(path.join(os.tmpdir(), 'designos-generated-'))
  const upstream = path.join(temp, 'upstream')
  git(temp, 'init', '-q', '-b', 'main', upstream)
  identity(upstream)
  mkdirSync(path.join(upstream, 'src'))
  const release = (version, typesText) => {
    writeFileSync(path.join(upstream, 'designos-release.json'), JSON.stringify({ version }) + '\n')
    writeFileSync(path.join(upstream, types), typesText)
    git(upstream, 'add', '-A')
    git(upstream, 'commit', '-q', '-m', version)
    git(upstream, 'tag', `v${version}`)
  }
  release('1.0.0', 'export interface Config {\n  users: User\n}\n')
  release('2.0.0', 'export interface Config {\n  users: User\n  apiKeys: ApiKey\n}\n')
  const remote = path.join(temp, 'remote.git')
  git(temp, 'init', '-q', '--bare', '-b', 'main', remote)
  const site = path.join(temp, 'site')
  git(temp, 'clone', '-q', '-c', 'core.autocrlf=false', '--branch', 'v1.0.0', upstream, site)
  identity(site)
  git(site, 'switch', '-q', '-c', 'main')
  git(site, 'remote', 'set-url', 'origin', remote)
  // The site added its own collection, so its generated types differ from the release's.
  writeFileSync(
    path.join(site, types),
    'export interface Config {\n  users: User\n  awards: Award\n}\n',
  )
  git(site, 'commit', '-q', '-am', 'Awards collection')
  return { temp, upstream, site }
}
const quietly = async (run) => {
  const log = console.log
  console.log = () => {}
  try {
    return await run()
  } finally {
    console.log = log
  }
}

test('generated files are regenerated from the site’s code, not merged as text', async () => {
  const { temp, upstream, site } = setup()
  try {
    const seen = []
    const options = {
      ...testOptions(upstream),
      regenerate: (root) => {
        seen.push(read(root, types))
        writeFileSync(
          path.join(root, types),
          'export interface Config {\n  users: User\n  apiKeys: ApiKey\n  awards: Award\n}\n',
        )
      },
    }
    const plan = await quietly(() => upgrade(['v2.0.0', '--pr'], site, options))
    assert.deepEqual(plan.conflicts, [])
    // Regeneration ran over the release's version, and its result is what is committed.
    assert.match(seen[0], /apiKeys: ApiKey\n\}/)
    assert.match(read(site, types), /apiKeys: ApiKey\n {2}awards: Award/)
    assert.equal(existsSync(path.join(site, `${types}.designos-upstream`)), false)
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
})

test('if regeneration fails, the generated file is left for a person', async () => {
  const { temp, upstream, site } = setup()
  try {
    const options = {
      ...testOptions(upstream),
      regenerate: () => {
        throw new Error('payload generate:types failed')
      },
    }
    const plan = await quietly(() => upgrade(['v2.0.0', '--pr'], site, options))
    assert.deepEqual(plan.conflicts, [types])
    assert.match(read(site, types), /awards: Award/)
    assert.match(read(site, `${types}.designos-upstream`), /apiKeys: ApiKey/)
    const pending = JSON.parse(read(site, conflictsFile)).pendingConflicts
    assert.deepEqual(
      pending.map((p) => p.path),
      [types],
    )
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
})

test('an update keeps a site’s later schema snapshot current (end to end)', async () => {
  const temp = mkdtempSync(path.join(os.tmpdir(), 'designos-snapshots-'))
  try {
    const upstream = path.join(temp, 'upstream')
    git(temp, 'init', '-q', '-b', 'main', upstream)
    identity(upstream)
    mkdirSync(path.join(upstream, 'src', 'migrations'), { recursive: true })
    const snapshot = (id, prevId, tables) =>
      JSON.stringify({ id, prevId, tables, enums: {} }, null, 2) + '\n'
    const put = (dir, name, text) => writeFileSync(path.join(dir, 'src', 'migrations', name), text)
    const release = (version) => {
      writeFileSync(
        path.join(upstream, 'designos-release.json'),
        JSON.stringify({ version }) + '\n',
      )
      git(upstream, 'add', '-A')
      git(upstream, 'commit', '-q', '-m', version)
      git(upstream, 'tag', `v${version}`)
    }
    put(upstream, '20260101_000000_initial.ts', 'export async function up() {}\n')
    put(
      upstream,
      '20260101_000000_initial.json',
      snapshot('a', '0', { users: { columns: { email: {} } } }),
    )
    release('1.0.0')
    put(upstream, '20270201_000000_api_keys.ts', 'export async function up() {}\n')
    put(
      upstream,
      '20270201_000000_api_keys.json',
      snapshot('b', 'a', { users: { columns: { email: {}, api_key: {} } } }),
    )
    release('2.0.0')

    const remote = path.join(temp, 'remote.git')
    git(temp, 'init', '-q', '--bare', '-b', 'main', remote)
    const site = path.join(temp, 'site')
    git(temp, 'clone', '-q', '-c', 'core.autocrlf=false', '--branch', 'v1.0.0', upstream, site)
    identity(site)
    git(site, 'switch', '-q', '-c', 'main')
    git(site, 'remote', 'set-url', 'origin', remote)
    // The site's own migration, generated after the release's timestamp.
    put(site, '20270301_000000_awards.ts', 'export async function up() {}\n')
    put(
      site,
      '20270301_000000_awards.json',
      snapshot('s', 'a', { users: { columns: { email: {} } }, awards: { columns: { title: {} } } }),
    )
    git(site, 'add', '-A')
    git(site, 'commit', '-q', '-m', 'Awards')

    await quietly(() => upgrade(['v2.0.0', '--pr'], site, testOptions(upstream)))
    const latest = JSON.parse(read(site, 'src/migrations/20270301_000000_awards.json'))
    assert.deepEqual(Object.keys(latest.tables).sort(), ['awards', 'users'])
    assert.deepEqual(Object.keys(latest.tables.users.columns).sort(), ['api_key', 'email'])
    assert.equal(latest.id, 's')
    const releases = JSON.parse(read(site, 'src/migrations/20270201_000000_api_keys.json'))
    assert.deepEqual(Object.keys(releases.tables).sort(), ['awards', 'users'])
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
})

test('an update that upgrades Payload asks a site with its own migrations to check its schema', async () => {
  for (const [next, expected] of [
    ['3.96.0', true],
    ['3.89.0', false],
  ]) {
    const temp = mkdtempSync(path.join(os.tmpdir(), 'designos-payload-'))
    try {
      const upstream = path.join(temp, 'upstream')
      git(temp, 'init', '-q', '-b', 'main', upstream)
      identity(upstream)
      mkdirSync(path.join(upstream, 'src', 'migrations'), { recursive: true })
      const release = (version, payload, note) => {
        writeFileSync(
          path.join(upstream, 'designos-release.json'),
          JSON.stringify({ version }) + '\n',
        )
        writeFileSync(
          path.join(upstream, 'package.json'),
          JSON.stringify({ name: 'site', dependencies: { payload } }, null, 2) + '\n',
        )
        writeFileSync(path.join(upstream, 'notes.md'), `${note}\n`)
        git(upstream, 'add', '-A')
        git(upstream, 'commit', '-q', '-m', version)
        git(upstream, 'tag', `v${version}`)
      }
      writeFileSync(
        path.join(upstream, 'src', 'migrations', '20260101_000000_initial.ts'),
        'export async function up() {}\n',
      )
      release('1.0.0', '3.89.0', 'one')
      release('2.0.0', next, 'two')

      const remote = path.join(temp, 'remote.git')
      git(temp, 'init', '-q', '--bare', '-b', 'main', remote)
      const site = path.join(temp, 'site')
      git(temp, 'clone', '-q', '-c', 'core.autocrlf=false', '--branch', 'v1.0.0', upstream, site)
      identity(site)
      git(site, 'switch', '-q', '-c', 'main')
      git(site, 'remote', 'set-url', 'origin', remote)
      writeFileSync(
        path.join(site, 'src', 'migrations', '20270301_000000_awards.ts'),
        'export async function up() {}\n',
      )
      git(site, 'add', '-A')
      git(site, 'commit', '-q', '-m', 'Awards')

      const options = testOptions(upstream)
      await quietly(() => upgrade(['v2.0.0', '--pr'], site, options))
      const body = options.github.calls.created[0].body
      assert.equal(body.includes('npm run check:schema'), expected, next)
      if (expected) assert.match(body, /upgrades Payload \(3\.89\.0 → 3\.96\.0\)/)
    } finally {
      rmSync(temp, { recursive: true, force: true })
    }
  }
})
