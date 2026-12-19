// End to end: the updates workflow's two jobs, release checks and running the release's own
// updater, against local git releases.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { upgrade } from '../../scripts/upgrade.mjs'
import {
  compareVersions,
  publishUpdate,
  supersededPullRequests,
} from '../../scripts/publish-update.mjs'
import { fakeGitHub, testOptions } from './helpers.mjs'
import { updateSummary } from '../../src/lib/update-readiness.mjs'

const git = (cwd, ...args) => execFileSync('git', args, { cwd, stdio: 'pipe' }).toString()
const identity = (cwd) => {
  git(cwd, 'config', 'user.name', 'Design OS test')
  git(cwd, 'config', 'user.email', 'test@example.test')
  git(cwd, 'config', 'core.autocrlf', 'false')
}
const read = (dir, name) => readFileSync(path.join(dir, name), 'utf8').replace(/\r\n/g, '\n')
const quietly = async (run) => {
  const log = console.log
  console.log = () => {}
  try {
    return await run()
  } finally {
    console.log = log
  }
}

function setup() {
  const temp = mkdtempSync(path.join(os.tmpdir(), 'designos-workflow-'))
  const upstream = path.join(temp, 'upstream')
  git(temp, 'init', '-q', '-b', 'main', upstream)
  identity(upstream)
  const release = (version, files) => {
    writeFileSync(path.join(upstream, 'designos-release.json'), JSON.stringify({ version }) + '\n')
    for (const [name, text] of Object.entries(files)) writeFileSync(path.join(upstream, name), text)
    git(upstream, 'add', '-A')
    git(upstream, 'commit', '-q', '-m', version)
    git(upstream, 'tag', `v${version}`)
  }
  release('1.0.0', { 'notes.md': 'one\n' })
  release('2.0.0', { 'notes.md': 'two\n', 'added.md': 'new in 2\n' })
  const remote = path.join(temp, 'remote.git')
  git(temp, 'init', '-q', '--bare', '-b', 'main', remote)
  const site = path.join(temp, 'site')
  git(temp, 'clone', '-q', '-c', 'core.autocrlf=false', '--branch', 'v1.0.0', upstream, site)
  identity(site)
  git(site, 'switch', '-q', '-c', 'main')
  git(site, 'remote', 'set-url', 'origin', remote)
  git(site, 'push', '-q', 'origin', 'main')
  return { temp, upstream, remote, site, release }
}
const fresh = (temp, remote, name) => {
  const dir = path.join(temp, name)
  git(temp, 'clone', '-q', '-c', 'core.autocrlf=false', remote, dir)
  identity(dir)
  return dir
}

test('versions order releases and pre-releases; only older update PRs are superseded', () => {
  assert(compareVersions('v1.10.0', 'v1.9.9') > 0)
  assert(compareVersions('v2.0.0-rc.2', 'v2.0.0') < 0)
  assert(compareVersions('v2.0.0-rc.10', 'v2.0.0-rc.9') > 0)
  assert.equal(compareVersions('1.2.3', 'v1.2.3'), 0)
  assert.deepEqual(
    supersededPullRequests(
      [
        { number: 1, headRefName: 'designos/update-v1.5.0' },
        { number: 2, headRefName: 'designos/update-v2.0.0' },
        { number: 3, headRefName: 'designos/update-v3.0.0' },
        { number: 4, headRefName: 'feature/designos/update-v0.1.0' },
        { number: 5, headRefName: 'designos/update-latest' },
      ],
      'v2.0.0',
    ).map((pr) => pr.number),
    [1],
  )
})

