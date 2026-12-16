// End to end: real updates between local releases. A conflict from one update must survive until a
// person merges it, rather than being lost when the next update runs.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { testOptions } from './helpers.mjs'
import { upgrade } from '../../scripts/upgrade.mjs'
import { conflictsFile, upstreamCopies } from '../../scripts/update-conflicts.mjs'

const git = (cwd, ...args) => execFileSync('git', args, { cwd, stdio: 'pipe' }).toString()
const identity = (cwd) => {
  git(cwd, 'config', 'user.name', 'Design OS test')
  git(cwd, 'config', 'user.email', 'test@example.test')
  git(cwd, 'config', 'core.autocrlf', 'false')
}
const write = (dir, name, text) => writeFileSync(path.join(dir, name), text)
// Line endings follow the machine's git settings.
const read = (dir, name) => readFileSync(path.join(dir, name), 'utf8').replace(/\r\n/g, '\n')

function releases(temp) {
  const work = path.join(temp, 'upstream-work')
  git(temp, 'init', '-q', '-b', 'main', work)
  identity(work)
  const release = (version, files) => {
    write(work, 'designos-release.json', JSON.stringify({ version }) + '\n')
    for (const [name, text] of Object.entries(files)) write(work, name, text)
    git(work, 'add', '-A')
    git(work, 'commit', '-q', '-m', version)
    git(work, 'tag', `v${version}`)
  }
  release('1.0.0', { 'notes.md': 'a\nb\nc\n', 'other.md': 'x\n' })
  // 2.0.0 changes the line the site also changed (say, a security fix).
  release('2.0.0', { 'notes.md': 'a\nb fixed upstream\nc\n', 'other.md': 'y\n' })
  // 3.0.0 doesn't touch notes.md again.
  release('3.0.0', { 'other.md': 'z\n' })
  return work
}
function site(temp, upstream, name) {
  const dir = path.join(temp, name)
  git(temp, 'clone', '-q', '-c', 'core.autocrlf=false', '--branch', 'v1.0.0', upstream, dir)
  identity(dir)
  git(dir, 'switch', '-q', '-c', 'main')
  const remote = path.join(temp, `${name}-remote.git`)
  git(temp, 'init', '-q', '--bare', '-b', 'main', remote)
  git(dir, 'remote', 'set-url', 'origin', remote)
  write(dir, 'notes.md', 'a\nb changed by the site\nc\n')
  git(dir, 'commit', '-q', '-am', 'Site edit')
  return dir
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

test('an unmerged update conflict is offered again by the next update, and cleared once merged', async () => {
  const temp = mkdtempSync(path.join(os.tmpdir(), 'designos-update-'))
  try {
    const upstream = releases(temp)
    const options = testOptions(upstream)

    // Update 1 → 2: the site and the release changed the same line.
    const unmerged = site(temp, upstream, 'unmerged')
    const first = await quietly(() => upgrade(['v2.0.0', '--pr'], unmerged, options))
    assert.deepEqual(first.conflicts, ['notes.md'])
    assert.equal(read(unmerged, 'notes.md'), 'a\nb changed by the site\nc\n')
    assert.equal(read(unmerged, 'notes.md.designos-upstream'), 'a\nb fixed upstream\nc\n')
    assert.deepEqual(upstreamCopies(unmerged), ['notes.md.designos-upstream'])
    const pending = JSON.parse(read(unmerged, conflictsFile)).pendingConflicts
    assert.deepEqual(
      pending.map((p) => [p.path, p.release]),
      [['notes.md', 'v2.0.0']],
    )
    assert.equal(read(unmerged, 'other.md'), 'y\n')

    // The update PR is merged without merging notes.md. Update 2 → 3 must not forget the fix
    // (before 1.0 it planned nothing for notes.md, and the fix was lost for good).
    const second = await quietly(() => upgrade(['v3.0.0', '--pr'], unmerged, options))
    assert.deepEqual(second.conflicts, ['notes.md'])
    assert.equal(read(unmerged, 'notes.md.designos-upstream'), 'a\nb fixed upstream\nc\n')
    assert.equal(read(unmerged, 'other.md'), 'z\n')
    assert.equal(
      JSON.parse(read(unmerged, conflictsFile)).pendingConflicts[0].base,
      pending[0].base,
    )

    // Another site merges the change by hand and deletes the copy: the next update is clean.
    const merged = site(temp, upstream, 'merged')
    await quietly(() => upgrade(['v2.0.0', '--pr'], merged, options))
    write(merged, 'notes.md', 'a\nb changed by the site, fixed upstream\nc\n')
    unlinkSync(path.join(merged, 'notes.md.designos-upstream'))
    git(merged, 'commit', '-q', '-am', 'Merge the Design OS update conflicts')
    const third = await quietly(() => upgrade(['v3.0.0', '--pr'], merged, options))
    assert.deepEqual(third.conflicts, [])
    assert.equal(read(merged, 'notes.md'), 'a\nb changed by the site, fixed upstream\nc\n')
    assert.equal(existsSync(path.join(merged, conflictsFile)), false)
    assert.deepEqual(upstreamCopies(merged), [])
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
})
