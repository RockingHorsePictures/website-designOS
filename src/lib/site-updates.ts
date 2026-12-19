import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import type { Payload } from 'payload'
import { sql } from '@payloadcms/db-postgres'
import type { PostgresAdapter } from '@payloadcms/db-postgres'
import { purposeKey, readKeys } from './keys'
import { audit } from './audit'
import {
  compareVersions,
  pickUpdatePull,
  repositoryPattern,
  updateReadiness,
  updateTag,
  vercelStatuses,
  type UpdatePull,
} from './update-readiness.mjs'
import { updateWorkflow } from './update-workflow'
import pkg from '../../package.json'

// Updates installed from Overview (docs/DEPLOY.md, "Updates"). The site's updates workflow
// prepares each release as a pull request with a code preview. An administrator's Update button
// starts the workflow's install job, which checks the update is ready and merges it
// (scripts/install-update.mjs). For that the site keeps one GitHub key, pasted on Overview: a
// fine-grained token for this repository alone that can start workflows and read pull requests,
// commit statuses and deployments, but not change code. It is sealed with a key derived from the
// site secret, in its own table outside the CMS, and never leaves the server.

const purpose = 'github-update-key'
export const keyPermissions = {
  actions: 'write',
  pull_requests: 'read',
  statuses: 'read',
  deployments: 'read',
} as const
const workflowFile = 'designos-update.yml'
const product = 'RockingHorsePictures/website-designOS'

// GitHub's API, or a local stand-in for tests (only an address on this machine is accepted, so a
// setting can never send the key elsewhere).
export function githubAPI() {
  const override = process.env.DESIGNOS_GITHUB_API
  return override && /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(override)
    ? override
    : 'https://api.github.com'
}

// The site's own repository, as Vercel reports it for the deployment.
export function siteRepository(env: Record<string, string | undefined> = process.env) {
  const repo =
    env.VERCEL_GIT_REPO_OWNER && env.VERCEL_GIT_REPO_SLUG
      ? `${env.VERCEL_GIT_REPO_OWNER}/${env.VERCEL_GIT_REPO_SLUG}`
      : env.DESIGNOS_SITE_REPOSITORY || ''
  return repositoryPattern.test(repo) && repo !== product ? repo : null
}

// GitHub's form for a new key, filled in: name, owner, a year, and the four permissions. The
// person still chooses this repository under "Only select repositories".
export function keyLink(repo: string) {
  const [owner, name] = repo.split('/')
  const params = new URLSearchParams({
    name: `Design OS updates (${name})`.slice(0, 40),
    description: `Lets ${repo}'s website start its Design OS updates workflow from Overview. It can't change code.`,
    target_name: owner,
    expires_in: '366',
    ...keyPermissions,
  })
  return `https://github.com/settings/personal-access-tokens/new?${params}`
}

function seal(text: string) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', purposeKey(purpose), iv)
  const body = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()])
  return ['v1', iv, body, cipher.getAuthTag()]
    .map((p) => (typeof p === 'string' ? p : p.toString('base64url')))
    .join('.')
}
function unseal(sealed: string) {
  const [version, iv, body, tag] = sealed.split('.')
  if (version !== 'v1' || !iv || !body || !tag) return null
  for (const key of readKeys(purpose)) {
    try {
      const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url'))
      decipher.setAuthTag(Buffer.from(tag, 'base64url'))
      return Buffer.concat([
        decipher.update(Buffer.from(body, 'base64url')),
        decipher.final(),
      ]).toString('utf8')
    } catch {
      // Not this key.
    }
  }
  return null
}

const db = (payload: Payload) => (payload.db as unknown as PostgresAdapter).drizzle
type Row = {
  sealed: string
  saved_by: string | null
  saved_at: Date | string | null
  expires_at: Date | string | null
  install_tag: string | null
  install_at: Date | string | null
  install_by: string | null
}
async function readRow(payload: Payload): Promise<Row | null> {
  const { rows } = await db(payload).execute(
    sql`SELECT sealed, saved_by, saved_at, expires_at, install_tag, install_at, install_by
        FROM designos_update_access WHERE id = 1`,
  )
  return (rows[0] as Row | undefined) || null
}
const iso = (value: Date | string | null) => (value ? new Date(value).toISOString() : null)

type Someone = {
  id?: number | string
  email?: string | null
  name?: string | null
  role?: string | null
}
const nameOf = (user: Someone) => (user.name || user.email || 'an administrator').slice(0, 100)

export class UpdateError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message)
  }
}

