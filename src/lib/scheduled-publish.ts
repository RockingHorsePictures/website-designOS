import {
  APIError,
  createLocalReq,
  type Payload,
  type PayloadRequest,
  type TaskConfig,
  type Where,
} from 'payload'
import { audit } from './audit'
import { codePreview, codePreviewMessage } from './code-preview'

// Whole-site scheduled publishing: "Publish later" in the status bar queues a Payload job that
// puts the reviewed Preview release on Live at the chosen time, as the person who scheduled it.
// Jobs are stored in PostgreSQL and run when an authenticated scheduler calls
// /api/payload-jobs/run (docs/OPERATIONS.md#scheduled-publishing); local development runs them
// every minute.
//
// A schedule is made against the Live it replaces. Any other change to Live cancels it, and the
// job itself refuses if Live changed anyway or its author can no longer publish. Nothing is ever
// published that the person didn't review: the release is fixed when they schedule it.
export const scheduledAction = 'scheduled-publish'
const task = 'publishSite'
const queue = 'publication'

export type ScheduledPublish = { id: number; release: number; at: string; by: string }
type Input = { release: number; expectedLive?: number | null; userId: number; email: string }
const releaseID = (value: unknown) =>
  typeof value === 'number' ? value : ((value as { id?: number } | null)?.id ?? null)

export const publishSiteTask: TaskConfig<{ input: Input; output: { published: number } }> = {
  slug: task,
  label: 'Publish the site at a set time',
  retries: 0,
  inputSchema: [
    { name: 'release', type: 'number', required: true },
    { name: 'expectedLive', type: 'number' },
    { name: 'userId', type: 'number', required: true },
    { name: 'email', type: 'text', required: true },
  ],
  outputSchema: [{ name: 'published', type: 'number', required: true }],
  handler: async ({ input, req }) => {
    const { payload } = req
    const user = await payload
      .findByID({ collection: 'users', id: input.userId, depth: 0, overrideAccess: true })
      .catch(() => null)
    try {
      if (!user || !['admin', 'editor'].includes(user.role))
        throw new Error(
          `${input.email} can no longer publish, so the scheduled publish didn't happen.`,
        )
      const state = await payload.findGlobal({ slug: 'publication', depth: 0 })
      // Already live (someone published it by hand): nothing left to do.
      if (releaseID(state.liveRelease) !== input.release) {
        const { changePublication } = await import('./releases')
        await changePublication(
          payload,
          { ...user, collection: 'users' },
          scheduledAction,
          input.expectedLive ?? null,
          input.release,
        )
      }
      return { output: { published: input.release } }
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error)
      await audit(payload, {
        action: 'publish',
        summary: `The scheduled publish of release #${input.release} didn't happen: ${reason}`,
        actor: user ? { id: user.id, email: user.email, role: user.role } : null,
        target: { collection: 'site-releases', id: input.release },
      })
      throw error
    }
  },
}

const pending: Where = {
  and: [
    { taskSlug: { equals: task } },
    { completedAt: { exists: false } },
    { hasError: { not_equals: true } },
    { processing: { not_equals: true } },
  ],
}

