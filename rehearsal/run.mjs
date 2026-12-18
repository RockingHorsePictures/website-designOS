// Upgrade rehearsal (rehearsal/README.md): a website made from an earlier release, with bespoke
// code and content, is updated to this commit by this commit's updater, then installed, migrated,
// built, served and checked.
//
//   node rehearsal/run.mjs <from-tag> --work <new folder> --database <postgres URL without a name>
//
// Only for the Design OS repository and its CI (product-only): it needs the release tags.
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { applyCoreFixture } from './fixture.mjs'
import { compareContent } from './compare.mjs'

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const option = (name) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 ? args[i + 1] : undefined
}
const from = args.find((arg, i) => !arg.startsWith('--') && !args[i - 1]?.startsWith('--'))
const databaseBase = option('database')
if (!/^v\d+\.\d+\.\d+$/.test(from || '') || !option('work') || !databaseBase)
  throw new Error(
    'Usage: node rehearsal/run.mjs vX.Y.Z --work <new folder> --database <postgres URL without a name>',
  )
const work = path.resolve(option('work'))
const port = Number(option('port') || 3010)
const upstream = path.join(work, 'upstream')
const site = path.join(work, 'site')
// The fixture's own tables (rehearsal/fixture.mjs): its collection is `awards`.
const siteTables = /"awards(_[a-z_]+)?"/
const database = `${databaseBase.replace(/\/$/, '')}/designos_rehearsal_${from.replace(/\W/g, '_')}`

const log = (message) => console.log(`\n▶ ${message}`)
const git = (cwd, ...rest) =>
  execFileSync('git', rest, { cwd, stdio: 'pipe', maxBuffer: 50 * 1024 * 1024 }).toString()
const identity = (cwd) => {
  git(cwd, 'config', 'user.name', 'Design OS rehearsal')
  git(cwd, 'config', 'user.email', 'rehearsal@example.test')
  git(cwd, 'config', 'core.autocrlf', 'false')
}
const commit = (message) => {
  git(site, 'add', '-A')
  git(site, 'commit', '-q', '-m', message)
}
// What every site command gets: a disposable local database and CI's test-only values.
const env = {
  ...process.env,
  DATABASE_URL: database,
  DATABASE_ENV: 'local',
  SITE_ENV: 'local',
  DB_PUSH: 'false',
  AI_ENABLED: 'false',
  PAYLOAD_SECRET: 'ci-only-random-test-secret-not-for-any-real-environment',
  NEXT_PUBLIC_SERVER_URL: `http://localhost:${port}`,
  TEST_BASE_URL: `http://localhost:${port}`,
  SEED_EMAIL: 'editor@example.test',
  SEED_PASSWORD: 'ci-only-example-password-not-for-production',
  SEED_TOTP_SECRET: 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP',
  // Cloudflare's always-passing test key, as in CI.
  TURNSTILE_SITE_KEY: '1x00000000000000000000AA',
  NEXT_TELEMETRY_DISABLED: '1',
}
// npm is a .cmd script on Windows, which needs a shell; every command here is a fixed string.
const run = (command) => {
  console.log(`  $ ${command}`)
  execFileSync(command, { cwd: site, env, stdio: 'inherit', shell: true })
}

// The release this commit would be: one minor step up from its own version, as a pre-release.
function targetTag() {
  const { version } = JSON.parse(readFileSync(path.join(repo, 'designos-release.json'), 'utf8'))
  const [major, minor] = version.split('.').map(Number)
  return `v${major}.${minor + 1}.0-rehearsal.0`
}

function createUpstream(tag) {
  log(`Upstream: this commit, released as ${tag}`)
  git(work, 'clone', '-q', '--no-local', repo, upstream)
  identity(upstream)
  git(upstream, 'checkout', '-q', '--detach', git(repo, 'rev-parse', 'HEAD').trim())
  execFileSync(process.execPath, ['scripts/version.mjs', 'set', tag.slice(1)], {
    cwd: upstream,
    stdio: 'pipe',
  })
  git(upstream, 'commit', '-q', '-am', `Rehearsal release ${tag}`)
  git(upstream, 'tag', tag)
}

function recreateDatabase() {
  const url = new URL(database)
  const name = url.pathname.slice(1)
  url.pathname = '/postgres'
  execFileSync(
    process.execPath,
    [
      '-e',
      `const { Client } = require('pg')
       const c = new Client({ connectionString: process.argv[1] })
       c.connect()
         .then(() => c.query('DROP DATABASE IF EXISTS "${name}" WITH (FORCE)'))
         .then(() => c.query('CREATE DATABASE "${name}"'))
         .then(() => c.end())
         .catch((e) => { console.error(e); process.exit(1) })`,
      url.toString(),
    ],
    { cwd: repo, stdio: 'inherit' },
  )
}