type GitHubResult<T> = { body: T; headers: Headers }
async function github<T>(
  token: string,
  path: string,
  init: { method?: string; body?: unknown } = {},
): Promise<GitHubResult<T>> {
  const res = await fetch(`${githubAPI()}${path}`, {
    method: init.method || 'GET',
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'DesignOS-Updates',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
    signal: AbortSignal.timeout(10_000),
    cache: 'no-store',
  })
  const text = await res.text()
  let body: unknown = {}
  try {
    body = text ? JSON.parse(text) : {}
  } catch {}
  if (!res.ok)
    throw Object.assign(
      new Error((body as { message?: string })?.message || `GitHub answered ${res.status}.`),
      { status: res.status },
    )
  return { body: body as T, headers: res.headers }
}
const statusOf = (error: unknown) => (error as { status?: number })?.status || 0

// When GitHub says the key stops working (sent with fine-grained tokens), if it does.
function expiryOf(headers: Headers) {
  const value = headers.get('github-authentication-token-expiration')
  const date = value ? new Date(value.replace(' UTC', 'Z').replace(' ', 'T')) : null
  return date && !Number.isNaN(date.getTime()) ? date : null
}

// Saves a key after checking it can see this repository and read what Overview shows.
export async function saveKey(payload: Payload, input: string, user: Someone, headers?: Headers) {
  const repo = siteRepository()
  if (!repo) throw new UpdateError("This site doesn't know its GitHub repository.")
  const token = input.trim()
  if (/^gh[ps]_/.test(token))
    throw new UpdateError(
      "That's a classic GitHub key, which can change code. Make a fine-grained key with the link instead.",
    )
  if (!/^github_pat_[A-Za-z0-9_]{20,}$/.test(token))
    throw new UpdateError(
      "That doesn't look like a GitHub fine-grained key. They start with github_pat_.",
    )
  const refused = (what: string) =>
    new UpdateError(
      `The key can see ${repo} but can't read its ${what}. Edit the key in GitHub and give it ${what === 'workflows' ? 'Actions: Read and write' : what === 'pull requests' ? 'Pull requests: Read-only' : 'Commit statuses: Read-only'}.`,
    )
  let repository: GitHubResult<{ default_branch?: string }>
  try {
    repository = await github(token, `/repos/${repo}`)
  } catch (error) {
    if (statusOf(error) === 401)
      throw new UpdateError("GitHub didn't accept that key. Check you copied all of it.")
    throw new UpdateError(
      `The key can't see ${repo}. In GitHub, edit the key: under Repository access choose Only select repositories, and add ${repo}.`,
    )
  }
  const branch = repository.body.default_branch || 'main'
  for (const [path, what] of [
    [`/repos/${repo}/actions/workflows`, 'workflows'],
    [`/repos/${repo}/pulls?state=open&per_page=1`, 'pull requests'],
    [`/repos/${repo}/commits/${encodeURIComponent(branch)}/status`, 'commit statuses'],
  ] as const) {
    try {
      await github(token, path)
    } catch (error) {
      if (statusOf(error) === 403 || statusOf(error) === 404) throw refused(what)
      throw new UpdateError(`GitHub couldn't be reached to check the key. Try again shortly.`, 502)
    }
  }
  const expires = expiryOf(repository.headers)
  await db(payload).execute(sql`
    INSERT INTO designos_update_access (id, sealed, saved_by, saved_at, expires_at)
    VALUES (1, ${seal(token)}, ${nameOf(user)}, now(), ${expires ? expires.toISOString() : null})
    ON CONFLICT (id) DO UPDATE SET sealed = EXCLUDED.sealed, saved_by = EXCLUDED.saved_by,
      saved_at = EXCLUDED.saved_at, expires_at = EXCLUDED.expires_at`)
  cached = null
  await audit(payload, {
    action: 'update-key',
    summary: `Saved the GitHub key that installs Design OS updates for ${repo}`,
    actor: user,
    headers,
    alert: true,
  })
}

export async function removeKey(payload: Payload, user: Someone, headers?: Headers) {
  await db(payload).execute(sql`DELETE FROM designos_update_access WHERE id = 1`)
  cached = null
  await audit(payload, {
    action: 'update-key',
    summary: 'Removed the GitHub key that installs Design OS updates',
    actor: user,
    headers,
    alert: true,
  })
}

