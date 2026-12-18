import { sql, type PostgresAdapter } from '@payloadcms/db-postgres'
import { APIError, type Payload, type TypedUser } from 'payload'
import { randomBytes, randomUUID } from 'node:crypto'
import { readStoredFile } from '../../cms/storage/exists'
import { nameAIBatch } from '../ai-live/changes'
import { runAIRequest } from '../ai-live/request'
import { defaultLocale } from '../locales'
import {
  asksQuestion,
  batchFixes,
  everythingFixes,
  faqPerPage,
  linksPerRecord,
  optimiseName,
  optimiseRationale,
  planCounts,
  planOptimise,
  stillWanted,
  type OptimiseKind,
  type OptimiseResult,
  type PlannedTask,
} from '../optimise'
import { loadAuditInput } from '../site-audit-load'
import { aiProvider } from './runtime'
import { askForSuggestions, describeImage } from './spend'
import { requestFor, suggestionsFrom, type Suggestion } from './suggest'
import { acceptSuggestion, loadSuggestInput, suggestionsAIUser } from './suggest-run'

// Optimise on Overview: one run plans the fixes (src/lib/optimise.ts), then the page asks for
// them one at a time (POST /api/optimise, action "step"), so a run works within any host's time
// limit and shows its progress. Each fix is an AI suggestion accepted as a draft through the AI
// change log, in one named batch (Changes by AI: review, keep or undo). Nothing is published.
// A run pauses when the AI's daily limit or budget is reached, and can be continued or stopped.

// Administrators and editors (owner decision 2026-12-17).
export const canOptimise = (user: { role?: string | null } | null | undefined) =>
  user?.role === 'admin' || user?.role === 'editor'
export const optimiseEnabled = () =>
  process.env.AI_ENABLED === 'true' && Boolean(aiProvider().suggest)

export type OptimiseStatus = 'running' | 'paused' | 'done' | 'stopped'
export type OptimisePause = 'limit' | 'budget' | 'off' | 'error'
export type OptimiseRun = {
  id: string
  name: string
  scope: 'batch' | 'all'
  status: OptimiseStatus
  paused: OptimisePause | null
  startedBy: string
  startedAt: string
  finishedAt: string | null
  position: number
  total: number
  fixed: number
  maxFixes: number
  // The next fix, while there is one.
  next: { kind: OptimiseKind; title: string } | null
  // What was done so far, newest first (at most 8).
  done: { kind: OptimiseKind; title: string; status: OptimiseResult['status']; note: string }[]
  counts: Record<OptimiseResult['status'], number>
}
type Row = {
  id: string
  name: string
  scope: 'batch' | 'all'
  status: OptimiseStatus
  paused: OptimisePause | null
  started_by_name: string | null
  started_at: string | Date
  finished_at: string | Date | null
  position: number
  max_fixes: number
  fixed: number
  tasks: PlannedTask[] | string
}
const db = (payload: Payload) => (payload.db as unknown as PostgresAdapter).drizzle
const iso = (value: string | Date | null) => (value ? new Date(value).toISOString() : null)
const columns = sql`id, name, scope, status, paused, started_by_name, started_at, finished_at,
  position, max_fixes, fixed, tasks`
// A step that hasn't finished in this long (its page was closed) lets the next one go ahead.
const lease = sql`interval '3 minutes'`

function toRun(row: Row): OptimiseRun {
  const tasks = (typeof row.tasks === 'string' ? JSON.parse(row.tasks) : row.tasks) as PlannedTask[]
  const processed = tasks.slice(0, row.position)
  const counts = { fixed: 0, skipped: 0, failed: 0 }
  for (const t of processed) if (t.result) counts[t.result.status]++
  const next = row.status === 'running' || row.status === 'paused' ? tasks[row.position] : undefined
  return {
    id: row.id,
    name: row.name,
    scope: row.scope,
    status: row.status,
    paused: row.paused,
    startedBy: row.started_by_name || 'Someone',
    startedAt: iso(row.started_at)!,
    finishedAt: iso(row.finished_at),
    position: row.position,
    total: tasks.length,
    fixed: row.fixed,
    maxFixes: row.max_fixes,
    next: next ? { kind: next.kind, title: next.title } : null,
    done: processed
      .slice(-8)
      .reverse()
      .map((t) => ({
        kind: t.kind,
        title: t.title,
        status: t.result?.status ?? 'skipped',
        note: t.result?.note ?? '',
      })),
    counts,
  }
}

