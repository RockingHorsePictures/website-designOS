import { execFileSync, execSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  existsSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  mkdtempSync,
  unlinkSync,
  readdirSync,
  lstatSync,
} from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { pathToFileURL } from 'node:url'
import { declaresDestructive } from '../src/lib/migration-safety.mjs'
import { summaryMarker } from '../src/lib/update-readiness.mjs'
import { readPending, settlePending, upstreamSuffix, writePending } from './update-conflicts.mjs'
import { compareVersions, githubCLI, publishPrepared, updateBranch } from './publish-update.mjs'
import { applyBoundary, readOverrides, undeclaredCustomisations } from './update-boundary.mjs'

export const hash = (bytes, name = '') =>
  createHash('sha256')
    .update(
      /\.(?:ts|tsx|js|mjs|cjs|json|md|css|html|yml|yaml|svg|txt)$/.test(name) ||
        /(?:^|\/)(?:\.(?:gitignore|vercelignore|prettierignore|env\.example|npmrc)|LICENSE)$/.test(
          name,
        )
        ? bytes.toString('utf8').replaceAll('\r\n', '\n')
        : bytes,
    )
    .digest('hex')
const textFile = (name) =>
  /\.(?:ts|tsx|js|mjs|cjs|json|md|css|html|yml|yaml|svg|txt)$/.test(name) ||
  /(?:^|\/)(?:\.(?:gitignore|vercelignore|prettierignore|env\.example|npmrc)|LICENSE)$/.test(name)
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const plain = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v)
const sorted = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b)))

// package.json merged entry by entry: the site's own scripts and packages stay, upstream
// additions and upgrades apply, and only an entry both sides changed differently is a conflict.
export function mergePackageJson(base, current, next) {
  const merged = JSON.parse(JSON.stringify(current))
  const conflicts = []
  for (const key of new Set([...Object.keys(base), ...Object.keys(next)])) {
    const [b, n, c] = [base[key], next[key], current[key]]
    if (same(b, n)) continue
    if ((plain(b) || plain(n)) && (plain(c) || c === undefined)) {
      const map = { ...(c || {}) }
      for (const k of new Set([...Object.keys(b || {}), ...Object.keys(n || {})])) {
        const [bv, nv, cv] = [b?.[k], n?.[k], c?.[k]]
        if (same(bv, nv)) continue
        if (same(cv, bv) || same(cv, nv)) {
          if (nv === undefined) delete map[k]
          else map[k] = nv
        } else conflicts.push(`${key}.${k}`)
      }
      merged[key] = /dependencies$/i.test(key) ? sorted(map) : map
    } else if (key === 'version' || same(c, b)) merged[key] = n
    else if (!same(c, n)) conflicts.push(key)
  }
  return { merged, conflicts }
}

// A three-way text merge (git merge-file). Clean only when no edits overlap.
export function mergeText(base, current, next) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'designos-merge-'))
  const file = (name, text) => {
    const p = path.join(dir, name)
    writeFileSync(p, text.replace(/\r\n/g, '\n'))
    return p
  }
  const result = spawnSync(
    'git',
    ['merge-file', '-p', file('site', current), file('base', base), file('next', next)],
    { encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 },
  )
  return { text: result.stdout, clean: result.status === 0 }
}