// The scheduled publish waiting to run, if any, and the last one that didn't happen.
export async function scheduledPublish(payload: Payload): Promise<{
  scheduled: ScheduledPublish | null
  failed: { release: number; at: string; reason: string } | null
}> {
  const found = await payload.find({
    collection: 'payload-jobs',
    where: { taskSlug: { equals: task } },
    sort: '-createdAt',
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  const job = found.docs[0]
  if (!job) return { scheduled: null, failed: null }
  const input = job.input as Input
  if (!job.completedAt && !job.hasError)
    return {
      scheduled: {
        id: Number(job.id),
        release: input.release,
        at: String(job.waitUntil),
        by: input.email,
      },
      failed: null,
    }
  const error = job.error as { cancelled?: boolean; message?: string } | null
  const log = (job.log as { error?: { message?: string } }[] | null)?.at(-1)?.error
  // A failure is worth showing for three days; a cancellation isn't a failure.
  const recent = Date.now() - new Date(String(job.updatedAt)).getTime() < 3 * 86_400_000
  if (!job.hasError || error?.cancelled || !recent) return { scheduled: null, failed: null }
  return {
    scheduled: null,
    failed: {
      release: input.release,
      at: String(job.updatedAt),
      reason: log?.message || error?.message || 'It could not run.',
    },
  }
}

// Ends a waiting schedule, inside the caller's transaction when there is one.
export async function cancelScheduledPublish(
  payload: Payload,
  req: PayloadRequest,
  reason: 'cancelled' | 'replaced' | 'live-changed',
) {
  const found = await payload.find({
    collection: 'payload-jobs',
    where: pending,
    depth: 0,
    limit: 10,
    req,
    overrideAccess: true,
  })
  for (const job of found.docs) {
    await payload.update({
      collection: 'payload-jobs',
      id: job.id,
      data: {
        hasError: true,
        processing: false,
        waitUntil: null,
        error: { cancelled: true, reason },
      },
      depth: 0,
      req,
      overrideAccess: true,
    })
    if (reason !== 'replaced') {
      const release = (job.input as Input).release
      await audit(
        payload,
        {
          action: 'publish',
          summary:
            reason === 'live-changed'
              ? `Cancelled the scheduled publish of release #${release}, because Live changed`
              : `Cancelled the scheduled publish of release #${release}`,
          target: { collection: 'site-releases', id: release },
        },
        req,
      )
    }
  }
  return found.docs.length
}

// "Publish later": the current Preview goes live at `at`. Replaces any earlier schedule.
export async function changeSchedule(
  payload: Payload,
  user: NonNullable<PayloadRequest['user']>,
  action: 'schedule' | 'cancel-schedule',
  expected: number | null,
  at?: unknown,
) {
  if (codePreview()) throw new APIError(codePreviewMessage(), 403)
  if (!['admin', 'editor'].includes(user.role))
    throw new APIError('Only a person with an editor account can publish.', 403)
  const req = await createLocalReq({ user }, payload)
  req.transactionID = (await payload.db.beginTransaction()) || undefined
  if (!req.transactionID) throw new Error('Scheduling requires database transactions.')
  try {
    if (action === 'cancel-schedule') {
      if (!(await cancelScheduledPublish(payload, req, 'cancelled')))
        throw new APIError('Nothing is scheduled.', 409)
    } else {
      const when = typeof at === 'string' ? new Date(at) : null
      const now = Date.now()
      if (!when || Number.isNaN(when.getTime())) throw new APIError('Choose a date and time.', 400)
      if (when.getTime() < now + 60_000)
        throw new APIError('Choose a time at least a minute from now.', 400)
      if (when.getTime() > now + 366 * 86_400_000)
        throw new APIError('Choose a time within the next year.', 400)
      const state = await payload.findGlobal({ slug: 'publication', depth: 0, req })
      const preview = releaseID(state.previewRelease)
      if (!expected || preview !== expected)
        throw new APIError('Preview changed. Review the current Preview before scheduling.', 409)
      if (preview === releaseID(state.liveRelease))
        throw new APIError('This Preview is already live.', 409)
      await cancelScheduledPublish(payload, req, 'replaced')
      await payload.jobs.queue({
        task,
        queue,
        waitUntil: when,
        input: {
          release: preview,
          expectedLive: releaseID(state.liveRelease),
          userId: Number(user.id),
          email: user.email,
        },
        req,
      })
      await audit(
        payload,
        {
          action: 'publish',
          summary: `Scheduled release #${preview} to go live at ${when.toISOString()}`,
          target: { collection: 'site-releases', id: preview },
        },
        req,
      )
    }
    await payload.db.commitTransaction(await req.transactionID)
  } catch (error) {
    await payload.db.rollbackTransaction(await req.transactionID)
    throw error
  }
}
