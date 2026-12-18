#!/usr/bin/env node
// Checks every Design OS site in sites.json: whether it is up, its signed status (version,
// database, migrations, health check, last backup), its open update pull requests and its last
// Production deployment. Writes status.json and STATUS.md, and keeps one GitHub issue per site
// with a problem open in this repository (closed again when the problem goes). See README.md.
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { privateKeyFrom, publicKeyFrom, requestHeader, verifyBody } from './sign.mjs'

const here = (name) => fileURLToPath(new URL(name, import.meta.url))
const day = 24 * 60 * 60_000

/**
 * @typedef {{ name: string, url: string, repo?: string, publicKey?: string }} Site
 * @typedef {{ kind: string, text: string }} Problem
 */

// The site's answer to a signed request, checked. Never throws.
/**
 * @param {Site} site
 * @param {{ privateKey: import('node:crypto').KeyObject, pinnedKey?: string, latest?: string | null,
 *   fetchImpl?: typeof fetch, now?: number, timeout?: number }} options
 */
export async function checkSite(site, options) {
  const { privateKey, pinnedKey, latest = null, fetchImpl = fetch, now = Date.now() } = options
  const origin = new URL(site.url).origin
  /** @type {Problem[]} */
  const problems = []
  const result = {
    name: site.name,
    url: origin,
    up: false,
    ms: null,
    status: null,
    learnedKey: null,
    problems,
  }
  const started = Date.now()
  let response
  let body = ''
  try {
    response = await fetchImpl(`${origin}/api/status`, {
      headers: {
        authorization: requestHeader(privateKey, origin, now),
        accept: 'application/json',
      },
      redirect: 'error',
      signal: AbortSignal.timeout(options.timeout ?? 15_000),
    })
    body = await response.text()
  } catch {
    problems.push({ kind: 'down', text: `${origin} did not answer.` })
    return result
  }
  result.ms = Date.now() - started
  /** @type {any} */
  let parsed = null
  try {
    parsed = JSON.parse(body)
  } catch {
    // Handled below.
  }
  // A signed answer is checked below even when the database is down (503).
  if ((response.status >= 500 || !parsed) && !parsed?.format) {
    problems.push({
      kind: 'down',
      text:
        parsed?.ok === false
          ? `${origin} is up but cannot reach its database (${response.status}).`
          : `${origin} answered ${response.status}.`,
    })
    return result
  }
  result.up = true
  const signature = response.headers.get('x-designos-signature')
  if (!signature || parsed?.format !== 'design-os-status-v1') {
    problems.push({
      kind: 'unsigned',
      text: 'The site answers only whether it is up. Set DESIGNOS_FLEET_PUBLIC_KEY on it (README.md, step 3) and redeploy.',
    })
    return result
  }
  const pinned = pinnedKey ? publicKeyFrom(pinnedKey) : null
  const offered = publicKeyFrom(parsed.publicKey)
  if (pinned && !verifyBody(body, signature, pinned)) {
    problems.push({
      kind: 'signature',
      text:
        offered && verifyBody(body, signature, offered)
          ? "The site's key has changed (was its signing secret rotated?). If you expected this, put its new publicKey in sites.json."
          : "The answer's signature does not match the site's key.",
    })
    return result
  }
  if (!pinned) {
    if (!offered || !verifyBody(body, signature, offered)) {
      problems.push({ kind: 'signature', text: "The answer's signature does not match its key." })
      return result
    }
    result.learnedKey = parsed.publicKey
  }
  if (parsed.request !== now || parsed.site !== origin) {
    problems.push({
      kind: 'signature',
      text: 'The answer was not made for this check (an old or redirected answer).',
    })
    return result
  }
  result.status = parsed
  if (!parsed.database?.ok)
    problems.push({ kind: 'database', text: 'The site cannot reach its database.' })
  if (parsed.migrations?.pending?.length)
    problems.push({
      kind: 'migrations',
      text: `Migrations not applied: ${parsed.migrations.pending.join(', ')}.`,
    })
  if (!parsed.health) problems.push({ kind: 'health', text: 'No health check has run yet.' })
  else {
    if (now - Date.parse(parsed.health.at) > 2 * day)
      problems.push({
        kind: 'health',
        text: `The last health check ran ${parsed.health.at.slice(0, 10)}.`,
      })
    if (parsed.health.counts?.blocker > 0)
      problems.push({
        kind: 'health',
        text: `The health check found ${parsed.health.counts.blocker} blocker${parsed.health.counts.blocker === 1 ? '' : 's'} (score ${parsed.health.score}).`,
      })
  }
  if (parsed.backup !== undefined) {
    if (parsed.backup?.problem) problems.push({ kind: 'backup', text: parsed.backup.problem })
    else if (!parsed.backup?.at)
      problems.push({ kind: 'backup', text: 'No backup has been made yet.' })
    else if (now - Date.parse(parsed.backup.at) > 2 * day)
      problems.push({
        kind: 'backup',
        text: `The last backup was ${parsed.backup.at.slice(0, 10)}.`,
      })
  }
  if (latest && compareVersions(parsed.version, latest) < 0)
    problems.push({ kind: 'version', text: `Design OS ${parsed.version}; ${latest} is available.` })
  return result
}