test('the read-only job prepares a patch; the publish job opens the PR and closes older ones', async () => {
  const { temp, upstream, remote, site } = setup()
  try {
    const out = path.join(temp, 'prepared')
    const plan = await quietly(() =>
      upgrade(['v2.0.0', '--prepare', out], site, testOptions(upstream)),
    )
    assert.equal(plan.changes.length, 3)
    const request = JSON.parse(readFileSync(path.join(out, 'pr.json'), 'utf8'))
    assert.equal(request.tag, 'v2.0.0')
    assert.match(read(out, 'update.patch'), /new in 2/)
    assert.match(request.body, /### Checks on this update\n- ✅ Unit tests \(`npm test`\)/)
    assert.doesNotMatch(read(out, 'update.patch'), /Checks on this update/)
    // Nothing was pushed by the prepare step.
    assert.equal(git(site, 'ls-remote', '--heads', 'origin').includes('designos/update'), false)

    const publisher = fresh(temp, remote, 'publisher')
    const github = fakeGitHub([
      { number: 7, headRefName: 'designos/update-v1.5.0' },
      { number: 8, headRefName: 'my-feature' },
    ])
    await quietly(() => publishUpdate(publisher, out, github))
    assert.deepEqual(
      github.calls.created.map((pr) => [pr.branch, pr.title]),
      [['designos/update-v2.0.0', 'Update Design OS to v2.0.0']],
    )
    assert.deepEqual(
      github.calls.closed.map((c) => c.number),
      [7],
    )
    const check = fresh(temp, remote, 'check')
    git(check, 'switch', '-q', 'designos/update-v2.0.0')
    assert.equal(read(check, 'added.md'), 'new in 2\n')
    assert.equal(JSON.parse(read(check, 'designos-release.json')).version, '2.0.0')
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
})

test('a pull request that cannot be opened fails loudly, and a rerun opens it', async () => {
  const { temp, upstream, site } = setup()
  try {
    const refusing = {
      ...fakeGitHub(),
      create: () => {
        throw Object.assign(new Error('x'), {
          stderr: 'GitHub Actions is not permitted to create pull requests',
        })
      },
    }
    await assert.rejects(
      quietly(() => upgrade(['v2.0.0', '--pr'], site, testOptions(upstream, refusing))),
      /could not be opened \(GitHub Actions is not permitted to create pull requests\)\. In GitHub → Settings → Actions/,
    )
    // The branch was pushed; the next run only opens the pull request.
    git(site, 'switch', '-q', 'main')
    const github = fakeGitHub()
    await quietly(() => upgrade(['v2.0.0', '--pr'], site, testOptions(upstream, github)))
    assert.equal(github.calls.created.length, 1)
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
})

test('updates refuse downgrades, unknown hashes and releases that do not match their commit', async () => {
  const { temp, upstream, site } = setup()
  try {
    const said = []
    const log = console.log
    console.log = (line) => said.push(line)
    try {
      writeFileSync(path.join(site, 'designos-release.json'), JSON.stringify({ version: '3.0.0' }))
      git(site, 'commit', '-q', '-am', 'Pretend to be newer')
      const plan = await upgrade(['v2.0.0', '--pr'], site, testOptions(upstream))
      assert.deepEqual(plan.changes, [])
      assert.match(said.at(-1), /newer than v2\.0\.0\. Updates never go back/)
    } finally {
      console.log = log
    }
    git(site, 'reset', '-q', '--hard', 'HEAD~1')

    writeFileSync(
      path.join(site, 'designos-installation.json'),
      JSON.stringify({ version: '1.0.0', hashAlgorithm: 'md5', files: {} }),
    )
    git(site, 'add', '-A')
    git(site, 'commit', '-q', '-m', 'Old manifest')
    await assert.rejects(
      upgrade(['v2.0.0', '--pr'], site, testOptions(upstream)),
      /uses the file hash "md5", which this updater doesn't know/,
    )
    git(site, 'reset', '-q', '--hard', 'HEAD~1')

    const tampered = {
      ...testOptions(upstream),
      releaseCommit: async (tag) =>
        tag === 'v2.0.0' ? '0'.repeat(40) : git(upstream, 'rev-parse', `${tag}^{commit}`).trim(),
    }
    await assert.rejects(
      upgrade(['v2.0.0', '--pr'], site, tampered),
      /downloaded v2\.0\.0 does not match its release commit/,
    )
    assert.equal(git(site, 'status', '--porcelain'), '')
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
})

test('the release’s own updater runs the update, from the checked download', async () => {
  const { temp, upstream, site, release } = setup()
  try {
    execFileSync('git', ['-C', upstream, 'rm', '-q', '--cached', '--ignore-unmatch', 'x'])
    const updater = `import { writeFileSync } from 'node:fs'
writeFileSync('delegated.json', JSON.stringify({ argv: process.argv.slice(2), delegated: process.env.DESIGNOS_UPDATE_DELEGATED, temp: process.env.DESIGNOS_UPDATE_TEMP, from: import.meta.url }))
`
    execFileSync('git', ['-C', upstream, 'checkout', '-q', 'main'])
    const { mkdirSync } = await import('node:fs')
    mkdirSync(path.join(upstream, 'scripts'), { recursive: true })
    writeFileSync(path.join(upstream, 'scripts', 'upgrade.mjs'), updater)
    release('3.0.0', {})
    const out = path.join(temp, 'prepared')
    const result = await upgrade(['v3.0.0', '--prepare', out], site, testOptions(upstream))
    assert.equal(result.delegated, true)
    const marker = JSON.parse(readFileSync(path.join(site, 'delegated.json'), 'utf8'))
    assert.equal(marker.argv[0], 'v3.0.0')
    assert.equal(marker.argv[1], '--prepare')
    assert.equal(path.resolve(marker.argv[2]), path.resolve(out))
    assert.equal(marker.delegated, '1')
    assert.match(decodeURIComponent(marker.from), /source-v3\.0\.0\/scripts\/upgrade\.mjs$/)
    assert(existsSync(path.join(marker.temp, 'source-v3.0.0')))
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
})

test('a release whose updater predates hand-over is applied by this updater', async () => {
  const { temp, upstream, site, release } = setup()
  try {
    // A pre-1.0 updater: it knows nothing of --prepare, so running it would do nothing and exit 0.
    mkdirSync(path.join(upstream, 'scripts'), { recursive: true })
    writeFileSync(
      path.join(upstream, 'scripts', 'upgrade.mjs'),
      `import { writeFileSync } from 'node:fs'\nwriteFileSync('old-updater-ran.json', '{}')\n`,
    )
    release('3.0.0', { 'notes.md': 'three\n' })
    const out = path.join(temp, 'prepared')
    const result = await quietly(() =>
      upgrade(['v3.0.0', '--prepare', out], site, testOptions(upstream)),
    )
    assert.notEqual(result.delegated, true)
    assert(!existsSync(path.join(site, 'old-updater-ran.json')))
    assert(existsSync(path.join(out, 'pr.json')), 'the prepared update is ready to publish')
    assert(result.changes.some((change) => change.path === 'notes.md'))
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
})

test('failed checks mark the pull request for review and show their output', async () => {
  const { temp, upstream, site } = setup()
  try {
    const github = fakeGitHub()
    const ran = []
    const options = {
      ...testOptions(upstream, github),
      runChecks: (root) => {
        // The update is already committed when the checks run.
        ran.push(git(root, 'log', '-1', '--format=%s').trim())
        writeFileSync(path.join(root, 'check-output.txt'), 'left behind by a check')
        return [
          { name: 'Dependencies install', command: 'npm ci', ok: true },
          {
            name: 'Types check',
            command: 'npm run typecheck',
            ok: false,
            detail:
              "\u001b[31msrc/x.ts(1,1): error TS2322: Type 'string' is not assignable\u001b[39m",
          },
          { name: 'Unit tests', command: 'npm test', ok: null },
        ]
      },
    }
    await quietly(() => upgrade(['v2.0.0', '--pr'], site, options))
    assert.deepEqual(ran, ['Update Design OS to v2.0.0'])
    const [pr] = github.calls.created
    assert.equal(pr.title, 'Update Design OS to v2.0.0 (needs review)')
    assert.match(pr.body, /❌ Types check \(`npm run typecheck`\)/)
    assert.match(pr.body, /error TS2322/)
    assert.doesNotMatch(pr.body, /\u001b/, 'no terminal colour codes')
    assert.match(pr.body, /⏭️ not run Unit tests/)
    // Overview's Update button and the install job read the same result from the body.
    assert.deepEqual(
      updateSummary({ title: pr.title, body: pr.body, head: { ref: pr.branch, sha: '' } }),
      {
        version: 1,
        tag: 'v2.0.0',
        conflicts: 0,
        checksFailed: 1,
        destructive: [],
        workflowChanges: 0,
      },
    )
    // Files the checks leave behind are not part of the update.
    assert.equal(
      git(site, 'show', '--name-only', '--format=', 'HEAD').includes('check-output.txt'),
      false,
    )
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
})

test('files under .github that a site does not have never block its update', async () => {
  const { temp, upstream, remote, site, release } = setup()
  try {
    // Design OS's own repository settings (Dependabot), which sites never receive.
    mkdirSync(path.join(upstream, '.github'), { recursive: true })
    release('3.0.0', { 'notes.md': 'three\n', '.github/dependabot.yml': 'version: 2\n' })
    const out = path.join(temp, 'prepared')
    await quietly(() => upgrade(['v3.0.0', '--prepare', out], site, testOptions(upstream)))
    assert.doesNotMatch(read(out, 'update.patch'), /dependabot/)
    const github = fakeGitHub([])
    await quietly(() => publishUpdate(fresh(temp, remote, 'publisher'), out, github))
    assert.deepEqual(
      github.calls.created.map((pr) => pr.branch),
      ['designos/update-v3.0.0'],
    )
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
})