async function find(payload: Payload, id: string) {
  const { rows } = await db(payload).execute(
    sql`SELECT ${columns} FROM designos_optimise_runs WHERE id = ${id}`,
  )
  return (rows[0] as Row | undefined) ?? null
}

// What Optimise would fix now, and the run under way (or the last one, for a week).
export async function optimiseOverview(payload: Payload, person: TypedUser) {
  const plan = planCounts(planOptimise(await loadAuditInput(payload, person)))
  const { rows } = await db(payload).execute(
    sql`SELECT ${columns} FROM designos_optimise_runs
      WHERE status IN ('running', 'paused') OR started_at > now() - interval '7 days'
      ORDER BY (status IN ('running', 'paused')) DESC, started_at DESC LIMIT 1`,
  )
  return {
    enabled: optimiseEnabled(),
    plan,
    total: Object.values(plan).reduce((a, b) => a + b, 0),
    batchFixes,
    run: rows[0] ? toRun(rows[0] as Row) : null,
  }
}

export async function startOptimise(payload: Payload, person: TypedUser, scope: unknown) {
  if (scope !== 'batch' && scope !== 'all') throw new APIError('Choose up to 25, or all.', 400)
  if (!optimiseEnabled())
    throw new APIError('AI is off on this site, so Optimise is unavailable.', 503)
  const tasks = planOptimise(await loadAuditInput(payload, person)).slice(0, everythingFixes * 2)
  if (!tasks.length) throw new APIError('There is nothing for Optimise to fix right now.', 409)
  const now = new Date()
  const id = `optimise-${now.toISOString().slice(0, 10).replace(/-/g, '')}-${randomBytes(4).toString('hex')}`
  const name = optimiseName(now, scope)
  const who = String(person.name || person.email)
  // One run at a time: refused while another is under way.
  const { rows } = await db(payload).execute(
    sql`INSERT INTO designos_optimise_runs (id, name, scope, started_by, started_by_name,
        max_fixes, tasks)
      SELECT ${id}, ${name}, ${scope}, ${Number(person.id)}, ${who},
        ${scope === 'all' ? everythingFixes : batchFixes}, ${JSON.stringify(tasks)}::jsonb
      WHERE NOT EXISTS (SELECT 1 FROM designos_optimise_runs WHERE status IN ('running', 'paused'))
      RETURNING ${columns}`,
  )
  if (!rows[0])
    throw new APIError('An Optimise run is already under way. Continue or stop it first.', 409)
  await nameAIBatch(payload, id, name)
  return toRun(rows[0] as Row)
}

export async function stopOptimise(payload: Payload, id: string) {
  await db(payload).execute(
    sql`UPDATE designos_optimise_runs SET status = 'stopped', finished_at = now(),
      updated_at = now() WHERE id = ${id} AND status IN ('running', 'paused')`,
  )
  const row = await find(payload, id)
  if (!row) throw new APIError('Unknown run.', 404)
  return toRun(row)
}

export async function resumeOptimise(payload: Payload, id: string) {
  if (!optimiseEnabled())
    throw new APIError('AI is off on this site, so Optimise is unavailable.', 503)
  await db(payload).execute(
    sql`UPDATE designos_optimise_runs SET status = 'running', paused = NULL, updated_at = now()
      WHERE id = ${id} AND status = 'paused'`,
  )
  const row = await find(payload, id)
  if (!row) throw new APIError('Unknown run.', 404)
  return toRun(row)
}

type Outcome = OptimiseResult | { pause: Exclude<OptimisePause, 'error'> }

