// Installs the waiting Design OS update: the updates workflow's install job, started by an
// administrator's Update button on Overview (src/lib/site-updates.ts). The site's own key can only
// start this workflow; this job, with the workflow's short-lived token, checks the update is ready
// (src/lib/update-readiness.mjs) and merges its pull request. Merging deploys the live site, which
// backs up and migrates its database as for any update (scripts/vercel-build.mjs).
import { appendFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import {
  pickUpdatePull,
  repositoryPattern,
  updateReadiness,
  updateTag,
} from '../src/lib/update-readiness.mjs'

/**
 * @param {{ api?: string, repo: string, token: string, by?: string, fetcher?: typeof fetch,
 *   wait?: (ms: number) => Promise<void>, tries?: number }} options
 */
export async function installUpdate({
  api = 'https://api.github.com',
  repo,
  token,
  by = '',
  fetcher = fetch,
  wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  tries = 6,
}) {
  if (!repositoryPattern.test(repo || '')) throw new Error('No repository to update.')
  if (!token) throw new Error('No GitHub token.')
  /** @param {string} path @param {RequestInit} [init] */
  const github = async (path, init = {}) => {
    const res = await fetcher(`${api}/repos/${repo}${path}`, {
      ...init,
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'DesignOS-Updates',
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      },
    })
    const body = await res.json().catch(() => ({}))
    if (!res.ok)
      throw Object.assign(new Error(body?.message || `GitHub answered ${res.status}.`), {
        status: res.status,
      })
    return body
  }
  const pull = pickUpdatePull(await github('/pulls?state=open&per_page=100'))
  if (!pull)
    throw new Error('No update is waiting: there is no open Design OS update pull request.')
  const tag = updateTag(pull.head.ref)
  // GitHub works out whether a pull request merges cleanly after it is asked; ask until it knows.
  let detail = await github(`/pulls/${pull.number}`)
  for (let i = 1; i < tries && detail.mergeable == null; i++) {
    await wait(5000)
    detail = await github(`/pulls/${pull.number}`)
  }
  const status = await github(`/commits/${detail.head.sha}/status`)
  const readiness = updateReadiness(detail, status)
  if (readiness.state !== 'ready')
    throw Object.assign(
      new Error(
        `Design OS ${tag} was not installed. ${readiness.reasons.join(' ')}`.replace(/\s+/g, ' '),
      ),
      { reasons: readiness.reasons },
    )
  // Merging only the commit that was checked: a newer push to the branch stops the merge.
  await github(`/pulls/${pull.number}/merge`, {
    method: 'PUT',
    body: JSON.stringify({
      merge_method: 'merge',
      sha: detail.head.sha,
      commit_title: `Install Design OS ${tag} (#${pull.number})`,
    }),
  })
  const who = by.replace(/[^\p{L}\p{N} .@'-]/gu, '').slice(0, 100)
  await github(`/issues/${pull.number}/comments`, {
    method: 'POST',
    body: JSON.stringify({
      body: `Installed from the site's Overview${who ? ` by ${who}` : ''}. The live site deploys now; its database is backed up and migrated during the deployment.`,
    }),
  }).catch(() => {})
  return { tag, number: pull.number, url: detail.html_url }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const summary = (/** @type {string} */ text) => {
    if (process.env.GITHUB_STEP_SUMMARY)
      appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n`)
  }
  try {
    const done = await installUpdate({
      api: process.env.GITHUB_API_URL || undefined,
      repo: process.env.GITHUB_REPOSITORY || '',
      token: process.env.GH_TOKEN || '',
      by: process.env.REQUESTED_BY || '',
    })
    console.log(
      `Installed Design OS ${done.tag}: merged #${done.number}. The live site is deploying.`,
    )
    // The summary carries only this script's own words; GitHub's replies stay in the log.
    summary('Installed the waiting Design OS update. The live site is deploying.')
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    /** @type {unknown} */
    const reasons = /** @type {{ reasons?: unknown }} */ (error)?.reasons
    summary(
      Array.isArray(reasons)
        ? `The update was not installed. ${reasons.join(' ')}`
        : 'The update was not installed. The log above says why.',
    )
    process.exit(1)
  }
}
