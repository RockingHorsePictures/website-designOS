import type { Instrumentation } from 'next'

// Server errors go to this site's own error log (Overview), and to Sentry when SENTRY_DSN is set
// (src/lib/error-log.ts). Recording never throws and gives up after a few seconds, so a fault in
// the log (for example the database being down) never adds to the original one.
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return
  try {
    const { reportServerError } = await import('./lib/error-report')
    await reportServerError(error, request, context)
  } catch {
    // Reporting must not fail the request a second time.
  }
}
