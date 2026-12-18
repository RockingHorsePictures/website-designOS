// Drafts release notes from git, flagging every database migration the release adds.
//   npm run release:notes                 since the latest tag, to HEAD
//   npm run release:notes -- v0.8.1 HEAD  between two refs
// The draft goes to stdout. A person writes the summary at the top before publishing.
import { execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { declaresDestructive, destructiveStatements } from '../src/lib/migration-safety.mjs'

const git = (root, ...args) =>
  execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
const show = (root, ref, file) => {
  try {
    return git(root, 'show', `${ref}:${file}`)
  } catch {
    return null
  }
}
const migrationDir = 'src/migrations'

// The migrations a release adds, and what each does to stored data.
export function addedMigrations(root, from, to) {
  return git(root, 'diff', '--name-only', '--diff-filter=A', `${from}..${to}`, '--', migrationDir)
    .split('\n')
    .filter((file) => /\/\d{8}_\d{6}_[^/]+\.ts$/.test(file))
    .sort()
    .map((file) => {
      const source = show(root, to, file) || ''
      const reason =
        /export\s+const\s+destructive[^{]*\{[^}]*\breason\s*:\s*(['"`])([^'"`]+)\1/.exec(
          source,
        )?.[2]
      const found = [...new Set(destructiveStatements(source).map((f) => f.problem))]
      return {
        name: file.slice(migrationDir.length + 1, -3),
        destructive: declaresDestructive(source) || found.length > 0,
        reason: reason?.trim().replace(/\.$/, '') || found.join(', ') || null,
      }
    })
}

export function releaseNotes(root, from, to = 'HEAD') {
  const version = JSON.parse(show(root, to, 'package.json')).version
  const format = (ref) => JSON.parse(show(root, ref, 'designos-release.json') || '{}').releaseFormat
  const migrations = addedMigrations(root, from, to)
  const destructive = migrations.filter((m) => m.destructive)
  const commits = git(root, 'log', '--no-merges', '--format=%s', `${from}..${to}`)
    .split('\n')
    .filter(Boolean)
  const lines = [
    `<!-- Draft from ${from}..${to}. Write what changed for owners here, then delete this line. -->`,
    '',
  ]
  if (destructive.length)
    lines.push(
      `> [!WARNING]`,
      `> This release removes or changes stored data (${destructive.map((m) => `\`${m.name}\``).join(', ')}). Production deployments stop before migrating until \`DESIGNOS_CONFIRM_DESTRUCTIVE=${destructive.map((m) => m.name).join(',')}\` is set, after the Neon backup branch is checked.`,
      '',
    )
  lines.push('## Database changes', '')
  if (!migrations.length) lines.push('None. Updating needs no database migration.')
  for (const m of migrations)
    lines.push(
      m.destructive
        ? `- \`${m.name}\`: **removes or changes stored data**${m.reason ? ` (${m.reason})` : ''}.`
        : `- \`${m.name}\`: adds to the database; existing data is kept.`,
    )
  if (migrations.length)
    lines.push(
      '',
      'Migrations run during the production deployment, after a Neon backup branch (`NEON_API_KEY` and `NEON_PROJECT_ID` in Production).',
    )
  if (format(from) !== format(to))
    lines.push(
      '',
      `Site releases move from format ${format(from)} to ${format(to)}. Older releases are read and upcast; nothing needs republishing.`,
    )
  lines.push(
    '',
    '## Install',
    '',
    '```',
    `npx --yes --allow-remote=all --package="https://github.com/RockingHorsePictures/website-designOS/releases/download/v${version}/design-os-installer-${version}.tgz" design-os`,
    '```',
    '',
    '## Changes',
    '',
    ...commits.map((subject) => `- ${subject}`),
  )
  return `${lines.join('\n')}\n`
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const root = process.cwd()
  const [from = git(root, 'describe', '--tags', '--abbrev=0').trim(), to = 'HEAD'] =
    process.argv.slice(2)
  process.stdout.write(releaseNotes(root, from, to))
}
