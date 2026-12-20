import { spawn } from 'node:child_process'
import { existsSync, readFileSync, mkdirSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs'
import { parseEnv } from 'node:util'
import { randomBytes } from 'node:crypto'
import path from 'node:path'
import os from 'node:os'
import { providerDetail, setupFailure } from './recovery.mjs'

// Quote a value so node:util parseEnv returns it unchanged (it does not unescape \").
// Node versions Payload supports: ^22.23.5 || ^24.22.3 || >=26.13.1 (kept in step with package.json).
export function supportedNode(version) {
  const [major, minor, patch] = String(version).replace(/^v/, '').split('.').map(Number)
  const atLeast = (m, p) => minor > m || (minor === m && patch >= p)
  if (major === 22) return atLeast(23, 5)
  if (major === 24) return atLeast(22, 3)
  if (major === 26) return atLeast(13, 1)
  return major > 26
}

export function envLine(value) {
  const text = String(value)
  if (/[\r\n]/.test(text)) return null
  if (!text.includes("'")) return `'${text}'`
  if (!text.includes('"')) return `"${text}"`
  if (!text.includes('`')) return `\`${text}\``
  return null
}
// Neon makes each code preview its own copy of the live database only when its link to the
// Vercel project asks it to: "Create Database Branch For Deployment" → Preview, which needs
// "Require Active Resource Before Deploy". Vercel's storage API holds that as `deployments`.
export const previewCopies = {
  required: true,
  actions: [{ slug: 'Neon', environments: ['preview'] }],
}
// Never Production too: every live deploy would then start from a fresh copy.
export const previewCopiesOn = (deployments) =>
  deployments?.required === true &&
  (deployments.actions || []).some(
    (action) => /neon/i.test(action.slug || '') && action.environments?.includes('preview'),
  ) &&
  !(deployments.actions || []).some((action) => action.environments?.includes('production'))

export const envFileText = (values) =>
  Object.entries(values)
    .map(([key, value]) => {
      const line = envLine(value)
      if (line === null) throw new Error(`${key} cannot be stored safely in an environment file.`)
      return `${key}=${line}`
    })
    .join('\n') + '\n'

const release = JSON.parse(readFileSync(new URL('./release.json', import.meta.url), 'utf8'))
const npmCLI =
  process.env.npm_execpath ||
  path.join(path.dirname(process.execPath), 'node_modules/npm/bin/npm-cli.js')
export function run(command, args, { cwd = process.cwd(), env = {}, input = '', onOutput } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd,
      env: { ...process.env, ...env },
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    })
    let output = ''
    for (const stream of [child.stdout, child.stderr])
      stream.on('data', (chunk) => {
        output += chunk
        onOutput?.(String(chunk))
      })
    child.on('error', () =>
      reject(
        new Error(`Cannot run ${path.basename(command)}. Install Git and Node.js, then retry.`),
      ),
    )
    child.on('close', (code) =>
      code
        ? reject(
            Object.assign(new Error('The provider command did not complete.'), {
              providerOutput: output,
            }),
          )
        : resolve(output),
    )
    child.stdin.end(input)
  })
}
export function validateSetup(data) {
  if (!/^[a-z0-9](?:[a-z0-9-]{0,46}[a-z0-9])?$/.test(data.name || ''))
    throw new Error(
      'Use a site name containing lowercase letters, numbers and hyphens (up to 48 characters).',
    )
  if (!/^[a-zA-Z0-9][a-zA-Z0-9-]{0,38}$/.test(data.owner || ''))
    throw new Error('Choose a GitHub owner.')
  if (!/^[a-zA-Z0-9_-]+$/.test(data.team || '')) throw new Error('Choose a Vercel team.')
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email || ''))
    throw new Error('Enter an administrator email.')
  if (typeof data.password !== 'string' || data.password.length < 16)
    throw new Error('Use an administrator password of at least 16 characters.')
  if (envLine(data.password) === null)
    throw new Error(
      'Passwords can use any two of \' " ` but not all three, and cannot contain line breaks.',
    )
  if (!['lhr1', 'iad1', 'fra1', 'syd1', 'sin1', 'pdx1', 'cle1', 'gru1'].includes(data.region))
    throw new Error('Choose a supported region.')
  if (!data.approved) throw new Error('Review and approve the listed resources first.')
  const folder = path.resolve(data.folder || path.join(process.cwd(), data.name))
  if (folder === path.parse(folder).root)
    throw new Error('Choose a website folder, not the filesystem root.')
  return { ...data, folder }
}
export function createWorkflow({ execute = run, fetcher = fetch, retryDelay = 20000 } = {}) {
  let githubToken = ''
  let busy = false
  let current = {
    step: 'connect',
    message: 'Connect your accounts to begin.',
    events: [],
    github: null,
    teams: [],
    authURL: null,
    result: null,
    error: null,
    failure: null,
  }
  const update = (message) => {
    current.message = message
    current.events = [...current.events.slice(-30), message]
  }
  const npm = (args, options) => execute(process.execPath, [npmCLI, ...args], options)
  const vercel = (args, options) =>
    npm(['exec', '--yes', '--package=vercel@59.16.0', '--', 'vercel', ...args], options)
  const github = async (method, endpoint, body) => {
    const response = await fetcher(`https://api.github.com${endpoint}`, {
      method,
      headers: {
        Authorization: `Bearer ${githubToken}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    const value = await response.json()
    if (!response.ok) throw new Error(`GitHub: ${value.message || response.status}`)
    return value
  }
  // The first push is about 2 MB. Git sends anything over its 1 MB buffer in chunks, which
  // GitHub rejected from macOS with HTTP 400; one larger buffer sends it in one request.
  const pushOptions = ['-c', 'http.postBuffer=157286400']
  const gitEnv = () => ({
    GIT_TERMINAL_PROMPT: '0',
    GIT_CONFIG_COUNT: '1',
    GIT_CONFIG_KEY_0: 'http.https://github.com/.extraheader',
    GIT_CONFIG_VALUE_0: `AUTHORIZATION: basic ${Buffer.from(`x-access-token:${githubToken}`).toString('base64')}`,
  })
  const status = () => ({
    ...current,
    busy,
    version: release.version,
    defaultFolder: process.cwd(),
  })
  async function connect(data = {}) {
    if (busy) throw new Error('Wait for the current step to finish.')
    if (data.githubToken) githubToken = data.githubToken.trim()
    if (!githubToken) {
      try {
        const credential = await execute('git', ['credential', 'fill'], {
          input: 'protocol=https\nhost=github.com\n\n',
          env: { GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' },
        })
        githubToken =
          credential
            .split('\n')
            .find((line) => line.startsWith('password='))
            ?.slice(9)
            .trim() || ''
      } catch {}
    }
    if (!githubToken)
      throw new Error(
        'Connect GitHub using the temporary token field, or sign in with GitHub CLI first.',
      )
    const user = await github('GET', '/user')
    const orgs = await github('GET', '/user/orgs').catch(() => [])
    if (!Number.isSafeInteger(user.id))
      throw new Error('GitHub did not return an account identity.')
    current.github = {
      id: user.id,
      login: user.login,
      owners: [user.login, ...orgs.map((org) => org.login)],
    }
    try {
      const output = await vercel(['teams', 'ls', '--json'])
      const start = output.indexOf('{')
      const end = output.lastIndexOf('}')
      const value = JSON.parse(output.slice(start, end + 1))
      current.teams = value.teams || value
      if (!Array.isArray(current.teams)) throw new Error('No teams')
    } catch {
      current.teams = []
      current.message = 'GitHub connected. Sign in to Vercel, then refresh accounts.'
      return
    }
    update('Accounts connected. Choose the website details.')
    current.step = 'details'
  }
  function loginVercel() {
    if (busy) throw new Error('Wait for the current step to finish.')
    busy = true
    current.error = null
    update('Complete Vercel sign-in in your browser.')
    vercel(['login'], {
      onOutput: (chunk) => {
        const url = chunk.match(/https:\/\/(?:vercel\.com|vercel\.link)\/[^\s\u001b]+/)
        if (url) current.authURL = url[0]
      },
    })
      .then(() => {
        current.authURL = null
        update('Vercel connected. Refresh accounts to continue.')
      })
      .catch(() => {
        current.error = 'Vercel sign-in did not finish. Retry sign-in.'
      })
      .finally(() => {
        busy = false
      })
  }
  function install(input) {
    if (busy) throw new Error('Setup is already running.')
    if (!current.github || !current.teams.some((team) => team.slug === input.team))
      throw new Error('Refresh and choose your connected accounts first.')
    const data = validateSetup(input)
    if (!current.github.owners.includes(data.owner))
      throw new Error('Choose a connected GitHub owner.')
    const statePath = path.join(data.folder, '.designos/setup.json')
    if (existsSync(data.folder) && !existsSync(statePath))
      throw new Error(
        'This folder already exists and is not a resumable Design OS setup. Choose a new folder. Existing files will not be overwritten.',
      )
    busy = true
    current.error = null
    current.failure = null
    current.authURL = null
    current.step = 'install'
    current.details = Object.fromEntries(
      ['name', 'owner', 'team', 'region', 'folder', 'email'].map((key) => [key, data[key]]),
    )
    executeInstall(data, statePath)
      .catch((error) => {
        current.failure ||= setupFailure(current.message, error, data)
        const detail = providerDetail(error)
        if (detail)
          console.error(`\n${current.failure.step} did not finish. The service said:\n${detail}\n`)
        current.authURL = current.failure.actionURL
        current.error = `${current.failure.reason} ${current.failure.recovery}`
        current.step = 'paused'
        update(`Setup paused: ${current.failure.step}`)
      })
      .finally(() => {
        busy = false
      })
  }
  async function executeInstall(data, statePath) {
    let state = existsSync(statePath)
      ? JSON.parse(readFileSync(statePath, 'utf8'))
      : {
          version: release.version,
          createdAt: new Date().toISOString(),
          name: data.name,
          owner: data.owner,
          team: data.team,
          region: data.region,
          steps: {},
        }
    for (const key of ['name', 'owner', 'team', 'region'])
      if (state[key] !== data[key])
        throw new Error(
          'This folder belongs to another setup. Use its original details or choose a new folder.',
        )
    mkdirSync(path.dirname(statePath), { recursive: true })
    const save = () => writeFileSync(statePath, JSON.stringify(state, null, 2), { mode: 0o600 })
    save()
    const step = async (name, fn) => {
      if (state.steps[name]) return
      update(name)
      try {
        const result = await fn()
        state.steps[name] = result && typeof result === 'object' ? result : true
        delete state.failure
        save()
      } catch (error) {
        current.failure = setupFailure(name, error, data)
        state.failure = current.failure
        save()
        throw error
      }
    }
    const options = { cwd: data.folder }
    const vc = (args, extra = {}) =>
      vercel([...args, '--scope', data.team], { ...options, ...extra })
    const vcJSON = async (args) => {
      const output = await vc(args)
      return JSON.parse(output.slice(output.indexOf('{'), output.lastIndexOf('}') + 1))
    }
    const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
    // Vercel's API through its CLI, which takes a JSON body only as a file. Callers read the
    // setting back, so a refused change is caught there.
    const patch = async (endpoint, body) => {
      const input = path.join(data.folder, '.designos', 'vercel-change.json')
      writeFileSync(input, JSON.stringify(body), { mode: 0o600 })
      try {
        await vc(['api', endpoint, '--method', 'PATCH', '--input', input, '--raw']).catch(() => {})
      } finally {
        rmSync(input, { force: true })
      }
    }
    // A database Neon has only just created can refuse its first queries while it starts. Each
    // migration runs in its own transaction and is recorded once done, and site setup stops once
    // its administrator exists, so trying again is safe.
    const retrying = async (action, tries = 3) => {
      for (let attempt = 1; ; attempt++)
        try {
          return await action()
        } catch (error) {
          if (attempt >= tries) throw error
          await pause(retryDelay)
        }
    }
    // The link between the Vercel project and its Neon database.
    const databaseLink = async () => {
      const project = await vcJSON(['api', `/v9/projects/${data.name}`, '--raw'])
      const { stores = [] } = await vcJSON(['api', '/v1/storage/stores', '--raw'])
      for (const store of stores)
        if (store.type === 'integration' && store.product?.slug === 'neon')
          for (const link of store.projectsMetadata || [])
            if (link.projectId === project.id) return { store: store.id, link }
      throw new Error('Your Neon database is not connected to the Vercel project.')
    }
    const deploy = async (flags = []) => {
      const output = await vc(['deploy', ...flags, '--yes', '--no-wait'])
      const urls = output.match(/https:\/\/[a-z0-9-]+\.vercel\.app/g)
      if (!urls?.length)
        throw new Error(
          'Vercel did not return a deployment address. Inspect the project before retrying.',
        )
      const deadline = Date.now() + 20 * 60 * 1000
      while (Date.now() < deadline) {
        const details = await vc(['inspect', urls.at(-1), '--json'])
        const info = JSON.parse(details.slice(details.indexOf('{'), details.lastIndexOf('}') + 1))
        const status = info.readyState || info.status
        if (status === 'READY') return info
        if (status === 'BLOCKED')
          throw new Error(
            'Vercel blocked deployment. Make sure the connected GitHub account can deploy to the selected Vercel team, then resume.',
          )
        if (['ERROR', 'CANCELED'].includes(status))
          throw new Error(
            'Deployment failed. Review the build log in Vercel, correct the issue, then resume.',
          )
        await new Promise((resolve) => setTimeout(resolve, 5000))
      }
      throw new Error('Deployment is still pending. Check Vercel before resuming setup.')
    }
    await step('Download Design OS', async () => {
      const temp = mkdtempSync(path.join(os.tmpdir(), 'design-os-source-'))
      await execute('git', [
        'clone',
        '--depth',
        '1',
        '--branch',
        release.ref,
        release.repository,
        temp,
      ])
      const destination = path.join(temp, 'exported')
      await execute(process.execPath, [path.join(temp, 'scripts/export-starter.mjs'), destination])
      const baselinePath = path.join(destination, 'designos-installation.json')
      const baseline = JSON.parse(readFileSync(baselinePath, 'utf8'))
      baseline.installedAt = state.createdAt
      writeFileSync(baselinePath, JSON.stringify(baseline, null, 2) + '\n')
      const { readdirSync } = await import('node:fs')
      const copy = (from, to) => {
        mkdirSync(to, { recursive: true })
        for (const item of readdirSync(from, { withFileTypes: true })) {
          const source = path.join(from, item.name),
            target = path.join(to, item.name)
          if (item.isDirectory()) copy(source, target)
          else if (existsSync(target)) {
            if (!readFileSync(source).equals(readFileSync(target)))
              throw new Error(
                `Existing file differs: ${item.name}. Choose a new folder; it was not overwritten.`,
              )
          } else writeFileSync(target, readFileSync(source))
        }
      }
      copy(destination, data.folder)
      return { commit: (await execute('git', ['rev-parse', 'HEAD'], { cwd: temp })).trim() }
    })
    await step('Create your private GitHub repository', async () => {
      const endpoint =
        data.owner === current.github.login ? '/user/repos' : `/orgs/${data.owner}/repos`
      const repository = await github('POST', endpoint, {
        name: data.name,
        private: true,
        description: 'Website built with Design OS',
        auto_init: false,
      })
      return { url: repository.html_url, cloneURL: repository.clone_url }
    })
    const repository = state.steps['Create your private GitHub repository']
    await step('Initialize your website repository', async () => {
      await execute('git', ['init', '-b', 'main'], options)
      await execute('git', ['config', 'user.name', current.github.login], options)
      await execute(
        'git',
        [
          'config',
          'user.email',
          `${current.github.id}+${current.github.login}@users.noreply.github.com`,
        ],
        options,
      )
      await execute('git', ['remote', 'add', 'origin', repository.cloneURL], options)
    })
    await step('Commit your website foundation', async () => {
      writeFileSync(
        path.join(data.folder, 'site-workspace.json'),
        JSON.stringify({ repositoryUrl: repository.url, foundationBranch: 'main' }, null, 2) + '\n',
      )
      await execute('git', ['add', '.'], options)
      await execute('git', ['commit', '-m', 'Create independent Design OS website'], options)
    })
    await step('Push your website foundation', async () => {
      await execute('git', [...pushOptions, 'push', '-u', 'origin', 'main'], {
        ...options,
        env: gitEnv(),
      })
    })
    await step('Create your Vercel project', () => vc(['project', 'add', data.name]))
    await step('Link your Vercel project', () => vc(['link', '--yes', '--project', data.name]))
    await step('Connect automatic branch previews', () =>
      vc(['git', 'connect', repository.cloneURL, '--yes']),
    )
    await step('Verify automatic branch previews', async () => {
      const linked = async () => {
        const output = await vc(['api', `/v9/projects/${data.name}`, '--raw'])
        const project = JSON.parse(output.slice(output.indexOf('{'), output.lastIndexOf('}') + 1))
        return (
          project.link?.type === 'github' &&
          project.link.org?.toLowerCase() === data.owner.toLowerCase() &&
          project.link.repo?.toLowerCase() === data.name.toLowerCase()
        )
      }
      if (!(await linked())) {
        // Some CLI failures are printed as warnings with exit code zero.
        await vc(['git', 'connect', repository.cloneURL, '--yes'])
        if (!(await linked()))
          throw new Error('Vercel has not linked the requested GitHub repository.')
      }
    })
    // `vercel project add` makes projects with deployments from Git switched off (seen
    // 2026-12-20), so no pull request, update included, would get a code preview.
    await step('Build a code preview for every GitHub branch', async () => {
      const on = async () =>
        (await vcJSON(['api', `/v9/projects/${data.name}`, '--raw'])).gitProviderOptions
          ?.createDeployments !== 'disabled'
      if (await on()) return
      await patch(`/v9/projects/${data.name}`, {
        gitProviderOptions: { createDeployments: 'enabled' },
      })
      if (!(await on())) throw new Error('Vercel did not turn on deployments from GitHub.')
    })
    await step('Install application dependencies', () => npm(['ci'], options))
    // One database. The live site uses it; each code preview gets its own copy, a Neon branch
    // made for that deployment (turned on below), so previews never share a database or change
    // live content. Until then a preview stops before touching it (src/lib/database-identity.mjs).
    await step('Create your database', () =>
      vc([
        'integration',
        'add',
        'neon',
        '--name',
        `${data.name}-db`,
        '--plan',
        'free_v3',
        '--metadata',
        `region=${data.region}`,
        '--metadata',
        'auth=false',
        '--environment',
        'production',
        '--environment',
        'preview',
        '--no-env-pull',
        '--non-interactive',
      ]),
    )
    // Vercel's CLI has no command for this setting. Setup sets it through the storage API the CLI
    // itself uses for database links, then reads it back. If Vercel refuses, setup pauses with the
    // steps to tick it by hand (installer/recovery.mjs), and Resume checks it again.
    await step('Turn on a database copy for each code preview', async () => {
      const { store, link } = await databaseLink()
      if (previewCopiesOn(link.deployments)) return
      await patch(`/v1/storage/stores/${store}/connections/${link.id}`, {
        deployments: previewCopies,
      })
      if (!previewCopiesOn((await databaseLink()).link.deployments))
        throw new Error('Vercel did not turn on a database copy for each code preview.')
    })
    for (const environment of ['production', 'preview']) {
      await step(`Create ${environment} upload storage`, () =>
        vc([
          'blob',
          'create-store',
          `${data.name}-${environment}`,
          '--access',
          'public',
          '--environment',
          environment,
          '--region',
          data.region,
          '--yes',
        ]),
      )
      const envFile = path.join(data.folder, `.env.${environment}.local`)
      await step(`Configure ${environment}`, async () => {
        let values = existsSync(envFile) ? parseEnv(readFileSync(envFile, 'utf8')) : {}
        if (!values.PAYLOAD_SECRET) {
          await vc(['env', 'pull', envFile, '--environment', environment, '--yes'])
          values = parseEnv(readFileSync(envFile, 'utf8'))
        }
        if (!values.DATABASE_URL || !values.BLOB_READ_WRITE_TOKEN)
          throw new Error(
            'Database or upload credentials are missing. Connect both resources to the selected environment.',
          )
        // A code preview has no database of its own until it is deployed, so this computer's
        // preview settings name none: never the live one, which Vercel lists until then.
        if (environment === 'preview')
          for (const key of Object.keys(values))
            if (/^(DATABASE_|POSTGRES_|PG|NEON_)/.test(key)) delete values[key]
        Object.assign(values, {
          SITE_ENV: environment,
          ...(environment === 'production'
            ? {
                DATABASE_ENV: 'production',
                NEXT_PUBLIC_SERVER_URL: `https://${data.name}.vercel.app`,
                BOOTSTRAP_EMAIL: data.email,
                BOOTSTRAP_PASSWORD: data.password,
              }
            : // Each preview's copy of the database (src/lib/env-defaults.mjs).
              { DESIGNOS_PREVIEW_DATA: 'branch' }),
          PAYLOAD_SECRET: values.PAYLOAD_SECRET || randomBytes(48).toString('base64url'),
          CRON_SECRET: values.CRON_SECRET || randomBytes(32).toString('base64url'),
          AI_ENABLED: 'false',
          DB_PUSH: 'false',
        })
        writeFileSync(envFile, envFileText(values), { mode: 0o600 })
        for (const key of [
          'SITE_ENV',
          'DATABASE_ENV',
          'DESIGNOS_PREVIEW_DATA',
          'PAYLOAD_SECRET',
          'CRON_SECRET',
          'NEXT_PUBLIC_SERVER_URL',
          'AI_ENABLED',
          'DB_PUSH',
        ].filter((key) => values[key] !== undefined))
          await vc(
            [
              'env',
              'add',
              key,
              environment,
              '--yes',
              '--force',
              ...(key.includes('SECRET') || key.includes('PASSWORD') ? ['--sensitive'] : []),
            ],
            { input: values[key] },
          )
      })
    }
    await step('Verify resource separation', async () => {
      const live = parseEnv(readFileSync(path.join(data.folder, '.env.production.local'), 'utf8'))
      const preview = parseEnv(readFileSync(path.join(data.folder, '.env.preview.local'), 'utf8'))
      if (
        preview.DATABASE_URL ||
        live.BLOB_READ_WRITE_TOKEN === preview.BLOB_READ_WRITE_TOKEN ||
        live.PAYLOAD_SECRET === preview.PAYLOAD_SECRET
      )
        throw new Error('Preview and Production must have different resources and signing secrets.')
    })
    // Only the live database is prepared: each code preview starts from a copy of it.
    for (const environment of ['production']) {
      const envFile = path.join(data.folder, `.env.${environment}.local`)
      await step(`Prepare ${environment} database`, async () => {
        const values = parseEnv(readFileSync(envFile, 'utf8'))
        await retrying(() =>
          execute(
            process.execPath,
            [path.join(data.folder, 'node_modules/payload/bin.js'), 'migrate'],
            { ...options, env: values, input: 'y\n' },
          ),
        )
        await retrying(() =>
          execute(
            process.execPath,
            [path.join(data.folder, 'node_modules/tsx/dist/cli.mjs'), 'scripts/initialize-site.ts'],
            { ...options, env: { ...values, SETUP_SITE_NAME: data.name } },
          ),
        )
      })
      await step(`Connect ${environment} AI access`, async () => {
        const values = parseEnv(readFileSync(envFile, 'utf8'))
        await execute(
          process.execPath,
          [
            path.join(data.folder, 'node_modules/tsx/dist/cli.mjs'),
            'scripts/ai-client.ts',
            'connect',
          ],
          { ...options, env: { ...values, DESIGNOS_AI_PROFILE: environment } },
        )
      })
    }
    await step('Deploy your unpublished website', async () => {
      const info = await deploy(['--prod'])
      const aliases = (info.alias || info.aliases || [])
        .map((alias) => (typeof alias === 'string' ? alias : alias.alias))
        .filter((alias) => typeof alias === 'string' && /^[a-z0-9.-]+\.vercel\.app$/.test(alias))
      if (!aliases.length)
        throw new Error(
          'No stable site address was assigned. Check Vercel project domains before resuming.',
        )
      return { url: `https://${aliases.sort((a, b) => a.length - b.length)[0]}` }
    })
    const siteURL = state.steps['Deploy your unpublished website'].url
    await step('Set the assigned website address', async () => {
      // Code-testing deployments derive their own address from VERCEL_BRANCH_URL/VERCEL_URL.
      await vc(['env', 'add', 'NEXT_PUBLIC_SERVER_URL', 'production', '--yes', '--force'], {
        input: siteURL,
      })
      await deploy(['--prod'])
    })
    // Neon copies the database only for previews Vercel builds from a GitHub push, not for ones
    // deployed from this computer (tested 2026-12-20), so the test preview is a short-lived branch.
    // Vercel skips a pushed commit it has already deployed, and the live site was deployed from
    // this one, so the branch gets an empty commit of its own; main and this folder are unchanged.
    // Each attempt uses a new branch name, so a retry never finds an earlier attempt's deployment.
    await step('Deploy the code testing environment', async () => {
      const project = await vcJSON(['api', `/v9/projects/${data.name}`, '--raw'])
      const branch = `designos-setup-check-${Date.now().toString(36)}`
      const push = (args) =>
        execute('git', [...pushOptions, 'push', ...args], { ...options, env: gitEnv() })
      const commit = (
        await execute(
          'git',
          ['commit-tree', 'HEAD^{tree}', '-p', 'HEAD', '-m', 'Check code previews'],
          options,
        )
      ).trim()
      await push(['origin', `${commit}:refs/heads/${branch}`])
      try {
        const startBy = Date.now() + 5 * 60 * 1000
        const deadline = Date.now() + 25 * 60 * 1000
        while (Date.now() < deadline) {
          const { deployments = [] } = await vcJSON([
            'api',
            `/v6/deployments?projectId=${project.id}&limit=20`,
            '--raw',
          ])
          const preview = deployments.find((item) => item.meta?.githubCommitRef === branch)
          const status = preview?.state || preview?.readyState
          if (status === 'READY') {
            // Removing it also removes its database copy.
            await vc(['remove', preview.url, '--yes']).catch(() => {})
            return { checked: branch }
          }
          if (status === 'BLOCKED')
            throw new Error(
              'Vercel blocked deployment. Make sure the connected GitHub account can deploy to the selected Vercel team, then resume.',
            )
          if (['ERROR', 'CANCELED'].includes(status))
            throw new Error(`The code preview from the ${branch} branch failed to deploy.`)
          if (!preview && Date.now() > startBy)
            throw new Error('Vercel did not start a code preview from GitHub.')
          await pause(5000)
        }
        throw new Error('Deployment is still pending. Check Vercel before resuming setup.')
      } finally {
        await push(['origin', '--delete', branch]).catch(() => {})
      }
    })
    await step('Verify your editor', async () => {
      const response = await fetcher(`${siteURL}/admin/login`)
      if (!response.ok)
        throw new Error(
          'The editor could not be verified. Check the deployment and Vercel access protection, then resume.',
        )
    })
    await step('Remove temporary bootstrap credentials', async () => {
      for (const environment of ['production', 'preview']) {
        const filename = path.join(data.folder, `.env.${environment}.local`)
        const values = parseEnv(readFileSync(filename, 'utf8'))
        delete values.BOOTSTRAP_EMAIL
        delete values.BOOTSTRAP_PASSWORD
        values.NEXT_PUBLIC_SERVER_URL = siteURL
        writeFileSync(filename, envFileText(values), { mode: 0o600 })
      }
    })
    await step('Record your completed setup', async () => {
      writeFileSync(
        path.join(data.folder, 'IMPLEMENTATION_STATUS.md'),
        `# Website setup status\n\nDesign OS ${release.version} was installed into this independent website.\n\n- Repository: ${repository.url}\n- Admin: ${siteURL}/admin\n- Saved content Preview: ${siteURL}/preview\n- Live: ${siteURL}\n- Each code preview gets its own copy of the live database (a Neon branch made for that deployment), so previews never share a database or change live content. Production and code previews have separate upload stores and signing secrets. Migrations and initial administrator creation completed. The editor URL responded successfully.\n- No company website design has begun. Live starts on Coming soon until publication from the admin.\n- Configure your company identity, content, branding, email delivery and recovery arrangements. Run your own design and launch checks.\n\nRead START_HERE.md and AI_SITE_CONTRACT.md before making changes. Never copy another environment's database over this site's content.\n`,
      )
      const changed = await execute(
        'git',
        ['status', '--porcelain', '--', 'IMPLEMENTATION_STATUS.md'],
        options,
      )
      if (changed.trim()) {
        await execute('git', ['add', 'IMPLEMENTATION_STATUS.md'], options)
        await execute('git', ['commit', '-m', 'Record completed website setup'], options)
      }
      await execute('git', [...pushOptions, 'push', 'origin', 'main'], {
        ...options,
        env: gitEnv(),
      })
    })
    current.result = {
      folder: data.folder,
      repository: repository.url,
      admin: `${siteURL}/admin`,
      preview: `${siteURL}/preview`,
      live: siteURL,
    }
    current.step = 'done'
    update(
      'Your independent website is ready. Live shows Coming soon until you publish from the admin.',
    )
    githubToken = ''
  }
  return { status, connect, loginVercel, install }
}
