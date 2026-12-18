// Publishes a prepared Design OS update as a pull request. In the Design OS updates workflow this
// runs in its own job, the only one with a write token, and runs no code from the release: the
// release's updater prepared the change without write access (scripts/upgrade.mjs --prepare).
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const tagPattern = /^v\d+\.\d+\.\d+(?:-[a-z0-9.]+)?$/
export const updateBranch = (tag) => `designos/update-${tag}`
const git = (root, ...argv) =>
  execFileSync('git', argv, { cwd: root, encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 })

// Release versions in order; a pre-release sorts before its release.
export function compareVersions(a, b) {
  const parse = (v) => {
    const [main, pre = ''] = String(v).replace(/^v/, '').split('-', 2)
    return { parts: main.split('.').map(Number), pre }
  }
  const x = parse(a)
  const y = parse(b)
  for (let i = 0; i < 3; i++) if (x.parts[i] !== y.parts[i]) return x.parts[i] - y.parts[i]
  if (x.pre === y.pre) return 0
  if (!x.pre) return 1
  if (!y.pre) return -1
  return x.pre.localeCompare(y.pre, 'en', { numeric: true })
}

// Open update pull requests for older releases, which this one replaces.
export function supersededPullRequests(open, tag) {
  return open.filter((pr) => {
    const match = /^designos\/update-(v.+)$/.exec(pr.headRefName || '')
    return match && tagPattern.test(match[1]) && compareVersions(match[1], tag) < 0
  })
}

const gh = (root, ...argv) =>
  execFileSync('gh', argv, { cwd: root, encoding: 'utf8', stdio: 'pipe' })
export const githubCLI = {
  openFor: (root, branch) =>
    JSON.parse(gh(root, 'pr', 'list', '--head', branch, '--state', 'open', '--json', 'number,url')),
  listOpen: (root) =>
    JSON.parse(
      gh(root, 'pr', 'list', '--state', 'open', '--limit', '100', '--json', 'number,headRefName'),
    ),
  create: (root, { title, body, branch }) =>
    gh(root, 'pr', 'create', '--title', title, '--body', body, '--head', branch).trim(),
  close: (root, number, comment) =>
    gh(root, 'pr', 'close', String(number), '--comment', comment, '--delete-branch'),
}

const failure = (error) =>
  String(error?.stderr || error?.message || error)
    .trim()
    .split('\n')[0]

// The update's files are in the working tree (with --pr) or already pushed: commit and push them if
// the branch is new, make sure a pull request is open, and close the ones it replaces.
export function publishPrepared(
  root,
  { tag, title, body },
  github = githubCLI,
  { commit = true } = {},
) {
  const branch = updateBranch(tag)
  const pushed = git(root, 'ls-remote', '--heads', 'origin', branch).trim()
  if (!pushed) {
    if (commit) {
      git(root, 'add', '-A')
      git(root, 'commit', '-m', `Update Design OS to ${tag}`)
    }
    git(root, 'push', '-u', 'origin', `HEAD:refs/heads/${branch}`)
  }
  let url = github.openFor(root, branch)[0]?.url
  if (!url) {
    try {
      url = github.create(root, { title, body, branch })
    } catch (error) {
      throw new Error(
        `The update to ${tag} is on the branch ${branch}, but the pull request could not be opened (${failure(error)}). In GitHub → Settings → Actions → General, allow GitHub Actions to create and approve pull requests, then run the Design OS updates workflow again. (Or open a pull request from ${branch} by hand.)`,
      )
    }
    console.log(`Opened a pull request: ${title}${url ? ` (${url})` : ''}`)
  } else console.log(`The pull request for ${tag} is already open: ${url}`)
  for (const old of supersededPullRequests(github.listOpen(root), tag)) {
    github.close(
      root,
      old.number,
      `Replaced by the update to Design OS ${tag}${url ? `: ${url}` : '.'}`,
    )
    console.log(`Closed #${old.number}, which ${tag} replaces.`)
  }
  return url
}

// The workflow's publish job: apply the prepared patch to a new branch and publish it.
export function publishUpdate(root, dir, github = githubCLI) {
  const request = JSON.parse(readFileSync(path.join(dir, 'pr.json'), 'utf8'))
  if (!tagPattern.test(request.tag || '')) throw new Error('The prepared update names no release.')
  if (git(root, 'status', '--porcelain').trim())
    throw new Error('The checkout has local changes; refusing to publish an update over them.')
  if (!git(root, 'ls-remote', '--heads', 'origin', updateBranch(request.tag)).trim()) {
    const patch = path.join(dir, 'update.patch')
    if (!existsSync(patch)) throw new Error('The prepared update has no changes file.')
    git(root, 'switch', '-c', updateBranch(request.tag))
    git(root, 'apply', '--index', '--binary', patch)
    // GitHub refuses workflow changes from Actions; the updater lists them for a person instead.
    const touched = git(root, 'diff', '--cached', '--name-only').split('\n').filter(Boolean)
    const refused = touched.filter((name) => name.startsWith('.github/'))
    if (refused.length)
      throw new Error(
        `The prepared update changes workflow files (${refused.join(', ')}); refusing it.`,
      )
  }
  return publishPrepared(root, request, github)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (!process.argv[2])
      throw new Error('Usage: node scripts/publish-update.mjs <prepared folder>')
    publishUpdate(process.cwd(), path.resolve(process.argv[2]))
  } catch (error) {
    console.error(error.message)
    process.exit(1)
  }
}
