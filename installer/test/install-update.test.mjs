// The updates workflow's install job (scripts/install-update.mjs) and the rules it shares with
// Overview's Update button (src/lib/update-readiness.mjs), against a stand-in for GitHub's API.
import assert from 'node:assert/strict'
import test from 'node:test'
import { installUpdate } from '../../scripts/install-update.mjs'
import {
  pickUpdatePull,
  summaryMarker,
  updateReadiness,
  updateSummary,
} from '../../src/lib/update-readiness.mjs'

const summary = (overrides = {}) =>
  summaryMarker({
    version: 1,
    tag: 'v1.2.0',
    conflicts: 0,
    checksFailed: 0,
    destructive: [],
    workflowChanges: 0,
    ...overrides,
  })
const pull = (overrides = {}) => ({
  number: 7,
  title: 'Update Design OS to v1.2.0',
  body: `Changes\n\n${summary()}`,
  draft: false,
  mergeable: true,
  html_url: 'https://github.com/acme/site/pull/7',
  head: { ref: 'designos/update-v1.2.0', sha: 'abc123' },
  ...overrides,
})
const passing = {
  state: 'success',
  statuses: [{ context: 'Vercel', state: 'success', target_url: 'https://preview.example' }],
}

// A stand-in for GitHub: answers from `routes` and records every request.
function github(routes) {
  const calls = []
  const fetcher = async (url, init = {}) => {
    const path = new URL(url).pathname + new URL(url).search
    const method = init.method || 'GET'
    calls.push({ method, path, body: init.body ? JSON.parse(init.body) : null, init })
    const answer = routes[`${method} ${path}`]
    const value = typeof answer === 'function' ? answer() : answer
    if (value === undefined) return new Response('{"message":"Not Found"}', { status: 404 })
    return new Response(JSON.stringify(value), { status: 200 })
  }
  return { calls, fetcher }
}
const base = (detail = pull(), status = passing) => ({
  'GET /repos/acme/site/pulls?state=open&per_page=100': [
    pull({ number: 3, head: { ref: 'feature/other', sha: 'x' } }),
    detail,
  ],
  'GET /repos/acme/site/pulls/7': detail,
  'GET /repos/acme/site/commits/abc123/status': status,
  'PUT /repos/acme/site/pulls/7/merge': { merged: true },
  'POST /repos/acme/site/issues/7/comments': {},
})
const options = (fetcher) => ({
  api: 'https://api.github.test',
  repo: 'acme/site',
  token: 'workflow-token',
  by: 'Sam <script>',
  fetcher,
  wait: async () => {},
})

test('a ready update is merged at the commit that was checked', async () => {
  const { calls, fetcher } = github(base())
  const done = await installUpdate(options(fetcher))
  assert.deepEqual(done, { tag: 'v1.2.0', number: 7, url: 'https://github.com/acme/site/pull/7' })
  const merge = calls.find((call) => call.method === 'PUT')
  assert.equal(merge.path, '/repos/acme/site/pulls/7/merge')
  assert.deepEqual(merge.body, {
    merge_method: 'merge',
    sha: 'abc123',
    commit_title: 'Install Design OS v1.2.0 (#7)',
  })
  assert.equal(merge.init.headers.Authorization, 'Bearer workflow-token')
  const comment = calls.find((call) => call.path.endsWith('/comments'))
  assert.match(comment.body.body, /by Sam script\./, 'the name is plain text')
})

test('an update that is not ready is never merged', async () => {
  const cases = [
    ['conflicts', pull({ body: summary({ conflicts: 2 }) }), passing, /changed on this site/],
    ['failed tests', pull({ body: summary({ checksFailed: 1 }) }), passing, /tests failed/],
    [
      'data removal',
      pull({ body: summary({ destructive: ['drops a table'] }) }),
      passing,
      /removes or changes stored data/,
    ],
    ['out of date', pull({ mergeable: false }), passing, /no longer fits/],
    [
      'failed preview',
      pull(),
      { state: 'failure', statuses: [{ context: 'Vercel', state: 'failure' }] },
      /didn't build/,
    ],
    [
      'preview building',
      pull(),
      { state: 'pending', statuses: [{ context: 'Vercel', state: 'pending' }] },
      /still building/,
    ],
    ['no preview', pull(), { state: 'pending', statuses: [] }, /still building/],
    [
      'other checks running',
      pull(),
      { state: 'pending', statuses: [...passing.statuses, { context: 'ci', state: 'pending' }] },
      /still running/,
    ],
    ['draft', pull({ draft: true }), passing, /draft/],
  ]
  for (const [name, detail, status, reason] of cases) {
    const { calls, fetcher } = github(base(detail, status))
    await assert.rejects(installUpdate(options(fetcher)), reason, name)
    assert(!calls.some((call) => call.method !== 'GET'), `${name}: nothing changed`)
  }
})

test('waits for GitHub to work out whether the update merges, then stops', async () => {
  let asked = 0
  const routes = base()
  routes['GET /repos/acme/site/pulls/7'] = () => (++asked < 3 ? pull({ mergeable: null }) : pull())
  const { fetcher } = github(routes)
  await installUpdate(options(fetcher))
  assert.equal(asked, 3)

  const never = base()
  never['GET /repos/acme/site/pulls/7'] = pull({ mergeable: null })
  const second = github(never)
  await assert.rejects(installUpdate(options(second.fetcher)), /still checking/)
  assert(!second.calls.some((call) => call.method === 'PUT'))
})

test('no waiting update, or a refused merge, is reported', async () => {
  const empty = github({ 'GET /repos/acme/site/pulls?state=open&per_page=100': [] })
  await assert.rejects(installUpdate(options(empty.fetcher)), /No update is waiting/)
  const routes = base()
  delete routes['PUT /repos/acme/site/pulls/7/merge']
  const refused = github(routes)
  await assert.rejects(installUpdate(options(refused.fetcher)), /Not Found/)
  await assert.rejects(installUpdate({ ...options(empty.fetcher), repo: '../x' }), /No repository/)
})

test('the newest update is picked, and older updates without a summary are still read', () => {
  const picked = pickUpdatePull([
    pull({ number: 1, head: { ref: 'designos/update-v1.10.0', sha: 'a' } }),
    pull({ number: 2, head: { ref: 'designos/update-v1.9.0', sha: 'b' } }),
    pull({ number: 3, head: { ref: 'designos/update-v1.10.0-rc.1', sha: 'c' } }),
    pull({ number: 4, head: { ref: 'designos/update-notatag', sha: 'd' } }),
  ])
  assert.equal(picked.number, 1)

  const old = (title, body) =>
    updateSummary({ title, body, head: { ref: 'designos/update-v1.0.0', sha: '' } })
  assert.deepEqual(old('Update Design OS to v1.0.0', 'Clean update.'), {
    version: 0,
    tag: 'v1.0.0',
    conflicts: 0,
    checksFailed: 0,
    destructive: [],
    workflowChanges: 0,
  })
  const flagged = old(
    'Update Design OS to v1.0.0 (needs review)',
    'See `a.ts.designos-upstream`\n❌ Unit tests\n> [!WARNING]\n> This update includes a migration',
  )
  assert.equal(flagged.conflicts, 1)
  assert.equal(flagged.checksFailed, 1)
  assert.equal(flagged.destructive.length, 1)
  // A summary line that does not parse falls back to reading the text.
  assert.equal(
    updateSummary(pull({ title: 'x (needs review)', body: '<!-- designos-update {oops} --> ❌' }))
      .checksFailed,
    1,
  )
  assert.equal(updateReadiness(pull(), passing).state, 'ready')
})
