import { describe, expect, it, vi } from 'vitest'
import { errorFingerprint, errorReport, maskVariable, sentryRequest } from '@/lib/error-log'

describe('server error log', () => {
  it('keeps the error, the path without its query, and nothing about the visitor', () => {
    const error = Object.assign(new TypeError('Cannot read properties of undefined'), {
      digest: '12345',
    })
    const report = errorReport(
      error,
      {
        path: '/services/x?email=a@b.com&token=secret',
        method: 'GET',
        headers: { cookie: 'c' },
      } as never,
      { routePath: '/(frontend)/[[...path]]', routeType: 'render' },
    )
    expect(report).toMatchObject({
      name: 'TypeError',
      message: 'Cannot read properties of undefined',
      digest: '12345',
      method: 'GET',
      path: '/services/x',
      route: '/(frontend)/[[...path]]',
      kind: 'render',
    })
    expect(JSON.stringify(report)).not.toMatch(/secret|cookie|a@b\.com/)
    expect(errorReport('plain', {}, {})).toMatchObject({
      name: 'Error',
      message: 'plain',
      path: '/',
    })
    expect(errorReport(new Error('x'.repeat(900)), {}, {}).message).toHaveLength(500)
  })

  it('groups one fault together however its numbers, ids and addresses vary', () => {
    const at = (message: string) =>
      errorFingerprint({ kind: 'route', route: '/api/forms', name: 'Error', message })
    expect(at('Form 1234 failed for jo@example.com')).toBe(
      at('Form 98765 failed for al@example.org'),
    )
    expect(at('Record 3f2b1c4d-1111-4222-8333-444455556666 missing')).toBe(
      at('Record 9a8b7c6d-aaaa-4bbb-8ccc-ddddeeeeffff missing'),
    )
    expect(at('Form failed')).not.toBe(at('Upload failed'))
    expect(
      errorFingerprint({
        kind: 'render',
        route: '/api/forms',
        name: 'Error',
        message: 'Form failed',
      }),
    ).not.toBe(at('Form failed'))
    expect(maskVariable('jo@example.com on 2026')).toBe('<email> on <n>')
  })

  it('makes a Sentry envelope from a DSN, and ignores DSNs it cannot use', () => {
    const report = errorReport(
      new Error('Boom'),
      { path: '/a', method: 'POST' },
      { routeType: 'action' },
    )
    const now = new Date('2026-12-18T09:00:00Z')
    const request = sentryRequest(
      'https://abc123@o1.ingest.sentry.io/4507',
      report,
      { SITE_ENV: 'production', VERCEL_GIT_COMMIT_SHA: 'deadbeef' },
      now,
      'e'.repeat(32),
    )!
    expect(request.url).toBe('https://o1.ingest.sentry.io/api/4507/envelope/')
    expect(request.init.headers['X-Sentry-Auth']).toContain('sentry_key=abc123')
    const [header, item, event] = request.init.body.split('\n').map((line) => JSON.parse(line))
    expect(header.event_id).toBe('e'.repeat(32))
    expect(item).toEqual({ type: 'event' })
    expect(event).toMatchObject({
      level: 'error',
      environment: 'production',
      release: 'deadbeef',
      tags: { kind: 'action', method: 'POST' },
      exception: { values: [{ type: 'Error', value: 'Boom' }] },
    })
    expect(sentryRequest('http://abc@sentry.example/1', report, {})).toBeNull()
    expect(sentryRequest('https://sentry.example/1', report, {})).toBeNull()
    expect(sentryRequest('https://abc@sentry.example/project', report, {})).toBeNull()
  })

  it('reports from onRequestError without ever throwing', async () => {
    const reportServerError = vi.fn(async () => {
      throw new Error('database down')
    })
    vi.doMock('@/lib/error-report', () => ({ reportServerError }))
    vi.doMock('../../src/lib/error-report', () => ({ reportServerError }))
    const { onRequestError } = await import('../../src/instrumentation')
    const previous = process.env.NEXT_RUNTIME
    process.env.NEXT_RUNTIME = 'nodejs'
    try {
      await expect(
        onRequestError(new Error('x'), { path: '/', method: 'GET', headers: {} }, {
          routerKind: 'App Router',
          routePath: '/',
          routeType: 'render',
          renderSource: 'server-rendering',
          revalidateReason: undefined,
        } as never),
      ).resolves.toBeUndefined()
      expect(reportServerError).toHaveBeenCalledOnce()
      process.env.NEXT_RUNTIME = 'edge'
      await onRequestError(new Error('x'), { path: '/', method: 'GET', headers: {} }, {} as never)
      expect(reportServerError).toHaveBeenCalledOnce()
    } finally {
      process.env.NEXT_RUNTIME = previous
      vi.doUnmock('@/lib/error-report')
      vi.doUnmock('../../src/lib/error-report')
    }
  })
})