// The latest Design OS release, checked at most once an hour. Never blocks Overview.
let cachedRelease: { at: number; version: string | null; url: string | null } | null = null
export async function latestRelease() {
  if (cachedRelease && Date.now() - cachedRelease.at < 3600_000) return cachedRelease
  try {
    const res = await fetch(`${githubAPI()}/repos/${product}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'DesignOS-Updates' },
      signal: AbortSignal.timeout(3000),
    })
    const body = (await res.json()) as { tag_name?: string; html_url?: string }
    cachedRelease = {
      at: Date.now(),
      version: res.ok && body.tag_name ? body.tag_name.replace(/^v/, '') : null,
      url: body.html_url || null,
    }
  } catch {
    cachedRelease = { at: Date.now(), version: null, url: null }
  }
  return cachedRelease
}
export const isNewer = (a: string, b: string) => compareVersions(a, b) > 0

type Pull = UpdatePull & { html_url: string }
type Run = {
  status: string
  conclusion: string | null
  html_url: string
  created_at: string
  event: string
  display_title?: string
}
export type UpdatesState = {
  repository: string | null
  workflow: '' | 'old' | 'on'
  current: string
  latest: { version: string; url: string | null } | null
  key: {
    saved: boolean
    savedBy: string | null
    savedAt: string | null
    expiresAt: string | null
    problem: string | null
  }
  keyLink: string | null
  // An older copy of the updates workflow, without the install job: its replacement, and where.
  replaceWorkflow: { text: string; editURL: string } | null
  pull: {
    number: number
    url: string
    tag: string
    state: 'testing' | 'ready' | 'attention'
    reasons: string[]
    previewURL: string | null
    workflowChanges: boolean
  } | null
  run: { status: string; conclusion: string | null; url: string; at: string } | null
  installing: { tag: string; at: string; by: string | null } | null
  installed: { tag: string; at: string; by: string | null } | null
}

// The preview of the update's latest commit, from Vercel's deployment on GitHub.
async function previewOf(token: string, repo: string, sha: string) {
  try {
    const { body: deployments } = await github<{ id: number }[]>(
      token,
      `/repos/${repo}/deployments?sha=${sha}&per_page=5`,
    )
    for (const deployment of deployments) {
      const { body: statuses } = await github<{ state: string; environment_url?: string }[]>(
        token,
        `/repos/${repo}/deployments/${deployment.id}/statuses?per_page=1`,
      )
      if (statuses[0]?.state === 'success' && statuses[0].environment_url)
        return statuses[0].environment_url
    }
  } catch {}
  return null
}

let cached: { at: number; state: UpdatesState } | null = null
// Everything Overview's update panel shows. GitHub is asked at most every 20 seconds.
export async function updatesState(
  payload: Payload,
  { fresh = false } = {},
): Promise<UpdatesState> {
  if (!fresh && cached && Date.now() - cached.at < 20_000) return cached.state
  const repo = siteRepository()
  const release = await latestRelease()
  const row = repo ? await readRow(payload) : null
  const workflow = (process.env.DESIGNOS_UPDATE_WORKFLOW || '') as UpdatesState['workflow']
  const state: UpdatesState = {
    repository: repo,
    workflow: workflow === 'on' || workflow === 'old' ? workflow : '',
    current: pkg.version,
    latest: release.version ? { version: release.version, url: release.url } : null,
    key: {
      saved: Boolean(row),
      savedBy: row?.saved_by || null,
      savedAt: iso(row?.saved_at ?? null),
      expiresAt: iso(row?.expires_at ?? null),
      problem: null,
    },
    keyLink: repo ? keyLink(repo) : null,
    replaceWorkflow:
      repo && workflow === 'old'
        ? {
            text: updateWorkflow,
            editURL: `https://github.com/${repo}/edit/${encodeURIComponent(process.env.VERCEL_GIT_COMMIT_REF || 'main')}/.github/workflows/${workflowFile}`,
          }
        : null,
    pull: null,
    run: null,
    installing: null,
    installed: null,
  }
  if (row?.install_tag && row.install_at) {
    const at = iso(row.install_at)!
    const since = Date.now() - new Date(at).getTime()
    const tag = row.install_tag
    if (compareVersions(pkg.version, tag) >= 0) {
      if (since < 3 * 86400_000) state.installed = { tag, at, by: row.install_by }
    } else if (since < 60 * 60_000) state.installing = { tag, at, by: row.install_by }
  }
  const token = row ? unseal(row.sealed) : null
  if (row && !token)
    state.key.problem =
      "The saved key can't be read since the site's secret changed. Paste it again."
  if (repo && token) {
    try {
      const { body: pulls } = await github<Pull[]>(
        token,
        `/repos/${repo}/pulls?state=open&per_page=100`,
      )
      const found = pickUpdatePull(pulls)
      if (found) {
        const { body: pull } = await github<Pull>(token, `/repos/${repo}/pulls/${found.number}`)
        const { body: status } = await github<{
          state?: string
          statuses?: { context: string; state: string; target_url?: string | null }[]
        }>(token, `/repos/${repo}/commits/${pull.head.sha}/status`)
        const readiness = updateReadiness(pull, status)
        state.pull = {
          number: pull.number,
          url: pull.html_url,
          tag: updateTag(pull.head.ref) || readiness.summary.tag,
          state: readiness.state,
          reasons: readiness.reasons,
          previewURL:
            readiness.state === 'testing'
              ? null
              : (await previewOf(token, repo, pull.head.sha)) ||
                vercelStatuses(status).find((s) => s.state === 'success')?.target_url ||
                null,
          workflowChanges: readiness.summary.workflowChanges > 0,
        }
      }
      const { body: runs } = await github<{ workflow_runs?: Run[] }>(
        token,
        `/repos/${repo}/actions/workflows/${workflowFile}/runs?per_page=1`,
      ).catch(() => ({ body: { workflow_runs: [] as Run[] } }))
      const run = runs.workflow_runs?.[0]
      if (run)
        state.run = {
          status: run.status,
          conclusion: run.conclusion,
          url: run.html_url,
          at: run.created_at,
        }
    } catch (error) {
      state.key.problem =
        statusOf(error) === 401
          ? 'GitHub no longer accepts the saved key: it has expired or was deleted. Make a new one and paste it.'
          : statusOf(error) === 403 || statusOf(error) === 404
            ? `The saved key can't read ${repo}'s pull requests any more. Make a new one and paste it.`
            : "GitHub couldn't be reached just now. Try again shortly."
    }
  }
  cached = { at: Date.now(), state }
  return state
}

