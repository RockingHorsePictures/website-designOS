import type { Payload } from 'payload'
import { errorReport, recordError, sentryRequest } from './error-log'

const within = <T>(promise: Promise<T>, ms: number) =>
  Promise.race([promise, new Promise<null>((resolve) => setTimeout(() => resolve(null), ms))])

const sitePayload = async () => (await import('./cms')).cms()

// Records a server error in the site's log and, with SENTRY_DSN, sends it to Sentry. Each gives
// up after a few seconds.
export async function reportServerError(
  error: unknown,
  request: { path?: string; method?: string },
  context: { routePath?: string; routeType?: string },
  getPayload: () => Promise<Payload> = sitePayload,
) {
  const report = errorReport(error, request, context)
  const dsn = process.env.SENTRY_DSN
  const sentry = dsn ? sentryRequest(dsn, report, process.env) : null
  await Promise.allSettled([
    within(
      getPayload().then((payload) => recordError(payload, report)),
      4000,
    ),
    sentry
      ? fetch(sentry.url, { ...sentry.init, signal: AbortSignal.timeout(3000) })
      : Promise.resolve(),
  ])
}
