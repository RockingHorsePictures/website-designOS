import { execFileSync } from 'node:child_process'
import {
  cpSync,
  existsSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { setVersion, versionProblems } from '../../scripts/version.mjs'
import { releaseNotes } from '../../scripts/release-notes.mjs'

const temp = mkdtempSync(path.join(tmpdir(), 'designos-version-'))
afterAll(() => rmSync(temp, { recursive: true, force: true }))
const files = [
  'package.json',
  'package-lock.json',
  'designos-release.json',
  'installer/package.json',
  'installer/release.json',
  'docs/NEW_SITE.md',
]
const copy = (name: string) => {
  const root = path.join(temp, name)
  // A site may not have every file (the installer, for example).
  for (const file of files.filter((f) => existsSync(f))) {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true })
    cpSync(file, path.join(root, file))
  }
  return root
}

describe('one version source', () => {
  it('this checkout records one version everywhere', () => {
    expect(versionProblems(process.cwd())).toEqual([])
  })

  it.runIf(existsSync('installer/release.json'))(
    'reports each copy that disagrees with package.json',
    () => {
      const root = copy('drift')
      const release = JSON.parse(readFileSync(path.join(root, 'installer/release.json'), 'utf8'))
      writeFileSync(
        path.join(root, 'installer/release.json'),
        JSON.stringify({ ...release, ref: 'v0.0.1' }),
      )
      expect(versionProblems(root)).toEqual([
        expect.stringMatching(/^installer\/release.json ref is "0.0.1", but package.json says/),
      ])
    },
  )

  it.runIf(existsSync('installer/release.json'))(
    'sets every copy from one command, and refuses non-versions',
    () => {
      const root = copy('set')
      expect(setVersion(root, '9.8.7')).toEqual([])
      expect(JSON.parse(readFileSync(path.join(root, 'installer/release.json'), 'utf8')).ref).toBe(
        'v9.8.7',
      )
      expect(readFileSync(path.join(root, 'docs/NEW_SITE.md'), 'utf8')).toContain(
        'download/v9.8.7/design-os-installer-9.8.7.tgz',
      )
      expect(() => setVersion(root, 'latest')).toThrow(/not a release version/)
    },
  )
})

describe('release notes', () => {
  const git = (root: string, ...args: string[]) =>
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.test', ...args], {
      cwd: root,
      encoding: 'utf8',
    })
  it('flags every migration a release adds, and destructive ones loudly', () => {
    const root = copy('notes')
    git(root, 'init', '-q', '-b', 'main')
    git(root, 'add', '-A')
    git(root, 'commit', '-qm', 'Start')
    git(root, 'tag', 'v1.0.0')
    const dir = path.join(root, 'src/migrations')
    mkdirSync(dir, { recursive: true })
    writeFileSync(
      path.join(dir, '20270101_000000_add_widgets.ts'),
      'export async function up({ db }) { await db.execute(sql`CREATE TABLE "widgets" ("id" serial)`) }\nexport async function down({ db }) { await db.execute(sql`DROP TABLE "widgets"`) }\n',
    )
    writeFileSync(
      path.join(dir, '20270102_000000_drop_gadgets.ts'),
      'export const destructive = { reason: \'Gadgets were replaced by widgets.\' }\nexport async function up({ db }) { await db.execute(sql`DROP TABLE "gadgets"`) }\n',
    )
    git(root, 'add', '-A')
    git(root, 'commit', '-qm', 'Add widgets')
    const notes = releaseNotes(root, 'v1.0.0', 'HEAD')
    expect(notes).toContain('`20270101_000000_add_widgets`: adds to the database')
    expect(notes).toContain(
      '`20270102_000000_drop_gadgets`: **removes or changes stored data** (Gadgets were replaced by widgets).',
    )
    expect(notes).toContain('DESIGNOS_CONFIRM_DESTRUCTIVE=20270102_000000_drop_gadgets')
    expect(notes).toContain('- Add widgets')
    expect(releaseNotes(root, 'HEAD', 'HEAD')).toContain(
      'None. Updating needs no database migration.',
    )
  })
})
