// Whether an update pull request can be installed. Shared by Overview's Update button
// (src/lib/site-updates.ts) and the updates workflow's install job (scripts/install-update.mjs),
// so the button only offers what the job will do, and the job checks again before merging.

export const updateBranchPrefix = 'designos/update-'
// owner/name as GitHub allows them (an owner starts with a letter or digit; a name is never . or ..).
export const repositoryPattern = /^[A-Za-z0-9][A-Za-z0-9-]*\/(?!\.\.?$)[\w.-]+$/
const tagPattern = /^v\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/

/**
 * @typedef {{ version: number, tag: string, conflicts: number, checksFailed: number,
 *   destructive: string[], workflowChanges: number }} UpdateSummary
 * @typedef {{ number: number, title?: string, body?: string | null, draft?: boolean,
 *   mergeable?: boolean | null, html_url?: string, head: { ref: string, sha: string } }} UpdatePull
 * @typedef {{ state?: string, statuses?: { context: string, state: string, target_url?: string | null }[] }} CombinedStatus
 * @typedef {{ state: 'testing' | 'ready' | 'attention', reasons: string[], summary: UpdateSummary }} Readiness
 */

/** @param {string} a @param {string} b */
export function compareVersions(a, b) {
  /** @param {string} v */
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

/** The release an update branch carries, or null. @param {string} ref */
export function updateTag(ref) {
  if (!String(ref || '').startsWith(updateBranchPrefix)) return null
  const tag = ref.slice(updateBranchPrefix.length)
  return tagPattern.test(tag) ? tag : null
}

/** The newest open update pull request. @template {UpdatePull} P @param {P[]} pulls @returns {P | null} */
export function pickUpdatePull(pulls) {
  return (
    pulls
      .filter((pull) => updateTag(pull.head?.ref))
      .sort((a, b) =>
        compareVersions(updateTag(b.head.ref) || '', updateTag(a.head.ref) || ''),
      )[0] || null
  )
}

const marker = /<!-- designos-update (\{[^\n]*?\}) -->/

/** The machine-readable line scripts/upgrade.mjs adds to an update pull request. @param {UpdateSummary} summary */
export function summaryMarker(summary) {
  return `<!-- designos-update ${JSON.stringify(summary)} -->`
}

/**
 * What the pull request says about the update. Updates prepared before 1.0.1 have no marker:
 * then the title's "(needs review)" and the data warning are read instead.
 * @param {UpdatePull} pull @returns {UpdateSummary}
 */
export function updateSummary(pull) {
  const body = pull.body || ''
  const tag = updateTag(pull.head?.ref) || ''
  const found = marker.exec(body)
  if (found) {
    try {
      const value = JSON.parse(found[1])
      return {
        version: Number(value.version) || 1,
        tag: typeof value.tag === 'string' ? value.tag : tag,
        conflicts: Math.max(0, Number(value.conflicts) || 0),
        checksFailed: Math.max(0, Number(value.checksFailed) || 0),
        destructive: Array.isArray(value.destructive) ? value.destructive.map(String) : [],
        workflowChanges: Math.max(0, Number(value.workflowChanges) || 0),
      }
    } catch {}
  }
  const needsReview = /\(needs review\)\s*$/.test(pull.title || '')
  return {
    version: 0,
    tag,
    // Without the marker, "needs review" can't say which: count it as one problem of each kind.
    conflicts: needsReview && body.includes('.designos-upstream') ? 1 : 0,
    checksFailed: needsReview && body.includes('❌') ? 1 : 0,
    destructive: /> \[!WARNING\]\n> This update includes/.test(body)
      ? ['(see the pull request)']
      : [],
    workflowChanges: body.includes('GitHub does not let automated updates change workflow files')
      ? 1
      : 0,
  }
}

/** Vercel's commit statuses: one per project it deploys. @param {CombinedStatus | null | undefined} status */
export const vercelStatuses = (status) =>
  (status?.statuses || []).filter((s) => /^Vercel\b/.test(s.context))

/**
 * @param {UpdatePull} pull
 * @param {CombinedStatus | null | undefined} status the head commit's combined status
 * @returns {Readiness}
 */
export function updateReadiness(pull, status) {
  const summary = updateSummary(pull)
  /** @type {string[]} */
  const attention = []
  if (pull.draft) attention.push('The update is a draft.')
  if (summary.conflicts)
    attention.push(
      'Some files were changed on this site and in the update. Ask Claude Code to "merge the Design OS update conflicts", then check again.',
    )
  if (summary.checksFailed) attention.push("The update's tests failed. Its pull request shows why.")
  if (summary.destructive.length)
    attention.push(
      'This update removes or changes stored data, so it is installed by hand: follow the steps on its pull request.',
    )
  if (pull.mergeable === false)
    attention.push(
      'The site changed after the update was prepared, so it no longer fits. Check for updates to prepare it again.',
    )
  const vercel = vercelStatuses(status)
  if (vercel.some((s) => s.state === 'failure' || s.state === 'error'))
    attention.push(
      "The update's code preview didn't build. Its pull request links to the build log.",
    )
  if (attention.length) return { state: 'attention', reasons: attention, summary }
  /** @type {string[]} */
  const testing = []
  if (!vercel.length || vercel.some((s) => s.state !== 'success'))
    testing.push('The code preview of the update is still building.')
  else if (status?.state && status.state !== 'success')
    testing.push('Checks on the update are still running.')
  if (pull.mergeable == null) testing.push('GitHub is still checking the update.')
  if (testing.length) return { state: 'testing', reasons: testing, summary }
  return { state: 'ready', reasons: [], summary }
}
