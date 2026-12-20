import test from 'node:test'
import assert from 'node:assert/strict'
import { startWizard } from '../server.mjs'
import { validateSetup, createWorkflow } from '../workflow.mjs'
import { existsSync, mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { hash, planUpgrade } from '../../scripts/upgrade.mjs'
import { providerDetail, setupFailure } from '../recovery.mjs'

test('recovery explains known failures without leaking provider output', () => {
  const data = { owner: 'owner', name: 'site', team: 'team' }
  const terms = setupFailure(
    'Create production database',
    {
      providerOutput:
        'secret=NEVER_SHOW https://vercel.com/team/~/integrations/accept-terms/neon?source=cli',
    },
    data,
  )
  assert.match(terms.reason, /terms/)
  assert(!JSON.stringify(terms).includes('NEVER_SHOW'))
  assert.match(terms.actionURL, /^https:\/\/vercel.com\//)
  const network = setupFailure(
    'Download Design OS',
    { providerOutput: 'token=NEVER_SHOW ECONNRESET' },
    data,
  )
  assert.match(network.recovery, /internet connection/)
  assert(!JSON.stringify(network).includes('NEVER_SHOW'))
})

test('a refused push is explained, and the terminal copy hides credentials', () => {
  const data = { owner: 'owner', name: 'site', team: 'team' }
  const push = (output) =>
    setupFailure('Push your website foundation', { providerOutput: output }, data)
  const scope = push(
    '! [remote rejected] main -> main (refusing to allow an OAuth App to create or update workflow `.github/workflows/ci.yml` without `workflow` scope)',
  )
  assert.match(scope.reason, /workflow permission/)
  assert.match(scope.actionURL, /scopes=repo,workflow/)
  assert.match(push('error: RPC failed; HTTP 400 curl 22').recovery, /http\.postBuffer/)
  assert.match(push('remote: error: GH013: Repository rule violations').reason, /push protection/)
  assert.match(
    push('remote: Permission to owner/site.git denied to someone.').recovery,
    /owner\/site/,
  )
  // The final push, when setup is recorded, is explained the same way.
  assert.match(
    setupFailure('Record your completed setup', { providerOutput: 'RPC failed; HTTP 400' }, data)
      .reason,
    /refused the upload/,
  )
  // Other steps keep their own explanations.
  assert.doesNotMatch(
    setupFailure('Create your database', { providerOutput: 'HTTP 400' }, data).reason,
    /upload/,
  )
  const detail = providerDetail({
    providerOutput: [
      'Enumerating objects: 1095, done.',
      'AUTHORIZATION: basic eC1hY2Nlc3MtdG9rZW46Z2hwX3NlY3JldA==',
      'pushing with ghp_NEVERSHOW123 and github_pat_NEVER_SHOW_456',
      'remote https://user:NEVERSHOWPW@github.com/owner/site.git',
      'BLOB_READ_WRITE_TOKEN=NEVERSHOW_blob',
      '\u001b[31merror: RPC failed; HTTP 400 curl 22\u001b[0m',
    ].join('\n'),
  })
  assert.match(detail, /error: RPC failed; HTTP 400 curl 22$/)
  for (const secret of ['eC1hY2Nl', 'NEVERSHOW', 'NEVER_SHOW', '\u001b'])
    assert(!detail.includes(secret), secret)
  assert.equal(providerDetail({}), '')
  // A failed migration: the stack and the long SQL would otherwise push the error itself out.
  const migration = providerDetail({
    providerOutput: [
      'ERROR: Error running migration 20260913_090945_initial. Rolling back.',
      'error: Endpoint is waking up',
      `Failed query: ${'CREATE TABLE "users" (...); '.repeat(400)}`,
      ...Array.from({ length: 20 }, (_, i) => `    at frame${i} (session.ts:${i})`),
    ].join('\n'),
  })
  assert.match(migration, /Endpoint is waking up/)
  assert.doesNotMatch(migration, /\bat frame/)
  assert(migration.split('\n').every((line) => line.length <= 301))
})

test('setup rejects shell-like names, weak credentials and missing resource approval', () => {
  const good = {
    name: 'my-site',
    owner: 'my-owner',
    team: 'my-team',
    email: 'me@example.test',
    password: 'long-test-password-123',
    region: 'lhr1',
    approved: true,
  }
  assert.equal(validateSetup(good).name, 'my-site')
  for (const change of [
    { name: 'bad;echo token' },
    { name: '../existing' },
    { owner: '-flag' },
    { password: 'short' },
    { approved: false },
    { region: 'unknown' },
  ])
    assert.throws(() => validateSetup({ ...good, ...change }))
})
test('upgrades preserve site changes and stop on conflicting upstream edits', () => {
  assert.equal(hash(Buffer.from('code\r\n'), 'app.ts'), hash(Buffer.from('code\n'), 'app.ts'))
  assert.notEqual(
    hash(Buffer.from('code\r\n'), 'file.bin'),
    hash(Buffer.from('code\n'), 'file.bin'),
  )
  const baseline = { 'core.ts': 'a', 'custom.ts': 'b', 'removed.ts': 'c' }
  assert.deepEqual(
    planUpgrade(
      baseline,
      { 'core.ts': 'a', 'custom.ts': 'mine', 'removed.ts': 'c' },
      { 'core.ts': 'new', 'custom.ts': 'b' },
    ),
    {
      changes: [
        { path: 'core.ts', action: 'write' },
        { path: 'removed.ts', action: 'remove' },
      ],
      conflicts: [],
    },
  )
  const conflict = planUpgrade(
    baseline,
    { 'core.ts': 'mine', 'custom.ts': 'b', 'removed.ts': 'c' },
    { 'core.ts': 'new', 'custom.ts': 'b', 'removed.ts': 'c' },
  )
  assert.deepEqual(conflict.conflicts, ['core.ts'])
  assert.equal(conflict.changes.length, 0)
})
test('wizard requires its launch token, rejects cross-origin requests and exposes no filesystem routes', async () => {
  let calls = 0
  const workflow = {
    status: () => ({ message: 'Ready' }),
    connect: async () => {
      calls++
    },
    install: () => {
      calls++
    },
    loginVercel: () => {
      calls++
    },
  }
  const { server, origin, token } = await startWizard({ openBrowser: false, workflow })
  try {
    assert.equal((await fetch(`${origin}/api/status`)).status, 401)
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
    assert.equal(
      (
        await fetch(`${origin}/api/install`, {
          method: 'POST',
          headers: { ...headers, Origin: 'https://attacker.example' },
          body: '{}',
        })
      ).status,
      403,
    )
    assert.equal(calls, 0)
    assert.equal(
      (
        await fetch(`${origin}/api/connect`, {
          method: 'POST',
          headers: { ...headers, Origin: origin },
          body: '{}',
        })
      ).status,
      200,
    )
    assert.equal(calls, 1)
    assert.equal((await fetch(`${origin}/.env`, { headers })).status, 404)
    const html = await (await fetch(origin)).text()
    assert(!html.includes(token))
  } finally {
    await new Promise((resolve) => server.close(resolve))
  }
})

for (const mode of [
  'success',
  'manual-copies',
  'preview-fails',
  'database-waking',
  'git-refused',
  'shared',
  'blocked',
  'github-access',
  'github-silent',
]) {
  // `shared`: Vercel gives Preview the live upload store, which setup must refuse.
  const sharedStore = mode === 'shared'
  test(`installer workflow: ${mode}`, async () => {
    const temp = mkdtempSync(path.join(os.tmpdir(), 'designos-installer-test-'))
    const commands = []
    let repositoryAccess = !['github-access', 'github-silent'].includes(mode)
    let repositoryCreates = 0
    // The Vercel project's link to its Neon database, and the code previews GitHub pushes build.
    let copies = undefined
    // `vercel project add` makes projects with deployments from Git switched off.
    let gitDeployments = 'disabled'
    let previewFails = mode === 'preview-fails'
    const pushedBranches = []
    // `database-waking`: a database Neon has just created refuses its first migration.
    let wakingRefusals = mode === 'database-waking' ? 1 : 0
    const execute = async (command, args, options = {}) => {
      commands.push({ command, args, options })
      if (args.includes('migrate') && wakingRefusals-- > 0)
        throw Object.assign(new Error('The provider command did not complete.'), {
          providerOutput: 'error: Endpoint is waking up',
        })
      if (args.includes('/v1/storage/stores'))
        return JSON.stringify({
          stores: [
            { id: 'store_blob', type: 'blob', projectsMetadata: [{ projectId: 'prj_test' }] },
            {
              id: 'store_neon',
              type: 'integration',
              product: { slug: 'neon' },
              projectsMetadata: [{ id: 'spc_test', projectId: 'prj_test', deployments: copies }],
            },
          ],
        })
      if (args.includes('PATCH') && args.includes('/v9/projects/test-site')) {
        const body = JSON.parse(readFileSync(args[args.indexOf('--input') + 1], 'utf8'))
        if (mode === 'git-refused') throw new Error('Forbidden')
        gitDeployments = body.gitProviderOptions.createDeployments
        return '{}'
      }
      if (args.includes('PATCH')) {
        assert(args.includes('/v1/storage/stores/store_neon/connections/spc_test'))
        const body = JSON.parse(readFileSync(args[args.indexOf('--input') + 1], 'utf8'))
        if (mode === 'manual-copies') throw new Error('Forbidden')
        copies = body.deployments
        return '{}'
      }
      if (args.some((arg) => arg.startsWith('/v6/deployments?projectId=prj_test')))
        return JSON.stringify({
          deployments: pushedBranches.map((branch) => ({
            url: `${branch}.vercel.app`,
            state: previewFails ? 'ERROR' : 'READY',
            meta: { githubCommitRef: branch },
          })),
        })
      if (args.includes('commit-tree')) return `check-commit-${commands.length}\n`
      const pushed = args.find((arg) => /^[\w-]+:refs\/heads\//.test(arg))
      // Vercel builds a pushed branch only while deployments from Git are on, and only for a
      // commit it hasn't deployed: the live site was deployed from HEAD.
      if (
        command === 'git' &&
        pushed &&
        gitDeployments === 'enabled' &&
        !pushed.startsWith('HEAD:')
      )
        pushedBranches.push(pushed.slice(pushed.indexOf(':refs/heads/') + ':refs/heads/'.length))
      if (
        mode === 'github-access' &&
        !repositoryAccess &&
        args.includes('connect') &&
        args.includes('git')
      )
        throw new Error('GitHub app needs repository access')
      if (args.includes('/v9/projects/test-site'))
        return JSON.stringify({
          id: 'prj_test',
          gitProviderOptions: { createDeployments: gitDeployments },
          link: repositoryAccess ? { type: 'github', org: 'test-owner', repo: 'test-site' } : null,
        })
      if (args.includes('credential')) return 'password=test-only-token\n'
      if (args.includes('teams')) return JSON.stringify({ teams: [{ slug: 'test-team' }] })
      if (args.some((arg) => arg.endsWith('export-starter.mjs'))) {
        mkdirSync(args[1], { recursive: true })
        writeFileSync(
          path.join(args[1], 'designos-installation.json'),
          JSON.stringify({ files: {} }),
        )
        writeFileSync(path.join(args[1], '.gitignore'), '.designos/\n.env*\n')
      }
      if (args.includes('rev-parse')) return 'test-commit'
      if (args.includes('pull') && args.includes('env')) {
        const environment = args[args.indexOf('--environment') + 1]
        const filename = args[args.indexOf('pull') + 1]
        // One database: until a preview deploys, Vercel lists the live one for Preview too.
        writeFileSync(
          filename,
          `DATABASE_URL=postgresql://test/live\nPOSTGRES_URL=postgresql://test/live\nPGHOST=test\nBLOB_READ_WRITE_TOKEN=${sharedStore ? 'same' : environment}-test-token\n`,
        )
      }
      if (args.includes('deploy')) return 'https://test-assigned.vercel.app'
      if (args.includes('inspect'))
        return JSON.stringify({
          readyState: mode === 'blocked' ? 'BLOCKED' : 'READY',
          alias: ['test-assigned.vercel.app'],
        })
      return ''
    }
    const fetcher = async (url, options = {}) => {
      if (options.method === 'POST' && url.endsWith('/repos')) repositoryCreates++
      const value = url.endsWith('/user')
        ? { id: 4242, login: 'test-owner' }
        : url.endsWith('/user/orgs')
          ? []
          : {
              html_url: 'https://github.com/test-owner/test-site',
              clone_url: 'https://github.com/test-owner/test-site.git',
            }
      return new Response(JSON.stringify(value), { status: 200 })
    }
    try {
      const workflow = createWorkflow({ execute, fetcher, retryDelay: 1 })
      await workflow.connect()
      const input = {
        name: 'test-site',
        owner: 'test-owner',
        team: 'test-team',
        email: 'owner@example.test',
        password: 'test-only-long-password',
        region: 'lhr1',
        approved: true,
        folder: path.join(temp, 'site'),
      }
      workflow.install(input)
      const deadline = Date.now() + 5000
      while (workflow.status().busy && Date.now() < deadline)
        await new Promise((resolve) => setTimeout(resolve, 10))
      assert.equal(workflow.status().busy, false)
      // Resuming in a fresh installer process, as after a pause, from the on-disk checkpoint.
      const resume = async () => {
        const resumed = createWorkflow({ execute, fetcher, retryDelay: 1 })
        await resumed.connect()
        resumed.install(input)
        const resumeDeadline = Date.now() + 5000
        while (resumed.status().busy && Date.now() < resumeDeadline)
          await new Promise((resolve) => setTimeout(resolve, 10))
        return resumed
      }
      // A code preview is only ever made from a GitHub push, never deployed from this computer:
      // Neon copies the database only for those.
      const noComputerPreviews = () =>
        assert(!commands.some(({ args }) => args.includes('deploy') && !args.includes('--prod')))
      // Setup switches on a database copy for each code preview itself, and checks it is on
      // before any code preview is made.
      const checksPreviewCopies = (done) => {
        assert.equal(done.status().step, 'done')
        assert.deepEqual(copies, {
          required: true,
          actions: [{ slug: 'Neon', environments: ['preview'] }],
        })
        const firstPreview = commands.findIndex(
          ({ command, args }) =>
            command === 'git' &&
            args.some((arg) => /^check-commit-\d+:refs\/heads\/designos-setup-check-/.test(arg)),
        )
        const lastCheck = commands.findLastIndex(({ args }) => args.includes('/v1/storage/stores'))
        assert(firstPreview > lastCheck, 'The setting is confirmed before the test preview')
        assert(!existsSync(path.join(temp, 'site', '.designos', 'vercel-change.json')))
        // Deployments from Git are switched on before the test preview is pushed.
        assert.equal(gitDeployments, 'enabled')
        // The test preview's branch and deployment (and with it the database copy) are removed.
        const branch = pushedBranches.at(-1)
        assert(commands.some(({ args }) => args.includes('--delete') && args.includes(branch)))
        assert(
          commands.some(
            ({ args }) => args.includes('remove') && args.includes(`${branch}.vercel.app`),
          ),
        )
        noComputerPreviews()
      }
      const migrations = commands.filter(({ args }) => args.includes('migrate'))
      // Every push sends in one request: GitHub refused the chunked first push from macOS.
      for (const { args } of commands.filter(
        ({ command, args }) => command === 'git' && args.includes('push'),
      ))
        assert.deepEqual(args.slice(0, 2), ['-c', 'http.postBuffer=157286400'])
      if (sharedStore) {
        assert.match(workflow.status().error, /different resources/)
        assert.equal(migrations.length, 0)
      } else if (['github-access', 'github-silent'].includes(mode)) {
        assert.match(workflow.status().error, /Allow the Vercel GitHub app/)
        assert.equal(workflow.status().authURL, 'https://github.com/settings/installations')
        assert.equal(workflow.status().step, 'paused')
        const failedStep =
          mode === 'github-access'
            ? 'Connect automatic branch previews'
            : 'Verify automatic branch previews'
        assert.equal(workflow.status().failure.step, failedStep)
        assert.equal(migrations.length, 0, 'Permissions are checked before provisioning databases')
        assert(!commands.some(({ args }) => args.includes('integration')))
        const checkpoint = JSON.parse(readFileSync(path.join(temp, 'site', '.designos/setup.json')))
        assert.equal(checkpoint.failure.step, failedStep)
        repositoryAccess = true
        const resumed = await resume()
        checksPreviewCopies(resumed)
        assert.equal(resumed.status().error, null)
        assert.equal(resumed.status().failure, null)
        assert.equal(repositoryCreates, 1)
        assert.equal(commands.filter(({ args }) => args.includes('migrate')).length, 1)
        assert.equal(commands.filter(({ args }) => args.includes('scripts/ai-client.ts')).length, 1)
      } else if (mode === 'blocked') {
        assert.match(workflow.status().error, /connected GitHub account/)
        assert.equal(workflow.status().result, null)
      } else if (mode === 'manual-copies') {
        // Vercel refuses the setting: setup pauses with the steps, before any code preview.
        assert.equal(workflow.status().step, 'paused')
        assert.equal(
          workflow.status().failure.step,
          'Turn on a database copy for each code preview',
        )
        assert.match(workflow.status().error, /Require Active Resource Before Deploy/)
        assert.match(workflow.status().error, /Create Database Branch For Deployment, tick Preview/)
        assert.equal(workflow.status().authURL, 'https://vercel.com/test-team/test-site/stores')
        assert.equal(pushedBranches.length, 0)
        // Resuming without ticking it pauses again: nothing is assumed.
        assert.equal(
          (await resume()).status().failure.step,
          'Turn on a database copy for each code preview',
        )
        assert.equal(pushedBranches.length, 0)
        // Production ticked too is not accepted either.
        copies = {
          required: true,
          actions: [{ slug: 'Neon', environments: ['preview', 'production'] }],
        }
        assert.equal(
          (await resume()).status().failure.step,
          'Turn on a database copy for each code preview',
        )
        copies = { required: true, actions: [{ slug: 'Neon', environments: ['preview'] }] }
        checksPreviewCopies(await resume())
      } else if (mode === 'git-refused') {
        assert.equal(workflow.status().step, 'paused')
        assert.equal(workflow.status().failure.step, 'Build a code preview for every GitHub branch')
        assert.equal(
          workflow.status().authURL,
          'https://vercel.com/test-team/test-site/settings/git',
        )
        assert.equal(commands.filter(({ args }) => args.includes('integration')).length, 0)
        // The owner switches it on; Resume checks it and carries on.
        gitDeployments = 'enabled'
        checksPreviewCopies(await resume())
      } else if (mode === 'database-waking') {
        // Tried again rather than paused.
        assert.equal(workflow.status().step, 'done')
        assert.equal(commands.filter(({ args }) => args.includes('migrate')).length, 2)
      } else if (mode === 'preview-fails') {
        assert.equal(workflow.status().step, 'paused')
        assert.equal(workflow.status().failure.step, 'Deploy the code testing environment')
        assert.match(workflow.status().error, /designos-setup-check/)
        assert.equal(
          workflow.status().authURL,
          'https://vercel.com/test-team/test-site/deployments',
        )
        // The failed preview stays for its build log; its branch is removed.
        assert(!commands.some(({ args }) => args.includes('remove')))
        assert(
          commands.some(
            ({ args }) => args.includes('--delete') && args.includes(pushedBranches[0]),
          ),
        )
        // A retry makes a new preview rather than finding the failed one again.
        previewFails = false
        checksPreviewCopies(await resume())
        assert.equal(new Set(pushedBranches).size, 2)
      } else {
        checksPreviewCopies(workflow)
        const done = workflow
        assert.equal(done.status().error, null)
        // One Neon database, for the live site and every code preview's own branch of it.
        const databases = commands.filter(
          ({ args }) => args.includes('integration') && args.includes('neon'),
        )
        assert.equal(databases.length, 1)
        assert.deepEqual(
          databases[0].args.flatMap((arg, i, all) => (all[i - 1] === '--environment' ? [arg] : [])),
          ['production', 'preview'],
        )
        // Only the live database is migrated and set up; previews start from a copy of it.
        assert.equal(commands.filter(({ args }) => args.includes('migrate')).length, 1)
        assert.equal(
          commands.find(({ args }) => args.includes('migrate')).options.env.DATABASE_ENV,
          'production',
        )
        const previewSetting = commands.find(
          ({ args }) => args.includes('DESIGNOS_PREVIEW_DATA') && args.includes('preview'),
        )
        assert.equal(previewSetting?.options.input, 'branch')
        assert(
          !commands.some(
            ({ args }) =>
              args.includes('env') && args.includes('DATABASE_ENV') && args.includes('preview'),
          ),
        )
        assert(
          commands.some(
            ({ args }) =>
              args.includes('user.email') &&
              args.includes('4242+test-owner@users.noreply.github.com'),
          ),
        )
        assert.equal(done.status().result.admin, 'https://test-assigned.vercel.app/admin')
        assert(
          !commands.some(
            ({ args }) => args.includes('add') && args.some((arg) => arg.startsWith('BOOTSTRAP_')),
          ),
        )
        for (const environment of ['production', 'preview']) {
          const env = readFileSync(path.join(temp, 'site', `.env.${environment}.local`), 'utf8')
          assert(!env.includes('BOOTSTRAP_'))
          assert(env.includes('https://test-assigned.vercel.app'))
        }
        // This computer's preview settings name no database: never the live one.
        const preview = readFileSync(path.join(temp, 'site', '.env.preview.local'), 'utf8')
        assert.doesNotMatch(preview, /DATABASE_URL|POSTGRES_URL|PGHOST/)
        assert.match(preview, /DESIGNOS_PREVIEW_DATA='branch'/)
        assert(
          !readFileSync(path.join(temp, 'site', '.designos/setup.json'), 'utf8').includes(
            'test-only-long-password',
          ),
        )
      }
    } finally {
      rmSync(temp, { recursive: true, force: true })
    }
  })
}

test('updates merge package.json entry by entry and keep the site’s own packages', async () => {
  const { mergePackageJson } = await import('../../scripts/upgrade.mjs')
  const base = {
    version: '0.5.1',
    scripts: { build: 'next build' },
    dependencies: { next: '16.3.5', zod: '4.3.6' },
  }
  const site = { ...base, dependencies: { ...base.dependencies, gsap: '3.15.0' } }
  const next = {
    version: '0.6.0',
    scripts: { build: 'next build', 'content:export': 'tsx scripts/content-export.ts' },
    dependencies: { fflate: '0.8.3', next: '16.4.0', zod: '4.3.6' },
  }
  const clean = mergePackageJson(base, site, next)
  assert.deepEqual(clean.conflicts, [])
  assert.equal(clean.merged.version, '0.6.0')
  assert.deepEqual(clean.merged.dependencies, {
    fflate: '0.8.3',
    gsap: '3.15.0',
    next: '16.4.0',
    zod: '4.3.6',
  })
  assert.equal(clean.merged.scripts['content:export'], 'tsx scripts/content-export.ts')
  // Only an entry both sides changed differently needs a person.
  const pinned = { ...site, dependencies: { ...site.dependencies, next: '16.3.9' } }
  assert.deepEqual(mergePackageJson(base, pinned, next).conflicts, ['dependencies.next'])
})

test('updates merge text files when the site’s and upstream edits do not overlap', async () => {
  const { mergeText } = await import('../../scripts/upgrade.mjs')
  const base = 'one\r\ntwo\r\nthree\r\nfour\r\nfive\r\n'
  const site = 'one\ntwo (site)\nthree\nfour\nfive\n'
  const next = 'one\ntwo\nthree\nfour\nfive (upstream)\n'
  assert.deepEqual(mergeText(base, site, next), {
    text: 'one\ntwo (site)\nthree\nfour\nfive (upstream)\n',
    clean: true,
  })
  assert.equal(
    mergeText(base, 'one\nTWO\nthree\nfour\nfive\n', 'one\n2\nthree\nfour\nfive\n').clean,
    false,
  )
})

test('a release’s schema snapshot is merged onto a site that has its own tables', async () => {
  const { mergeSnapshot } = await import('../../scripts/upgrade.mjs')
  const base = { id: 'b', prevId: '0', tables: { users: { columns: { email: {} } } }, enums: {} }
  const site = {
    id: 's',
    prevId: '0',
    tables: { users: { columns: { email: {} } }, awards: { columns: { title: {} } } },
    enums: { award_kind: ['gold'] },
  }
  const next = {
    id: 'n',
    prevId: '0',
    tables: { users: { columns: { email: {}, api_key: {} } } },
    enums: { users_ai_connection: ['live'] },
  }
  const merged = mergeSnapshot(base, site, next)
  assert.deepEqual(Object.keys(merged.tables).sort(), ['awards', 'users'], 'the site’s tables stay')
  assert.deepEqual(
    Object.keys(merged.tables.users.columns).sort(),
    ['api_key', 'email'],
    'the release’s columns arrive',
  )
  assert.deepEqual(Object.keys(merged.enums).sort(), ['award_kind', 'users_ai_connection'])
  assert.equal(merged.id, 'n')
})

test('the migration list is rebuilt in order from the migration files', async () => {
  const { migrationIndex } = await import('../../scripts/upgrade.mjs')
  const text = migrationIndex([
    '20261001_162112_ai_live_editing',
    '20260913_090945_initial',
    '20261001_120554_site_awards',
  ])
  const order = [...text.matchAll(/name: '([^']+)'/g)].map((m) => m[1])
  assert.deepEqual(order, [
    '20260913_090945_initial',
    '20261001_120554_site_awards',
    '20261001_162112_ai_live_editing',
  ])
  assert.match(
    text,
    /import \* as migration_20261001_120554_site_awards from '\.\/20261001_120554_site_awards'/,
  )
})