// A site as the guided installer makes it: the release's exported starter, in its own repository,
// then built on the way its developer would have then.
function createSite() {
  log(`Site: made from ${from}`)
  const source = path.join(work, `source-${from}`)
  git(work, 'clone', '-q', '--branch', from, upstream, source)
  execFileSync(process.execPath, [path.join(source, 'scripts/export-starter.mjs'), site], {
    stdio: 'pipe',
  })
  git(work, 'init', '-q', '-b', 'main', site)
  identity(site)
  commit(`Website made from Design OS ${from}`)
  recreateDatabase()
  run('npm ci --no-audit --no-fund')
  log('Fixture: an Awards collection and section in Design OS’s files, and its migration')
  applyCoreFixture(site)
  // As its developer would after adding a collection: the types, then the migration.
  run('npm run generate:types')
  run('npx payload migrate:create awards')
  commit('Awards: a bespoke collection and section')
  log('Content: migrate, seed, add the fixture content and publish it')
  run('npm run migrate')
  run('npm run seed')
  run('npx tsx .rehearsal/content.ts')
  run(`npx tsx .rehearsal/dump.ts ${path.join(work, 'before.json')}`)
  // The update needs a clean working tree, as on a real site.
  const changed = git(site, 'status', '--porcelain')
  if (changed.trim())
    throw new Error(`The release changed its own files while running:\n${changed}`)
}

async function update(tag) {
  log(`Update to ${tag} with this commit's updater`)
  const { upgrade } = await import(pathToFileURL(path.join(repo, 'scripts/upgrade.mjs')).href)
  const { testOptions } = await import(
    pathToFileURL(path.join(repo, 'installer/test/helpers.mjs')).href
  )
  // A conflict stops --apply before any file changes (the upgrade throws).
  await upgrade([tag, '--apply'], site, { ...testOptions(upstream), delegate: false })
  commit(`Update Design OS to ${tag}`)
}

async function serve(check) {
  const server = spawn(`npm start -- -p ${port}`, { cwd: site, env, shell: true, stdio: 'inherit' })
  try {
    const deadline = Date.now() + 120_000
    for (;;) {
      try {
        if ((await fetch(`http://localhost:${port}/admin/login`)).ok) break
      } catch {}
      if (Date.now() > deadline) throw new Error('The updated site did not start in 2 minutes.')
      await new Promise((resolve) => setTimeout(resolve, 1000))
    }
    await check()
  } finally {
    // npm start's children survive killing npm on Windows: stop the whole tree.
    if (process.platform === 'win32')
      execFileSync('taskkill', ['/pid', String(server.pid), '/t', '/f'], { stdio: 'ignore' })
    else server.kill('SIGTERM')
  }
}

async function verify() {
  log('Updated site: install, migrate, check the schema, build')
  run('npm ci --no-audit --no-fund')
  run('npm run migrate')
  // Design OS's own tables must match its snapshots. The site's own may need a migration of their
  // own after a Payload upgrade (an index Payload now adds, say): its developer makes that one.
  const existing = new Set(readdirSync(path.join(site, 'src/migrations')))
  run('npx payload migrate:create site_after_update --skip-empty')
  const made = readdirSync(path.join(site, 'src/migrations')).find(
    (name) => !existing.has(name) && name.endsWith('.ts'),
  )
  if (made) {
    const sql = readFileSync(path.join(site, 'src/migrations', made), 'utf8')
    // The statements of up(): the first sql`…` block.
    const up = sql.slice(sql.indexOf('sql`') + 4, sql.indexOf('`', sql.indexOf('sql`') + 4))
    const statements = up
      .split(';')
      .map((line) => line.trim())
      .filter(Boolean)
    const foreign = statements.filter((line) => !siteTables.test(line))
    if (foreign.length)
      throw new Error(
        `Design OS's schema and its snapshots disagree after the update:\n${foreign.join(';\n')}`,
      )
    console.log(
      `  Notice: the site's own tables needed a migration after the update (${made}):\n${statements.join(';\n')}`,
    )
    run('npm run migrate')
    commit('A migration for the site’s own tables after the update')
  }
  run('npm run check:schema')
  run('npm run build')

  log('Content: compare every record and global with before the update')
  run(`npx tsx .rehearsal/dump.ts ${path.join(work, 'after.json')}`)
  const before = JSON.parse(readFileSync(path.join(work, 'before.json'), 'utf8'))
  const after = JSON.parse(readFileSync(path.join(work, 'after.json'), 'utf8'))
  const differences = compareContent(before, after)
  if (differences.length)
    throw new Error(`Content changed in the update:\n  ${differences.join('\n  ')}`)

  // The tests' account, as its owner would after an update: older releases seeded it before every
  // account needed two-step sign-in. This seed only adds what the account lacks, after the compare.
  run('npm run seed')

  log('Serve: the Live page from the old release, then the contract tests')
  await serve(async () => {
    const response = await fetch(`http://localhost:${port}/rehearsal`)
    const html = await response.text()
    if (response.status !== 200 || !html.includes('data-rehearsal="awards"'))
      throw new Error(`The Live page published by ${from} did not render (${response.status}).`)
    run('npx playwright test tests/contract --workers=1')
  })
}

if (existsSync(work)) throw new Error(`${work} already exists: choose a new folder.`)
mkdirSync(work, { recursive: true })
const tag = targetTag()
createUpstream(tag)
createSite()
await update(tag)
await verify()
log(`Rehearsal from ${from} to ${tag} passed.`)
writeFileSync(path.join(work, 'passed'), `${from} → ${tag}\n`)
process.exit(0)