// The suggestion to use first: one within the recommended length, if any.
const fits = (s: Suggestion) =>
  s.kind === 'title'
    ? s.text.length >= 30 && s.text.length <= 60
    : s.kind === 'description'
      ? s.text.length >= 120 && s.text.length <= 160
      : true

async function fixText(
  payload: Payload,
  person: TypedUser,
  run: Row,
  task: PlannedTask,
  room: number,
): Promise<Outcome> {
  const args = { collection: task.collection, id: task.id, kind: task.kind, locale: defaultLocale }
  const input = await loadSuggestInput(payload, person, args)
  const still = stillWanted(task, input.record)
  if (!still.wanted) return { status: 'skipped', fixes: 0, note: 'Already fixed.' }
  const asked = await askForSuggestions(payload, requestFor(input))
  if (asked.status !== 'ok') return { pause: asked.status }
  if (asked.result.refused) return { status: 'skipped', fixes: 0, note: 'The AI declined.' }
  let suggestions = suggestionsFrom(input, asked.result.data).filter((s) => s.action)
  if (task.kind === 'faq')
    // Answers only from Approved Facts, and only to the questions clients ask.
    suggestions = suggestions.filter(
      (s) => s.factIds.length > 0 && asksQuestion(s.text, still.questions ?? []),
    )
  const chosen =
    task.kind === 'title' || task.kind === 'description'
      ? [suggestions.find(fits) ?? suggestions[0]].filter(Boolean)
      : suggestions.slice(0, Math.min(task.kind === 'faq' ? faqPerPage : linksPerRecord, room))
  if (!chosen.length)
    return {
      status: 'skipped',
      fixes: 0,
      note:
        task.kind === 'faq'
          ? 'No answer could be based on Approved Facts. Add a fact, or answer it yourself.'
          : 'The AI had no usable suggestion.',
    }
  let updatedAt = String(input.record.updatedAt ?? '')
  let fixes = 0
  const who = String(person.name || person.email)
  for (const s of chosen) {
    const saved = await acceptSuggestion(
      payload,
      person,
      { ...args, suggestion: s, expectedUpdatedAt: updatedAt },
      {
        batchId: run.id,
        batchName: run.name,
        rationale: optimiseRationale(task, who, s.reason, s.factIds),
      },
    )
    updatedAt = saved.updatedAt ?? updatedAt
    fixes++
  }
  return {
    status: 'fixed',
    fixes,
    note:
      task.kind === 'links' || task.kind === 'faq'
        ? `Added ${fixes} ${task.kind === 'faq' ? (fixes === 1 ? 'answer' : 'answers') : fixes === 1 ? 'link' : 'links'}.`
        : `“${chosen[0]!.text}”`,
  }
}

async function fixAlt(
  payload: Payload,
  person: TypedUser,
  run: Row,
  task: PlannedTask,
): Promise<Outcome> {
  const media = (await payload
    .findByID({ collection: 'media', id: task.id, user: person, overrideAccess: false, depth: 0 })
    .catch(() => null)) as Record<string, unknown> | null
  if (!media) return { status: 'skipped', fixes: 0, note: 'The image was removed.' }
  if (!stillWanted(task, media).wanted)
    return { status: 'skipped', fixes: 0, note: 'Already described.' }
  if (!String(media.mimeType ?? '').startsWith('image/') || !media.filename)
    return { status: 'skipped', fixes: 0, note: 'Not an image file.' }
  const bytes = await readStoredFile(payload, 'media', media as never)
  if (bytes.length > 8_000_000)
    return { status: 'skipped', fixes: 0, note: 'Too large to describe automatically (8 MB).' }
  const described = await describeImage(payload, {
    image: { base64: bytes.toString('base64'), mimeType: String(media.mimeType) },
    context: String(media.context || media.caption || ''),
    approvedFacts: [],
  })
  if (described.status !== 'ok') return { pause: described.status }
  const alt = described.result.text.trim()
  if (!alt) return { status: 'skipped', fixes: 0, note: 'The AI gave no description.' }
  await runAIRequest(
    payload,
    await suggestionsAIUser(payload),
    {
      action: 'update',
      collection: 'media',
      id: task.id,
      data: { alt },
      expectedUpdatedAt: String(media.updatedAt ?? ''),
      requestId: randomUUID(),
      rationale: optimiseRationale(
        task,
        String(person.name || person.email),
        described.result.reason,
      ),
      batchId: run.id,
      batchName: run.name,
    },
    { readOnly: false, live: true },
  )
  return { status: 'fixed', fixes: 1, note: `“${alt}”` }
}