/** @param {string} a @param {string} b */
export function compareVersions(a, b) {
  const parts = (v) =>
    String(v)
      .replace(/^v/, '')
      .split(/[.-]/)
      .map((p) => (/^\d+$/.test(p) ? Number(p) : p))
  const [x, y] = [parts(a), parts(b)]
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    if (x[i] === y[i]) continue
    if (x[i] === undefined) return 1 // 1.0.0 is newer than 1.0.0-rc.1
    if (y[i] === undefined) return -1
    return typeof x[i] === 'number' && typeof y[i] === 'number'
      ? x[i] - y[i]
      : String(x[i]) < String(y[i])
        ? -1
        : 1
  }
  return 0
}

// A small GitHub REST client: github(method, path, body) → JSON.
/** @param {string} token @param {typeof fetch} [fetchImpl] */
export function githubClient(token, fetchImpl = fetch) {
  return async (method, path, body) => {
    const response = await fetchImpl(`https://api.github.com${path}`, {
      method,
      headers: {
        accept: 'application/vnd.github+json',
        'x-github-api-version': '2022-11-28',
        'user-agent': 'design-os-fleet',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    })
    if (!response.ok)
      throw new Error(`GitHub ${method} ${path.split('?')[0]} answered ${response.status}.`)
    return response.status === 204 ? null : response.json()
  }
}

// Open update pull requests (made by the site's Design OS update workflow) and the last
// Production deployment, from the site's repository.
export async function repositoryFacts(repo, github) {
  const facts = { updates: [], lastDeploy: null, error: null }
  try {
    const pulls = await github('GET', `/repos/${repo}/pulls?state=open&per_page=50`)
    facts.updates = pulls
      .filter((pull) => String(pull.head?.ref).startsWith('designos/update-'))
      .map((pull) => ({
        number: pull.number,
        title: pull.title,
        url: pull.html_url,
        opened: pull.created_at,
      }))
    const [deployment] = await github(
      'GET',
      `/repos/${repo}/deployments?environment=Production&per_page=1`,
    )
    if (deployment) {
      const [state] = await github(
        'GET',
        `/repos/${repo}/deployments/${deployment.id}/statuses?per_page=1`,
      )
      facts.lastDeploy = { at: deployment.created_at, state: state?.state ?? 'unknown' }
    }
  } catch (error) {
    facts.error = error instanceof Error ? error.message : String(error)
  }
  return facts
}

// One open issue per site with problems, titled "Fleet: <name>", labelled "fleet".
export async function syncIssues(results, { github, repo, now = new Date() }) {
  const open = await github('GET', `/repos/${repo}/issues?state=open&labels=fleet&per_page=100`)
  const byTitle = new Map(open.map((issue) => [issue.title, issue]))
  const changes = []
  for (const result of results) {
    const title = `Fleet: ${result.name}`
    const issue = byTitle.get(title)
    if (result.problems.length) {
      const body = `${result.url}\n\n${result.problems.map((p) => `- ${p.text}`).join('\n')}\n\n_Updated by the fleet check; it closes this issue when these are fixed._`
      if (!issue) {
        await github('POST', `/repos/${repo}/issues`, { title, body, labels: ['fleet'] })
        changes.push(`opened ${title}`)
      } else if (issue.body !== body) {
        await github('PATCH', `/repos/${repo}/issues/${issue.number}`, { body })
        changes.push(`updated ${title}`)
      }
    } else if (issue) {
      await github('POST', `/repos/${repo}/issues/${issue.number}/comments`, {
        body: `All clear at ${now.toISOString()}.`,
      })
      await github('PATCH', `/repos/${repo}/issues/${issue.number}`, { state: 'closed' })
      changes.push(`closed ${title}`)
    }
  }
  return changes
}

const cell = (text) =>
  String(text ?? '')
    .replaceAll('|', '\\|')
    .replaceAll('\n', ' ')
export function renderStatus(results, latest) {
  const rows = results.map((r) => {
    const s = r.status
    return [
      `[${cell(r.name)}](${r.url})`,
      s ? s.version : '?',
      r.up ? 'up' : '**down**',
      s?.health ? `${s.health.score} (${s.health.at.slice(0, 10)})` : '—',
      r.repo?.updates?.length
        ? r.repo.updates.map((u) => `[#${u.number}](${u.url})`).join(' ')
        : '—',
      r.repo?.lastDeploy ? `${r.repo.lastDeploy.at.slice(0, 10)} ${r.repo.lastDeploy.state}` : '—',
      s?.backup?.at ? s.backup.at.slice(0, 10) : '—',
      r.problems.length ? r.problems.map((p) => cell(p.text)).join('<br>') : 'none',
    ]
  })
  return [
    '# Design OS fleet',
    '',
    `Latest Design OS: ${latest ?? 'unknown'}. Problems also have an open issue labelled "fleet".`,
    '',
    '| Site | Version | Up | Health | Update PRs | Last deploy | Last backup | Problems |',
    '| --- | --- | --- | --- | --- | --- | --- | --- |',
    ...rows.map((row) => `| ${row.join(' | ')} |`),
    '',
  ].join('\n')
}

async function inBatches(items, size, action) {
  const results = []
  for (let i = 0; i < items.length; i += size)
    results.push(...(await Promise.all(items.slice(i, i + size).map(action))))
  return results
}

export async function main({ env = process.env, fetchImpl = fetch, now = Date.now() } = {}) {
  const sites = /** @type {Site[]} */ (JSON.parse(readFileSync(here('./sites.json'), 'utf8')))
  const keysFile = here('./keys.json')
  /** @type {Record<string, string>} */
  let learned = {}
  try {
    learned = JSON.parse(readFileSync(keysFile, 'utf8'))
  } catch (error) {
    // No keys learned yet.
    if (/** @type {NodeJS.ErrnoException} */ (error).code !== 'ENOENT') throw error
  }
  const privateKey = privateKeyFrom(env.FLEET_PRIVATE_KEY)
  // Site repositories and the upstream release with the fleet's token; this repository's issues
  // with the workflow's own.
  const github = githubClient(env.FLEET_GITHUB_TOKEN || env.GITHUB_TOKEN || '', fetchImpl)
  const issues = githubClient(env.GITHUB_TOKEN || env.FLEET_GITHUB_TOKEN || '', fetchImpl)
  const upstream = env.FLEET_UPSTREAM || 'RockingHorsePictures/website-designOS'
  const latest = await github('GET', `/repos/${upstream}/releases/latest`)
    .then((release) => String(release.tag_name).replace(/^v/, ''))
    .catch(() => null)
  const results = await inBatches(sites, 8, async (site) => {
    const result = await checkSite(site, {
      privateKey,
      pinnedKey: site.publicKey || learned[site.name],
      latest,
      fetchImpl,
      now,
    })
    if (site.repo) {
      result.repo = await repositoryFacts(site.repo, github)
      if (result.repo.error) result.problems.push({ kind: 'repository', text: result.repo.error })
    }
    return result
  })
  let keysChanged = false
  for (const result of results)
    if (result.learnedKey && learned[result.name] !== result.learnedKey) {
      learned[result.name] = result.learnedKey
      keysChanged = true
    }
  if (keysChanged) writeFileSync(keysFile, JSON.stringify(learned, null, 2) + '\n')
  writeFileSync(here('./STATUS.md'), renderStatus(results, latest))
  writeFileSync(here('./status.json'), JSON.stringify({ latest, sites: results }, null, 2) + '\n')
  const changes = env.GITHUB_REPOSITORY
    ? await syncIssues(results, { github: issues, repo: env.GITHUB_REPOSITORY, now: new Date(now) })
    : []
  const down = results.filter((r) => !r.up).length
  const withProblems = results.filter((r) => r.problems.length).length
  console.log(
    `${results.length} sites: ${down} down, ${withProblems} with problems.${changes.length ? ` Issues: ${changes.join('; ')}.` : ''}`,
  )
  return results
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error)
    process.exitCode = 1
  })
}
