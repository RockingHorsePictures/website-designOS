import type { Payload, TaskConfig } from 'payload'
import { scheduleEdges } from './schedule'

// Cached Live pages are rendered again when a scheduled section starts or stops showing. Each
// time Live changes, the jobs waiting for the old Live are replaced by one for each future start
// or end in the new Live release (the soonest 50, within a year). The jobs run with the other
// timed jobs (docs/OPERATIONS.md#scheduled-publishing); Live's hourly regeneration is the safety
// net if no scheduler is set up.
const task = 'refreshLive'
const queue = 'publication'

export const refreshLiveTask: TaskConfig<{
  input: { at: string }
  output: { refreshed: boolean }
}> = {
  slug: task,
  label: 'Refresh Live pages when a scheduled section starts or stops showing',
  // Outside a Next.js request (the in-process runner of local development) pages can't be
  // refreshed: the job fails and is tried again by the next run.
  retries: 5,
  inputSchema: [{ name: 'at', type: 'text', required: true }],
  outputSchema: [{ name: 'refreshed', type: 'checkbox', required: true }],
  handler: async () => {
    const { refreshLivePages } = await import('./releases')
    if (!refreshLivePages()) throw new Error('Live pages could not be refreshed here.')
    return { output: { refreshed: true } }
  },
}

// Replaces the waiting refresh jobs with those the current Live release needs. Best effort:
// a failure is logged and never undoes a publication.
export async function scheduleLiveRefreshes(payload: Payload, now = Date.now()) {
  try {
    const { currentSnapshot } = await import('./releases')
    const snapshot = await currentSnapshot(payload, 'live')
    await payload.delete({
      collection: 'payload-jobs',
      where: {
        and: [
          { taskSlug: { equals: task } },
          { completedAt: { exists: false } },
          { processing: { not_equals: true } },
        ],
      },
      overrideAccess: true,
    })
    const edges = snapshot ? scheduleEdges(snapshot, now) : []
    for (const edge of edges) {
      const at = new Date(edge)
      await payload.jobs.queue({ task, queue, waitUntil: at, input: { at: at.toISOString() } })
    }
    return edges.length
  } catch (error) {
    payload.logger.warn(`Could not schedule Live refreshes: ${String(error)}`)
    return 0
  }
}