async function dispatch(payload: Payload, inputs?: Record<string, string>) {
  const repo = siteRepository()
  const row = repo ? await readRow(payload) : null
  const token = row ? unseal(row.sealed) : null
  if (!repo || !token) throw new UpdateError('Save a GitHub key first.')
  const { body: repository } = await github<{ default_branch?: string }>(token, `/repos/${repo}`)
  try {
    await github(token, `/repos/${repo}/actions/workflows/${workflowFile}/dispatches`, {
      method: 'POST',
      body: { ref: repository.default_branch || 'main', ...(inputs ? { inputs } : {}) },
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    if (statusOf(error) === 422 && /unexpected inputs/i.test(message))
      throw new UpdateError(
        "This site's updates workflow is an older copy that can't install from here. Replace it first: Overview shows how.",
        409,
      )
    if (statusOf(error) === 404)
      throw new UpdateError(
        "GitHub can't find this site's updates workflow. Turn on automatic updates first.",
        409,
      )
    if (statusOf(error) === 403)
      throw new UpdateError(
        "The saved key can't start workflows. Edit it in GitHub and give it Actions: Read and write.",
        409,
      )
    throw new UpdateError("GitHub couldn't start the update just now. Try again shortly.", 502)
  }
  cached = null
}

// Asks the workflow to look for a new release now, instead of at its daily run.
export async function checkNow(payload: Payload) {
  await dispatch(payload)
}

// Starts installing the waiting update, if it's ready. The workflow checks again before merging.
export async function installUpdate(payload: Payload, user: Someone, headers?: Headers) {
  const state = await updatesState(payload, { fresh: true })
  if (state.workflow !== 'on')
    throw new UpdateError(
      "This site's updates workflow can't install from here yet. Overview shows how to replace it.",
      409,
    )
  if (!state.pull) throw new UpdateError('No update is waiting. Check for updates first.', 409)
  if (state.pull.state !== 'ready') throw new UpdateError(state.pull.reasons.join(' '), 409)
  await dispatch(payload, { install: 'true', requested_by: nameOf(user) })
  await db(payload).execute(sql`
    UPDATE designos_update_access
    SET install_tag = ${state.pull.tag}, install_at = now(), install_by = ${nameOf(user)}
    WHERE id = 1`)
  await audit(payload, {
    action: 'update-installed',
    summary: `Started installing Design OS ${state.pull.tag} (pull request #${state.pull.number})`,
    actor: user,
    headers,
    alert: true,
  })
  return state.pull.tag
}
