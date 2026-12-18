import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync, hkdfSync, createPrivateKey, sign } from 'node:crypto'
import { mkdtempSync, readdirSync, rmSync, existsSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { checkSite, compareVersions, renderStatus, repositoryFacts, syncIssues } from '../check.mjs'
import { dispatchUpdates } from '../dispatch.mjs'
import { initFleet } from '../init.mjs'
import {
  newKeyPair,
  privateKeyFrom,
  publicKeyFrom,
  publicKeyText,
  requestHeader,
} from '../sign.mjs'

const now = Date.parse('2026-12-17T12:00:00Z')
const fleet = newKeyPair()
const fleetPrivate = privateKeyFrom(fleet.privateKey)
const fleetPublic = publicKeyFrom(fleet.publicKey)
const site = { name: 'Studio', url: 'https://www.studio.test/some/page' }
const origin = 'https://www.studio.test'

// A site key made the way sites make theirs (src/lib/fleet-status.ts).
const siteKeyFrom = (secret) =>
  createPrivateKey({
    key: Buffer.concat([
      Buffer.from('302e020100300506032b657004220420', 'hex'),
      Buffer.from(hkdfSync('sha256', secret, 'designos', 'fleet-status-key', 32)),
    ]),
    format: 'der',
    type: 'pkcs8',
  })
const siteKey = siteKeyFrom('s'.repeat(48))

// A stand-in site: checks the fleet's signature like a site does, and answers signed.
function fakeSite({
  key = siteKey,
  status = {},
  httpStatus = 200,
  sign: signed = true,
  change,
} = {}) {
  return async (url, init) => {
    assert.equal(url, `${origin}/api/status`)
    const header = init.headers.authorization
    const match = /^DesignOS-Fleet t=(\d+), sig=(.+)$/.exec(header)
    assert.ok(match, 'the request is signed')
    const time = Number(match[1])
    const { verify } = await import('node:crypto')
    assert.ok(
      verify(
        null,
        Buffer.from(`designos-status\n${origin}\n${time}`),
        fleetPublic,
        Buffer.from(match[2], 'base64'),
      ),
      'the fleet signature verifies with its public key',
    )
    if (!signed) return new Response(JSON.stringify({ ok: true }), { status: httpStatus })
    let body = JSON.stringify({
      format: 'design-os-status-v1',
      site: origin,
      request: time,
      version: '1.0.0',
      database: { ok: true, ms: 3 },
      migrations: { applied: 80, pending: [] },
      live: true,
      health: {
        at: '2026-12-17T06:00:00Z',
        score: 96,
        counts: { blocker: 0, warning: 1, recommendation: 4 },
      },
      publicKey: publicKeyText(key),
      ...status,
    })
    const signature = sign(null, Buffer.from(body), key).toString('base64')
    if (change) body = change(body)
    return new Response(body, {
      status: httpStatus,
      headers: { 'x-designos-signature': signature },
    })
  }
}
const check = (fetchImpl, options = {}) =>
  checkSite(site, { privateKey: fleetPrivate, fetchImpl, now, ...options })
const kinds = (result) => result.problems.map((p) => p.kind)

describe('fleet check', () => {
  it('signs requests the way sites verify them', () => {
    const header = requestHeader(fleetPrivate, origin, now)
    assert.match(header, new RegExp(`^DesignOS-Fleet t=${now}, sig=`))
  })

  it('learns a healthy site’s key on the first signed answer, then holds it to it', async () => {
    const first = await check(fakeSite())
    assert.deepEqual(kinds(first), [])
    assert.equal(first.up, true)
    assert.equal(first.learnedKey, publicKeyText(siteKey))
    assert.equal(first.status.version, '1.0.0')
    const pinned = await check(fakeSite(), { pinnedKey: first.learnedKey })
    assert.deepEqual(kinds(pinned), [])
    assert.equal(pinned.learnedKey, null)
  })

  it('says when a site’s key changed, and refuses tampered or replayed answers', async () => {
    const pinnedKey = publicKeyText(siteKey)
    const rotated = await check(fakeSite({ key: siteKeyFrom('t'.repeat(48)) }), { pinnedKey })
    assert.deepEqual(kinds(rotated), ['signature'])
    assert.match(rotated.problems[0].text, /key has changed/)
    const tampered = await check(fakeSite({ change: (b) => b.replace('"1.0.0"', '"9.9.9"') }), {
      pinnedKey,
    })
    assert.deepEqual(kinds(tampered), ['signature'])
    assert.equal(tampered.status, null)
    const replayed = await check(fakeSite({ status: { request: now - 60_000 } }), { pinnedKey })
    assert.deepEqual(kinds(replayed), ['signature'])
    const elsewhere = await check(fakeSite({ status: { site: 'https://other.test' } }), {
      pinnedKey,
    })
    assert.deepEqual(kinds(elsewhere), ['signature'])
    const stranger = generateKeyPairSync('ed25519').privateKey
    const forged = await check(fakeSite({ key: stranger, status: { publicKey: pinnedKey } }))
    assert.deepEqual(kinds(forged), ['signature'])
  })

  it('reports down, unsigned and database problems', async () => {
    const down = await check(async () => {
      throw new Error('ECONNREFUSED')
    })
    assert.deepEqual(kinds(down), ['down'])
    assert.equal(down.up, false)
    const error = await check(async () => new Response('Bad gateway', { status: 502 }))
    assert.deepEqual(kinds(error), ['down'])
    const unsigned = await check(fakeSite({ sign: false }))
    assert.deepEqual(kinds(unsigned), ['unsigned'])
    assert.equal(unsigned.up, true)
    const noDatabase = await check(fakeSite({ sign: false, httpStatus: 503 }))
    assert.deepEqual(kinds(noDatabase), ['down'])
    const signedNoDatabase = await check(
      fakeSite({
        httpStatus: 503,
        status: { database: { ok: false, ms: null }, migrations: null, health: null },
      }),
    )
    assert.deepEqual(kinds(signedNoDatabase), ['database', 'health'])
  })

  it('reports pending migrations, stale or failing health checks, old backups and old versions', async () => {
    const result = await check(
      fakeSite({
        status: {
          migrations: { applied: 79, pending: ['20261220_000000_new'] },
          health: {
            at: '2026-12-10T06:00:00Z',
            score: 61,
            counts: { blocker: 2, warning: 0, recommendation: 0 },
          },
          backup: { at: '2026-12-01T02:00:00Z' },
          version: '0.9.0',
        },
      }),
      { latest: '1.0.0' },
    )
    assert.deepEqual(kinds(result), ['migrations', 'health', 'health', 'backup', 'version'])
    const noBackup = await check(fakeSite({ status: { backup: null } }))
    assert.deepEqual(kinds(noBackup), ['backup'])
    const failing = await check(
      fakeSite({
        status: {
          backup: {
            at: new Date().toISOString(),
            problem: 'Backups are off: DESIGNOS_BACKUP_PUBLIC_KEY is not set.',
          },
        },
      }),
    )
    assert.deepEqual(
      failing.problems.map((p) => p.text),
      ['Backups are off: DESIGNOS_BACKUP_PUBLIC_KEY is not set.'],
    )
  })

  it('orders versions, pre-releases before releases', () => {
    assert.ok(compareVersions('0.9.0', '1.0.0') < 0)
    assert.ok(compareVersions('1.10.0', '1.9.3') > 0)
    assert.ok(compareVersions('v1.0.0', '1.0.0') === 0)
    assert.ok(compareVersions('1.0.0-rc.1', '1.0.0') < 0)
  })
})

describe('fleet repositories and issues', () => {
  // A stand-in GitHub: answers by "METHOD path" and records every call.
  function fakeGitHub(routes) {
    const calls = []
    const github = async (method, route, body) => {
      calls.push({ method, route, body })
      const answer = routes[`${method} ${route.split('?')[0]}`]
      if (answer instanceof Error) throw answer
      return typeof answer === 'function' ? answer(body) : (answer ?? null)
    }
    return { github, calls }
  }

  it('finds open Design OS update pull requests and the last Production deployment', async () => {
    const { github } = fakeGitHub({
      'GET /repos/o/site/pulls': [
        {
          number: 7,
          title: 'Update Design OS to 1.0.1',
          html_url: 'u7',
          created_at: 'c7',
          head: { ref: 'designos/update-v1.0.1' },
        },
        {
          number: 8,
          title: 'New homepage',
          html_url: 'u8',
          created_at: 'c8',
          head: { ref: 'design/home' },
        },
      ],
      'GET /repos/o/site/deployments': [{ id: 99, created_at: '2026-12-16T10:00:00Z' }],
      'GET /repos/o/site/deployments/99/statuses': [{ state: 'success' }],
    })
    const facts = await repositoryFacts('o/site', github)
    assert.deepEqual(facts.updates, [
      { number: 7, title: 'Update Design OS to 1.0.1', url: 'u7', opened: 'c7' },
    ])
    assert.deepEqual(facts.lastDeploy, { at: '2026-12-16T10:00:00Z', state: 'success' })
    const broken = await repositoryFacts(
      'o/site',
      fakeGitHub({ 'GET /repos/o/site/pulls': new Error('GitHub GET answered 404.') }).github,
    )
    assert.match(broken.error, /404/)
  })

  it('opens one issue per site with problems, updates it, and closes it when fixed', async () => {
    const problem = {
      name: 'Studio',
      url: origin,
      problems: [{ kind: 'down', text: 'It did not answer.' }],
    }
    const fine = { name: 'Other', url: 'https://other.test', problems: [] }
    const first = fakeGitHub({ 'GET /repos/me/fleet/issues': [] })
    assert.deepEqual(
      await syncIssues([problem, fine], {
        github: first.github,
        repo: 'me/fleet',
        now: new Date(now),
      }),
      ['opened Fleet: Studio'],
    )
    const created = first.calls.find((c) => c.method === 'POST')
    assert.deepEqual(created.body.labels, ['fleet'])
    assert.match(created.body.body, /It did not answer/)

    const same = fakeGitHub({
      'GET /repos/me/fleet/issues': [
        { number: 3, title: 'Fleet: Studio', body: created.body.body },
      ],
    })
    assert.deepEqual(await syncIssues([problem], { github: same.github, repo: 'me/fleet' }), [])

    const fixed = fakeGitHub({
      'GET /repos/me/fleet/issues': [{ number: 3, title: 'Fleet: Studio', body: 'x' }],
    })
    assert.deepEqual(
      await syncIssues([{ ...problem, problems: [] }], {
        github: fixed.github,
        repo: 'me/fleet',
        now: new Date(now),
      }),
      ['closed Fleet: Studio'],
    )
    assert.deepEqual(fixed.calls.at(-1), {
      method: 'PATCH',
      route: '/repos/me/fleet/issues/3',
      body: { state: 'closed' },
    })
  })

  it('starts each chosen site’s update workflow on its default branch', async () => {
    const { github, calls } = fakeGitHub({
      'GET /repos/o/a': { default_branch: 'main' },
      'POST /repos/o/a/actions/workflows/designos-update.yml/dispatches': null,
      'GET /repos/o/b': new Error('GitHub GET answered 404.'),
    })
    const sites = [{ name: 'A', repo: 'o/a' }, { name: 'B', repo: 'o/b' }, { name: 'C' }]
    const outcomes = await dispatchUpdates(sites, github)
    assert.deepEqual(
      outcomes.map((o) => [o.name, o.ok]),
      [
        ['A', true],
        ['B', false],
      ],
    )
    assert.deepEqual(calls[1].body, { ref: 'main' })
    assert.deepEqual(
      (await dispatchUpdates(sites, github, ['B'])).map((o) => o.name),
      ['B'],
    )
  })

  it('renders a status table, escaping site text', () => {
    const page = renderStatus(
      [
        {
          name: 'A|B',
          url: origin,
          up: true,
          status: { version: '1.0.0', health: { score: 96, at: '2026-12-17T06:00:00Z' } },
          problems: [],
        },
      ],
      '1.0.0',
    )
    assert.match(
      page,
      /\| \[A\\\|B\]\(https:\/\/www\.studio\.test\) \| 1\.0\.0 \| up \| 96 \(2026-12-17\)/,
    )
  })

  it('makes a fleet repository folder, and never into a folder with files', () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'fleet-'))
    try {
      const target = path.join(dir, 'fleet')
      initFleet(target)
      assert.deepEqual(readdirSync(path.join(target, '.github', 'workflows')).sort(), [
        'fleet-check.yml',
        'fleet-update.yml',
      ])
      assert.ok(existsSync(path.join(target, 'sites.json')))
      assert.throws(() => initFleet(target), /not empty/)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