// The next fix of a run. Returns the run, and busy when another step is under way.
export async function stepOptimise(payload: Payload, person: TypedUser, id: string) {
  const { rows } = await db(payload).execute(
    sql`UPDATE designos_optimise_runs SET lease_until = now() + ${lease}
      WHERE id = ${id} AND status = 'running' AND (lease_until IS NULL OR lease_until < now())
      RETURNING ${columns}`,
  )
  const run = rows[0] as Row | undefined
  if (!run) {
    const row = await find(payload, id)
    if (!row) throw new APIError('Unknown run.', 404)
    return { run: toRun(row), busy: row.status === 'running' }
  }
  const tasks = (typeof run.tasks === 'string' ? JSON.parse(run.tasks) : run.tasks) as PlannedTask[]
  const task = tasks[run.position]
  if (!task || run.fixed >= run.max_fixes) {
    await db(payload).execute(
      sql`UPDATE designos_optimise_runs SET status = 'done', finished_at = now(),
        lease_until = NULL, updated_at = now() WHERE id = ${id} AND status = 'running'`,
    )
    return { run: toRun((await find(payload, id))!), busy: false }
  }
  let outcome: Outcome
  let failed = false
  try {
    outcome =
      task.kind === 'alt'
        ? await fixAlt(payload, person, run, task)
        : await fixText(payload, person, run, task, run.max_fixes - run.fixed)
  } catch (error) {
    // A refused write (someone saved the record meanwhile, a locked field) is skipped; the AI
    // service failing pauses the run, so the person can try again later.
    failed = !(error instanceof APIError)
    if (failed) payload.logger.error({ err: error }, 'Optimise: a fix failed')
    outcome = {
      status: 'failed',
      fixes: 0,
      note:
        error instanceof APIError
          ? error.message
          : 'The AI service didn’t answer. Continue to try again.',
    }
  }
  if ('pause' in outcome) {
    await db(payload).execute(
      sql`UPDATE designos_optimise_runs SET status = 'paused', paused = ${outcome.pause},
        lease_until = NULL, updated_at = now() WHERE id = ${id} AND status = 'running'`,
    )
    return { run: toRun((await find(payload, id))!), busy: false }
  }
  const result = outcome
  // A failure of the AI service doesn't count against the task: it is tried again on Continue.
  const advance = failed ? 0 : 1
  const total = tasks.length
  await db(payload).execute(
    sql`UPDATE designos_optimise_runs SET
      tasks = jsonb_set(tasks, ${`{${run.position}}`}::text[],
        ${JSON.stringify({ ...task, result })}::jsonb),
      position = position + ${advance},
      fixed = fixed + ${result.fixes},
      lease_until = NULL,
      updated_at = now(),
      paused = ${failed ? 'error' : null},
      status = CASE
        WHEN status <> 'running' THEN status
        WHEN ${failed} THEN 'paused'
        WHEN fixed + ${result.fixes} >= max_fixes OR position + ${advance} >= ${total} THEN 'done'
        ELSE 'running' END,
      finished_at = CASE
        WHEN status = 'running' AND NOT ${failed}
          AND (fixed + ${result.fixes} >= max_fixes OR position + ${advance} >= ${total})
        THEN now() ELSE finished_at END
      WHERE id = ${id}`,
  )
  return { run: toRun((await find(payload, id))!), busy: false }
}