// Database schema snapshots (src/migrations/*.json): the next migration a site generates is diffed
// against the newest one. A release's snapshot only knows Design OS's own tables, so when a site has
// its own migrations, the release's change (base → next) is applied to the site's latest snapshot.
export function mergeSnapshot(base, site, next) {
  const merge = (b, c, n) => {
    if (same(b, n)) return c
    if (plain(b) && plain(n) && plain(c)) {
      const out = { ...c }
      for (const k of new Set([...Object.keys(b), ...Object.keys(n)])) {
        if (!(k in n)) delete out[k]
        else if (!(k in b) || !(k in c)) out[k] = n[k]
        else out[k] = merge(b[k], c[k], n[k])
      }
      return out
    }
    return n
  }
  return { ...merge(base, site, next), id: next.id, prevId: next.prevId }
}
// A release's new snapshots, merged in order onto the site's newest one. Payload diffs the next
// migration a site generates against the newest snapshot by name, so the site's own snapshots that
// sort after the release's also get the release's change (base → its last snapshot); they keep
// their own ids. Returns { [path]: snapshot } for every file to write.
export function mergeSnapshots(base, siteSnapshots, releaseSnapshots) {
  const byName = (a, b) => a.name.localeCompare(b.name)
  const site = [...siteSnapshots].sort(byName)
  const release = [...releaseSnapshots].sort(byName)
  const out = {}
  let from = base
  let onto = site.at(-1)?.json
  for (const snapshot of release) {
    const result = mergeSnapshot(from, onto, snapshot.json)
    out[snapshot.name] = result
    from = snapshot.json
    onto = result
  }
  for (const own of site.filter((s) => release.length && s.name > release[0].name))
    out[own.name] = {
      ...mergeSnapshot(base, own.json, from),
      id: own.json.id,
      prevId: own.json.prevId,
    }
  return out
}
// Generated from the site's own code, so they are regenerated rather than merged as text.
export const generatedFiles = ['src/payload-types.ts', 'src/app/(payload)/admin/importMap.js']
// Installs the updated dependencies, then regenerates the generated files without any database:
// the placeholder address is never reachable.
// Commands the updater runs on the site's code never reach a database: the address is unreachable.
const offlineEnv = () => ({
  ...process.env,
  DATABASE_URL: 'postgres://designos-update:unused@127.0.0.1:1/none',
  DATABASE_URL_UNPOOLED: '',
  PAYLOAD_SECRET: 'designos-update-placeholder-secret-never-stored-anywhere',
  DATABASE_ENV: 'local',
  SITE_ENV: 'local',
  VERCEL_ENV: '',
})
export function regenerateGeneratedFiles(root) {
  const env = offlineEnv()
  // Fixed command strings: npm is a .cmd script on Windows, which needs a shell.
  const run = (command) => execSync(command, { cwd: root, env, stdio: 'pipe', input: '' })
  run('npm ci --ignore-scripts --no-audit --no-fund')
  run('npm run generate:types')
  run('npm run generate:importmap')
}
// GitHub doesn't run a repository's own CI on pull requests the Actions token opens, so update
// pull requests are checked here, on the updated code, and the results go in the pull request.
// (Their code Preview checks the site's stored content: scripts/check-content.ts.)
export const updateChecks = [
  ['Dependencies install', 'npm ci --ignore-scripts --no-audit --no-fund'],
  ['Types check', 'npm run typecheck'],
  ['Unit tests', 'npm test'],
]
export function runUpdateChecks(root) {
  const results = []
  for (const [name, command] of updateChecks) {
    // After a failure the rest can't say anything useful.
    if (results.some((r) => !r.ok)) {
      results.push({ name, command, ok: null })
      continue
    }
    try {
      execSync(command, {
        cwd: root,
        // Plain output: it is shown in the pull request, where colour codes are noise.
        env: { ...offlineEnv(), NO_COLOR: '1', FORCE_COLOR: '0' },
        stdio: 'pipe',
        input: '',
        maxBuffer: 64 * 1024 * 1024,
      })
      results.push({ name, command, ok: true })
    } catch (error) {
      const output = `${error.stdout || ''}${error.stderr || ''}`.trim().split('\n')
      results.push({
        name,
        command,
        ok: false,
        detail: output
          .slice(-30)
          .map((l) => l.slice(0, 300))
          .join('\n'),
      })
    }
  }
  return results
}
// Terminal colour and style codes, which some tools print even when told not to.
const ansi = /\u001b\[[0-9;]*[A-Za-z]/g
export function checksSection(results, runURL) {
  if (!results) return []
  const mark = (ok) => (ok ? '✅' : ok === false ? '❌' : '⏭️ not run')
  return [
    '',
    '### Checks on this update',
    ...results.map(
      (r) =>
        `- ${mark(r.ok)} ${r.name} (\`${r.command}\`)${
          r.ok === false
            ? `\n\n  <details><summary>Output (last lines)</summary>\n\n  \`\`\`\n${r.detail
                .replace(ansi, '')
                .split('\n')
                .map((line) => `  ${line}`)
                .join('\n')}\n  \`\`\`\n  </details>\n`
            : ''
        }`,
    ),
    '- The code Preview also checks that every page and reusable block, and your current Live and Preview, still fit the updated sections. Its deployment fails if anything would not show as saved.',
    ...(runURL ? [`- Full log: ${runURL}`] : []),
  ]
}
// src/migrations/index.ts lists every migration in order; it is rebuilt from the files present, so
// a site's own migrations and a release's new ones never conflict.
export function migrationIndex(names) {
  const sorted = [...names].sort()
  return `${sorted.map((n) => `import * as migration_${n} from './${n}'`).join('\n')}

export const migrations = [
${sorted
  .map(
    (n) =>
      `  {\n    up: migration_${n}.up,\n    down: migration_${n}.down,\n    name: '${n}',\n  },`,
  )
  .join('\n')}
]
`
}
const migrationDir = 'src/migrations'
const migrationNames = (dir) =>
  existsSync(path.join(dir, migrationDir))
    ? readdirSync(path.join(dir, migrationDir))
        .filter((f) => /^\d{8}_\d{6}_.+\.ts$/.test(f))
        .map((f) => f.replace(/\.ts$/, ''))
    : []

export function planUpgrade(baseline, current, next) {
  const changes = []
  const conflicts = []
  for (const name of new Set([...Object.keys(baseline), ...Object.keys(next)])) {
    if (next[name] === baseline[name]) continue
    if (current[name] !== baseline[name] && current[name] !== next[name]) conflicts.push(name)
    else if (current[name] !== next[name])
      changes.push({ path: name, action: next[name] === undefined ? 'remove' : 'write' })
  }
  return { changes, conflicts }
}
function safePath(root, name) {
  if (
    name
      .split(/[\\/]/)
      .some((part) =>
        ['..', '.git', '.env', '.designos', 'media', 'font-files', 'node_modules'].includes(part),
      ) ||
    path.isAbsolute(name)
  )
    throw new Error('Unsafe managed path')
  const resolved = path.resolve(root, name)
  if (!resolved.startsWith(root + path.sep)) throw new Error('Path leaves the site directory')
  let cursor = root
  for (const part of path.relative(root, resolved).split(path.sep)) {
    cursor = path.join(cursor, part)
    if (existsSync(cursor) && lstatSync(cursor).isSymbolicLink())
      throw new Error('Managed paths must not traverse symlinks.')
  }
  return resolved
}
const UPSTREAM = 'https://github.com/RockingHorsePictures/website-designOS.git'
const git = (root, ...argv) =>
  execFileSync('git', argv, { cwd: root, encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 })
export const hashAlgorithm = 'sha256-lf-text-v1'
const api = 'https://api.github.com/repos/RockingHorsePictures/website-designOS'
// Authenticated when a token is available (the workflow's read-only token), which avoids the
// anonymous rate limit shared by every site on a runner.
async function github(route) {
  const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN
  const res = await fetch(`${api}${route}`, {
    headers: {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'designos-updater',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(`GitHub answered ${res.status} for ${route.split('?')[0]}`)
  return body
}
async function latestTag() {
  const body = await github('/releases/latest').catch(() => ({}))
  if (!body.tag_name) throw new Error('Could not find the latest Design OS release.')
  return body.tag_name
}
// The commit a release tag must point at: one on Design OS's main branch, as GitHub reports it.
export async function githubReleaseCommit(tag) {
  const { sha } = await github(`/commits/${encodeURIComponent(tag)}`)
  const { status } = await github(`/compare/${sha}...main`)
  if (!['identical', 'ahead'].includes(status))
    throw new Error(`${tag} is not a commit on Design OS's main branch, so it was not installed.`)
  return sha
}
// Files and hashes of an upstream release. Installer sites received the exported starter;
// Deploy Button sites are a copy of the whole repository, so they compare against the raw tree.
function releaseFilesFrom(tag, temp, raw, upstream = UPSTREAM, verified = {}) {
  const source = path.join(temp, `source-${tag}`)
  if (!existsSync(source))
    execFileSync('git', ['clone', '--depth', '1', '--branch', tag, upstream, source], {
      stdio: 'pipe',
    })
  // Every release used is the commit its tag pointed at when checked (githubReleaseCommit).
  if (verified[tag] && git(source, 'rev-parse', 'HEAD').trim() !== verified[tag])
    throw new Error(`The downloaded ${tag} does not match its release commit, so it was not used.`)
  if (raw) {
    const files = {}
    for (const name of git(source, 'ls-files', '-z').split('\0').filter(Boolean)) {
      try {
        safePath(source, name)
      } catch {
        continue
      }
      files[name] = hash(readFileSync(path.join(source, name)), name)
    }
    const { version } = JSON.parse(readFileSync(path.join(source, 'designos-release.json'), 'utf8'))
    return { root: source, installation: { version, files } }
  }
  const out = path.join(temp, `export-${tag}`)
  execFileSync(process.execPath, [path.join(source, 'scripts/export-starter.mjs'), out], {
    stdio: 'pipe',
  })
  return {
    root: out,
    installation: JSON.parse(readFileSync(path.join(out, 'designos-installation.json'), 'utf8')),
  }
}
// GitHub Actions tokens may not change workflow files, so PR mode leaves them for a person. The
// rest of .github (Design OS's own repository settings, such as Dependabot) is handled the same
// way, as publish-update.mjs refuses any change there: a site only hears about files it has.
const isWorkflow = (name) => name.startsWith('.github/')
// Migrations the update adds that declare themselves destructive (src/lib/migration-safety.mjs).
export function destructiveMigrations(existing, nextRoot) {
  return migrationNames(nextRoot)
    .filter((name) => !existing.includes(name))
    .filter((name) =>
      declaresDestructive(readFileSync(path.join(nextRoot, migrationDir, `${name}.ts`), 'utf8')),
    )
    .sort()
}
function pullRequestBody(from, to, plan, manual = [], destructive = [], checks = null) {
  return [
    `Design OS **${to}** is available (this site is on ${from}).`,
    '',
    'Vercel builds a Preview of this pull request against a separate database branch. Check the Preview, then **merge** to update the live site; the database is migrated during the production deployment.',
    '',
    'Before migrating, the production deployment backs the database up to a Neon branch (`designos-before-…`, the last 5 are kept). It needs `NEON_API_KEY` and `NEON_PROJECT_ID` in Vercel → Settings → Environment Variables (Production); without them the deployment stops and the live site stays as it is.',
    '',
    ...(destructive.length
      ? [
          `> [!WARNING]\n> This update includes ${destructive.length === 1 ? 'a migration' : 'migrations'} that remove${destructive.length === 1 ? 's' : ''} or change${destructive.length === 1 ? 's' : ''} stored data: ${destructive.map((d) => `\`${d}\``).join(', ')}. The production deployment stops before migrating until you confirm. After merging, check the backup branch exists in Neon, then add \`DESIGNOS_CONFIRM_DESTRUCTIVE=${destructive.join(',')}\` to the Production environment in Vercel and redeploy. Remove it afterwards.`,
          '',
        ]
      : []),
    `- ${plan.changes.length} file(s) updated without touching your customisations.`,
    ...(plan.merged?.length
      ? [
          `- ${plan.merged.length} customised file(s) merged automatically, keeping your changes: ${plan.merged.map((m) => `\`${m}\``).join(', ')}${plan.merged.includes('package-lock.json') || plan.merged.includes('package.json') ? ' (the lock file is regenerated to match)' : ''}.`,
        ]
      : []),
    plan.conflicts.length
      ? `- ⚠️ ${plan.conflicts.length} file(s) were customised on this site **and** changed upstream. Your version is kept; the new upstream version is saved beside it as \`<file>.designos-upstream\`. Ask Claude Code to "merge the Design OS update conflicts", or merge them by hand, then delete the \`.designos-upstream\` files. **Until then the tests fail and your live site is not updated** (it keeps running as it is), and the next update offers these changes again:\n${plan.conflicts.map((c) => `  - \`${c}\``).join('\n')}`
      : '- No conflicts.',
    ...(manual.length
      ? [
          `- GitHub does not let automated updates change workflow files. Copy these from the release by hand:\n${manual.map((c) => `  - \`${c.path}\``).join('\n')}`,
        ]
      : []),
    ...(plan.review?.length
      ? [
          `- ${plan.review.length} file(s) this site owns or removed (\`designos-overrides.json\`) changed in this release. They were left as they are; compare them with the release by hand:\n${plan.review.map((r) => `  - \`${r.path}\` (${r.kind}: ${r.reason})`).join('\n')}`,
        ]
      : []),
    ...(plan.undeclared?.length
      ? [
          `- This site changed ${plan.undeclared.length} Design OS file(s) outside the places sites customise (\`customisationRoots\` in \`designos-release.json\`, and \`src/site/\`). Future updates may conflict with them. Move each change into \`src/site/\`, or declare the file in \`designos-overrides.json\` with a reason (docs/SECTIONS.md, "Where site code lives"):\n${plan.undeclared.map((name) => `  - \`${name}\``).join('\n')}`,
        ]
      : []),
    ...(plan.payload
      ? [
          `- This update upgrades Payload (${plan.payload.from} → ${plan.payload.to}), and this site has its own migrations. The new Payload may expect more of your own tables, such as an index. After merging, run \`npm run migrate\` then \`npm run check:schema\` against a copy of your database. If it lists changes to your own tables, create a migration for them (\`npm run payload -- migrate:create <name>\`).`,
        ]
      : []),
    ...checksSection(
      checks,
      process.env.GITHUB_RUN_ID &&
        `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}`,
    ),
    '',
    `Release notes: https://github.com/RockingHorsePictures/website-designOS/releases/tag/${to}`,
    '',
    // Read by Overview's Update button and the install job (src/lib/update-readiness.mjs).
    summaryMarker({
      version: 1,
      tag: to,
      conflicts: plan.conflicts.length,
      checksFailed: (checks || []).filter((c) => c.ok === false).length,
      destructive,
      workflowChanges: manual.length,
    }),
  ].join('\n')
}

