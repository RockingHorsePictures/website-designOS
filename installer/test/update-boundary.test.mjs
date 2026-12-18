// The core/site boundary in real updates between local releases (scripts/update-boundary.mjs).
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { fakeGitHub, testOptions } from './helpers.mjs'
import { upgrade } from '../../scripts/upgrade.mjs'
import { readOverrides, undeclaredCustomisations } from '../../scripts/update-boundary.mjs'

const git = (cwd, ...args) => execFileSync('git', args, { cwd, stdio: 'pipe' }).toString()
const identity = (cwd) => {
  git(cwd, 'config', 'user.name', 'Design OS test')
  git(cwd, 'config', 'user.email', 'test@example.test')
  git(cwd, 'config', 'core.autocrlf', 'false')
}
const write = (dir, name, text) => {
  mkdirSync(path.dirname(path.join(dir, name)), { recursive: true })
  writeFileSync(path.join(dir, name), text)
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

test('updates keep to the boundary: src/site, product files, overrides and undeclared changes', async () => {
  const temp = mkdtempSync(path.join(os.tmpdir(), 'designos-boundary-'))
  try {
    const upstream = path.join(temp, 'upstream')
    git(temp, 'init', '-q', '-b', 'main', upstream)
    identity(upstream)
    const release = (version, files) => {
      write(
        upstream,
        'designos-release.json',
        JSON.stringify({ version, customisationRoots: ['custom'] }) + '\n',
      )
      for (const [name, text] of Object.entries(files)) write(upstream, name, text)
      git(upstream, 'add', '-A')
      git(upstream, 'commit', '-q', '-m', version)
      git(upstream, 'tag', `v${version}`)
    }
    release('1.0.0', {
      'src/site/sections/index.ts': 'export const siteSections = []\n',
      'IMPLEMENTATION_STATUS.md': 'Design OS status 1\n',
      'owned.md': 'owned 1\n',
      'removed.md': 'removed 1\n',
      'core.md': 'core 1\n',
      'custom/theme.css': 'theme 1\n',
      'stray.md': 'stray 1\n',
    })
    release('2.0.0', {
      'src/site/sections/index.ts': 'export const siteSections = [] // 2\n',
      'src/site/globals.ts': 'export const siteGlobals = []\n',
      'IMPLEMENTATION_STATUS.md': 'Design OS status 2\n',
      'owned.md': 'owned 2\n',
      'removed.md': 'removed 2\n',
      'core.md': 'core 2\n',
    })

    const site = path.join(temp, 'site')
    git(temp, 'clone', '-q', '-c', 'core.autocrlf=false', '--branch', 'v1.0.0', upstream, site)
    identity(site)
    git(site, 'switch', '-q', '-c', 'main')
    const remote = path.join(temp, 'remote.git')
    git(temp, 'init', '-q', '--bare', '-b', 'main', remote)
    git(site, 'remote', 'set-url', 'origin', remote)
    write(site, 'src/site/sections/index.ts', 'export const siteSections = [awards]\n')
    write(site, 'IMPLEMENTATION_STATUS.md', 'Our own status\n')
    write(site, 'owned.md', 'owned by the site\n')
    unlinkSync(path.join(site, 'removed.md'))
    write(site, 'custom/theme.css', 'our theme\n')
    write(site, 'stray.md', 'changed without declaring it\n')
    write(
      site,
      'designos-overrides.json',
      JSON.stringify({
        owned: [{ path: 'owned.md', reason: 'Bespoke version' }],
        deleted: [{ path: 'removed.md', reason: 'Not used here' }],
      }),
    )
    git(site, 'add', '-A')
    git(site, 'commit', '-q', '-m', 'Site work')

    const github = fakeGitHub()
    const plan = await quietly(() =>
      upgrade(['v2.0.0', '--pr'], site, testOptions(upstream, github)),
    )
    assert.deepEqual(plan.conflicts, [])
    git(site, 'switch', '-q', 'designos/update-v2.0.0')
    // src/site: the site's file is untouched; a registry it lacked is created.
    assert.equal(read(site, 'src/site/sections/index.ts'), 'export const siteSections = [awards]\n')
    assert.equal(read(site, 'src/site/globals.ts'), 'export const siteGlobals = []\n')
    // Product-only files never travel.
    assert.equal(read(site, 'IMPLEMENTATION_STATUS.md'), 'Our own status\n')
    // Overrides are left alone; everything else updates.
    assert.equal(read(site, 'owned.md'), 'owned by the site\n')
    assert.equal(existsSync(path.join(site, 'removed.md')), false)
    assert.equal(read(site, 'core.md'), 'core 2\n')
    assert.deepEqual(
      git(site, 'ls-files')
        .split('\n')
        .filter((f) => f.endsWith('.designos-upstream')),
      [],
    )
    const body = github.calls.created[0].body
    assert.match(body, /`owned.md` \(owned: Bespoke version\)/)
    assert.match(body, /`removed.md` \(deleted: Not used here\)/)
    assert.match(body, /outside the places sites customise[\s\S]*`stray.md`/)
    assert.doesNotMatch(body, /`custom\/theme.css`/)
    assert.deepEqual(plan.undeclared, ['stray.md'])
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
})

test('overrides must be well formed, and declared files are not reported', () => {
  const temp = mkdtempSync(path.join(os.tmpdir(), 'designos-overrides-'))
  try {
    assert.deepEqual(readOverrides(temp), { owned: [], deleted: [] })
    for (const bad of [
      '{',
      JSON.stringify({ owned: 'x' }),
      JSON.stringify({ owned: [{ path: '../outside', reason: 'x' }] }),
      JSON.stringify({ deleted: [{ path: 'a.md' }] }),
    ]) {
      writeFileSync(path.join(temp, 'designos-overrides.json'), bad)
      assert.throws(() => readOverrides(temp), /designos-overrides.json.*No files were changed/)
    }
    const overrides = {
      owned: [{ path: 'src/components/site/', reason: 'Bespoke chrome' }],
      deleted: [],
    }
    const baseline = {
      'src/components/site/SiteChrome.tsx': 'a',
      'src/lib/site.ts': 'b',
      '.claude/skills/x.md': 'c',
      'src/migrations/index.ts': 'd',
      'src/site/sections/index.ts': 'e',
    }
    const current = Object.fromEntries(Object.keys(baseline).map((k) => [k, 'changed']))
    assert.deepEqual(undeclaredCustomisations(baseline, current, ['.claude'], overrides), [
      'src/lib/site.ts',
    ])
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
})