// Modes: plan (default), --apply (a local branch), --pr (commit, push and open a pull request) and
// --prepare <folder> (the workflow's read-only job: write the change as a patch for
// scripts/publish-update.mjs). options.upstream, options.releaseCommit and options.github exist
// for tests (installer/test).
export async function upgrade(args = process.argv.slice(2), root = process.cwd(), options = {}) {
  // Run by an earlier release's updater, which already checked and downloaded this release.
  const delegated = process.env.DESIGNOS_UPDATE_DELEGATED === '1'
  const upstream =
    options.upstream || (delegated && process.env.DESIGNOS_UPDATE_UPSTREAM) || UPSTREAM
  const releaseCommit = options.releaseCommit || githubReleaseCommit
  const verified = {}
  const releaseFiles = (tag, temp, raw) => releaseFilesFrom(tag, temp, raw, upstream, verified)
  const prepareIndex = args.indexOf('--prepare')
  const prepareDir = prepareIndex >= 0 ? args[prepareIndex + 1] : null
  if (prepareIndex >= 0 && !prepareDir) throw new Error('--prepare needs a folder for the update.')
  let tag = args.find(
    (arg, i) => !arg.startsWith('--') && (prepareIndex < 0 || i !== prepareIndex + 1),
  )
  if (tag === 'latest' || !tag) tag = await latestTag()
  if (!/^v\d+\.\d+\.\d+(?:-[a-z0-9.]+)?$/.test(tag || ''))
    throw new Error(
      'Choose a release: npm run upgrade -- latest | vX.Y.Z [--apply | --pr | --prepare <folder>]',
    )
  const prepare = Boolean(prepareDir)
  // Prepared updates become pull requests, so they follow the same rules.
  const pr = args.includes('--pr') || prepare
  if (git(root, 'status', '--porcelain').trim())
    throw new Error('Commit or stash local changes before preparing an upgrade.')
  const temp =
    (delegated && process.env.DESIGNOS_UPDATE_TEMP) ||
    mkdtempSync(path.join(os.tmpdir(), 'designos-upgrade-'))
  const installationPath = path.join(root, 'designos-installation.json')
  const release = JSON.parse(readFileSync(path.join(root, 'designos-release.json'), 'utf8'))
  // Sites made with the guided installer record their baseline; Deploy Button sites start from
  // the published release matching their version.
  const deployButton = !existsSync(installationPath)
  if (compareVersions(tag, `v${release.version}`) <= 0) {
    console.log(
      compareVersions(tag, `v${release.version}`) === 0
        ? `Already on ${tag}. Nothing to do.`
        : `This site is on v${release.version}, which is newer than ${tag}. Updates never go back to an older release.`,
    )
    return { changes: [], conflicts: [] }
  }
  // Releases are checked by commit before any of their files are used.
  verified[`v${release.version}`] = await releaseCommit(`v${release.version}`)
  verified[tag] = await releaseCommit(tag)
  const installation = deployButton
    ? releaseFiles(`v${release.version}`, temp, true).installation
    : JSON.parse(readFileSync(installationPath, 'utf8'))
  // File hashes are only comparable when both sides use the algorithm this updater knows.
  if (!deployButton && installation.hashAlgorithm !== hashAlgorithm)
    throw new Error(
      `designos-installation.json uses the file hash "${installation.hashAlgorithm}", which this updater doesn't know (it uses "${hashAlgorithm}"). No files were changed.`,
    )
  if (`v${installation.version}` !== `v${release.version}`)
    throw new Error(
      `designos-installation.json (v${installation.version}) and designos-release.json (v${release.version}) disagree about this site's version. No files were changed.`,
    )
  const next = releaseFiles(tag, temp, deployButton)
  // The release's own updater does the rest, so its merge rules and fixes apply to the update that
  // installs them. It runs from the checked download, with the same flags. Updaters older than
  // this hand-over (before 1.0) don't know its flags: they would plan, change nothing and exit
  // as if all was well, so this updater applies those releases itself.
  const targetUpdater = path.join(temp, `source-${tag}`, 'scripts', 'upgrade.mjs')
  const handsOver =
    existsSync(targetUpdater) &&
    readFileSync(targetUpdater, 'utf8').includes('DESIGNOS_UPDATE_DELEGATED')
  if (!delegated && options.delegate !== false && existsSync(targetUpdater) && !handsOver)
    console.log(`${tag}'s updater predates hand-over, so this updater applies ${tag}.`)
  if (!delegated && options.delegate !== false && handsOver) {
    const childArgs = [
      tag,
      ...args.filter((arg) => arg.startsWith('--')),
      ...(prepare ? [path.resolve(root, prepareDir)] : []),
    ]
    // --prepare's folder follows the flag.
    if (prepare) childArgs.splice(childArgs.indexOf('--prepare') + 1, 0, childArgs.pop())
    const result = spawnSync(process.execPath, [targetUpdater, ...childArgs], {
      cwd: root,
      stdio: 'inherit',
      env: {
        ...process.env,
        DESIGNOS_UPDATE_DELEGATED: '1',
        DESIGNOS_UPDATE_TEMP: temp,
        ...(options.upstream ? { DESIGNOS_UPDATE_UPSTREAM: options.upstream } : {}),
      },
    })
    if (result.status !== 0) throw new Error(`The ${tag} updater stopped (exit ${result.status}).`)
    return { delegated: true, changes: [], conflicts: [] }
  }
  if (!deployButton && next.installation.hashAlgorithm !== hashAlgorithm)
    throw new Error(`${tag} uses a file hash this updater doesn't know. No files were changed.`)
  const nextRoot = next.root
  const nextInstallation = next.installation
  const pending = readPending(root)
  const current = {}
  for (const name of new Set([
    ...Object.keys(installation.files),
    ...Object.keys(nextInstallation.files),
    ...pending.map((entry) => entry.path),
  ])) {
    const filename = safePath(root, name)
    if (existsSync(filename)) current[name] = hash(readFileSync(filename), name)
  }
  // Changes from earlier updates that still need a person keep their old baseline, so they are
  // offered again rather than lost (scripts/update-conflicts.mjs).
  const { baseline, unresolved } = settlePending(pending, installation.files, root, current)
  const planned = planUpgrade(baseline, current, nextInstallation.files)
  // The core/site boundary (scripts/update-boundary.mjs): src/site, product-only files and the
  // site's declared overrides are left alone; customisations outside the roots are reported.
  const overrides = readOverrides(root)
  const { review, ...plan } = applyBoundary(planned, current, overrides)
  const roots =
    JSON.parse(readFileSync(path.join(nextRoot, 'designos-release.json'), 'utf8'))
      .customisationRoots || []
  plan.review = review
  plan.undeclared = undeclaredCustomisations(baseline, current, roots, overrides)
  const destructive = destructiveMigrations(migrationNames(root), nextRoot)
  // Update pull requests cannot change workflow files. Sites made with the Deploy Button only
  // have the updates workflow (added from the Overview); workflows a site doesn't have are not
  // its concern, and changes to ones it has are listed for a person to copy.
  const workflowPlan = { changes: [], conflicts: [] }
  const used = (name) => current[name] !== undefined
  // Workflows (and other .github files) a site doesn't have are not its concern.
  plan.changes = plan.changes.filter((c) => !isWorkflow(c.path) || used(c.path))
  plan.conflicts = plan.conflicts.filter((c) => !isWorkflow(c) || used(c))
  if (pr) {
    workflowPlan.changes = plan.changes.filter((c) => isWorkflow(c.path))
    workflowPlan.changes.push(
      ...plan.conflicts.filter((c) => isWorkflow(c)).map((c) => ({ path: c, action: 'write' })),
    )
    plan.changes = plan.changes.filter((c) => !isWorkflow(c.path))
    plan.conflicts = plan.conflicts.filter((c) => !isWorkflow(c))
  }
  // Resolve what can be merged safely: package.json entry by entry, the lock file by
  // regenerating it, and other text files where the site's and upstream's edits don't overlap.
  const merged = {}
  let regenerateLock = false
  let baseRootCache
  const baseRootOf = () => {
    if (baseRootCache !== undefined) return baseRootCache
    try {
      baseRootCache = deployButton
        ? releaseFiles(`v${release.version}`, temp, true).root
        : releaseFiles(`v${installation.version}`, temp).root
    } catch {
      baseRootCache = null
    }
    return baseRootCache
  }
  // The migration list is rebuilt after the files are in place.
  const indexPath = `${migrationDir}/index.ts`
  const rebuildIndex =
    plan.conflicts.includes(indexPath) || plan.changes.some((c) => c.path === indexPath)
  plan.conflicts = plan.conflicts.filter((c) => c !== indexPath)
  plan.changes = plan.changes.filter((c) => c.path !== indexPath)
  // A release's new schema snapshots, merged onto the site's own when it has its own migrations.
  const releaseMigrations = new Set(
    Object.keys(nextInstallation.files).filter((f) => f.startsWith(`${migrationDir}/`)),
  )
  const ownMigrations = migrationNames(root).filter(
    (n) =>
      !releaseMigrations.has(`${migrationDir}/${n}.ts`) &&
      !installation.files[`${migrationDir}/${n}.ts`],
  )
  // A new Payload can expect more of a site's own tables than its own migrations made (an index,
  // say), which only the site's database shows: the pull request asks for the check.
  const payloadVersion = (dir) =>
    JSON.parse(readFileSync(path.join(dir, 'package.json'), 'utf8')).dependencies?.payload ?? null
  if (
    existsSync(path.join(root, 'package.json')) &&
    existsSync(path.join(nextRoot, 'package.json'))
  ) {
    const payload = { from: payloadVersion(root), to: payloadVersion(nextRoot) }
    if (ownMigrations.length && payload.from && payload.to && payload.from !== payload.to)
      plan.payload = payload
  }
  const newSnapshots = plan.changes
    .filter((c) => c.action === 'write' && /^src\/migrations\/\d{8}_\d{6}_.+\.json$/.test(c.path))
    .filter((c) => !installation.files[c.path])
    .map((c) => c.path)
    .sort()
  if (ownMigrations.length && newSnapshots.length) {
    const baseRoot = baseRootOf()
    const snapshotsIn = (dir) =>
      migrationNames(dir)
        .filter((n) => existsSync(path.join(dir, migrationDir, `${n}.json`)))
        .map((n) => ({
          name: `${migrationDir}/${n}.json`,
          json: JSON.parse(readFileSync(path.join(dir, migrationDir, `${n}.json`), 'utf8')),
        }))
    const base = baseRoot
      ? snapshotsIn(baseRoot)
          .sort((a, b) => a.name.localeCompare(b.name))
          .at(-1)
      : null
    const site = snapshotsIn(root)
    if (base && site.length) {
      const release = newSnapshots.map((name) => ({
        name,
        json: JSON.parse(readFileSync(safePath(nextRoot, name), 'utf8')),
      }))
      for (const [name, snapshot] of Object.entries(mergeSnapshots(base.json, site, release))) {
        merged[name] = JSON.stringify(snapshot, null, 2) + '\n'
        plan.changes = plan.changes.filter((c) => c.path !== name)
      }
    }
  }
  const regenerate = []
  if (plan.conflicts.length) {
    const baseRoot = baseRootOf()
    const read = (dir, name) => {
      const p = dir && path.join(dir, name)
      return p && existsSync(p) ? readFileSync(p, 'utf8') : null
    }
    for (const name of [...plan.conflicts]) {
      // Not merged since an earlier update: its baseline is from an older release than baseRoot.
      if (unresolved.includes(name)) continue
      const base = read(baseRoot, name)
      const mine = read(root, name)
      const theirs = read(nextRoot, name)
      if (base === null || mine === null || theirs === null) continue
      let resolved = null
      if (generatedFiles.includes(name)) {
        // The release's version for now; regenerated from the site's code once applied.
        resolved = theirs
        regenerate.push(name)
      } else if (name === 'package.json') {
        const result = mergePackageJson(JSON.parse(base), JSON.parse(mine), JSON.parse(theirs))
        if (!result.conflicts.length) resolved = JSON.stringify(result.merged, null, 2) + '\n'
      } else if (name === 'package-lock.json') {
        regenerateLock = true
        resolved = mine
      } else if (textFile(name)) {
        const result = mergeText(base, mine, theirs)
        if (result.clean) resolved = result.text
      }
      if (resolved !== null) {
        merged[name] = resolved
        plan.conflicts = plan.conflicts.filter((c) => c !== name)
      }
    }
    // A merged package.json needs a matching lock file.
    if (
      merged['package.json'] &&
      !regenerateLock &&
      existsSync(path.join(root, 'package-lock.json'))
    )
      regenerateLock = true
  }
  if (rebuildIndex) merged[indexPath] = '(rebuilt)'
  plan.merged = Object.keys(merged)
  mkdirSync(path.join(root, '.designos'), { recursive: true })
  writeFileSync(
    path.join(root, '.designos/upgrade-review.json'),
    JSON.stringify({ from: installation.version, to: tag, ...plan }, null, 2),
  )
  if (plan.conflicts.length && !pr)
    throw new Error(
      `Upgrade stopped: ${plan.conflicts.length} customised files also changed upstream. Review .designos/upgrade-review.json; no website files were changed. (--pr keeps both versions for review.)`,
    )
  if (!args.includes('--apply') && !pr) {
    console.log(
      `Plan ready: ${plan.changes.length} changes, no conflicts. Review .designos/upgrade-review.json. Run again with --apply to prepare an upgrade branch.`,
    )
    return plan
  }
  const manual = workflowPlan.changes
  let checks = null
  const describe = () => ({
    tag,
    title: `Update Design OS to ${tag}${plan.conflicts.length || checks?.some((c) => c.ok === false) ? ' (needs review)' : ''}`,
    body: pullRequestBody(installation.version, tag, plan, manual, destructive, checks),
  })
  let request = describe()
  const github = options.github || githubCLI
  const outDir = prepare ? path.resolve(root, prepareDir) : null
  const branch = pr ? updateBranch(tag) : `upgrade/design-os-${tag}`
  // Pushed by an earlier run: only make sure its pull request is open.
  if (pr && git(root, 'ls-remote', '--heads', 'origin', branch).trim()) {
    if (prepare) {
      mkdirSync(outDir, { recursive: true })
      writeFileSync(path.join(outDir, 'pr.json'), JSON.stringify(request, null, 2))
    } else publishPrepared(root, request, github)
    return plan
  }
  if (!prepare) git(root, 'switch', '-c', branch)
  for (const change of plan.changes) {
    const destination = safePath(root, change.path)
    if (change.action === 'remove') unlinkSync(destination)
    else {
      mkdirSync(path.dirname(destination), { recursive: true })
      writeFileSync(destination, readFileSync(safePath(nextRoot, change.path)))
    }
  }
  const siteVersions = Object.fromEntries(
    regenerate.map((name) => [name, readFileSync(safePath(root, name))]),
  )
  for (const [name, text] of Object.entries(merged))
    if (name !== indexPath) writeFileSync(safePath(root, name), text)
  if (rebuildIndex) writeFileSync(safePath(root, indexPath), migrationIndex(migrationNames(root)))
  // A fixed command string: npm is a .cmd script on Windows, which needs a shell.
  if (regenerateLock)
    execSync('npm install --package-lock-only --ignore-scripts --no-audit --no-fund', {
      cwd: root,
      stdio: 'pipe',
    })
  if (regenerate.length) {
    try {
      ;(options.regenerate || regenerateGeneratedFiles)(root)
      console.log(`Regenerated ${regenerate.join(' and ')} from this site's code.`)
    } catch (error) {
      // Left for a person: the site's version stays, the release's goes beside it.
      console.log(
        `Could not regenerate ${regenerate.join(', ')} (${String(error.message).split('\n')[0]}).`,
      )
      for (const name of regenerate) {
        writeFileSync(safePath(root, name), siteVersions[name])
        plan.conflicts.push(name)
        plan.merged = plan.merged.filter((m) => m !== name)
      }
      request = describe()
    }
  }
  for (const conflict of plan.conflicts) {
    const upstream = safePath(nextRoot, conflict)
    const copy = `${safePath(root, conflict)}${upstreamSuffix}`
    if (existsSync(upstream)) writeFileSync(copy, readFileSync(upstream))
    // An update that removes a file the site changed: an empty copy marks it for review.
    else writeFileSync(copy, '')
  }
  writePending(root, [
    ...plan.conflicts.map((name) => ({
      path: name,
      release: tag,
      base: baseline[name] ?? null,
      upstream: nextInstallation.files[name] ?? null,
    })),
    ...manual.map((change) => ({
      path: change.path,
      release: tag,
      base: baseline[change.path] ?? null,
      upstream: nextInstallation.files[change.path] ?? null,
      workflow: true,
    })),
  ])
  // Deploy Button sites track their version in designos-release.json (updated with the files).
  if (!deployButton)
    writeFileSync(
      installationPath,
      JSON.stringify(
        { ...nextInstallation, installedAt: installation.installedAt || new Date().toISOString() },
        null,
        2,
      ) + '\n',
    )
  // The update is recorded before the checks run, so nothing they leave behind is included.
  if (prepare) {
    // For the workflow's publish job, which applies this without running any release code.
    mkdirSync(outDir, { recursive: true })
    git(root, 'add', '-A')
    writeFileSync(
      path.join(outDir, 'update.patch'),
      execFileSync('git', ['diff', '--cached', '--binary'], {
        cwd: root,
        maxBuffer: 512 * 1024 * 1024,
      }),
    )
    checks = (options.runChecks || runUpdateChecks)(root)
    request = describe()
    writeFileSync(path.join(outDir, 'pr.json'), JSON.stringify(request, null, 2))
    console.log(`Prepared the update to ${tag} (${plan.changes.length} file changes).`)
    return plan
  }
  if (!pr) {
    console.log(
      `Prepared ${branch}. Nothing has been deployed or migrated. Install dependencies, run checks against a disposable database, review a code Preview, back up Production, and apply reviewed migrations before releasing. Your previous branch remains available.`,
    )
    return plan
  }
  git(root, 'add', '-A')
  git(root, 'commit', '-m', `Update Design OS to ${tag}`)
  checks = (options.runChecks || runUpdateChecks)(root)
  publishPrepared(root, describe(), github, { commit: false })
  return plan
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  upgrade().catch((error) => {
    console.error(error.message)
    process.exit(1)
  })
