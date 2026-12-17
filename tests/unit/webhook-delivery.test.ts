import { afterEach, describe, expect, it, vi } from 'vitest'
import { createHmac, timingSafeEqual } from 'node:crypto'

// What a form's webhook actually sends (src/lib/forms.ts deliverWebhook), checked with the receiver
// recipe in docs/OPERATIONS.md: HMAC-SHA256 of "<t>.<raw body>" with the form's secret, compared in
// constant time, and refused when t is more than 5 minutes from the receiver's clock.
const sent: { url: string; headers: Record<string, string>; body: string; redirect?: string }[] = []
vi.mock('undici', async (original) => ({
  ...(await original<typeof import('undici')>()),
  fetch: vi.fn(
    async (
      url: string,
      init: { headers: Record<string, string>; body: string; redirect?: string },
    ) => {
      sent.push({ url, headers: init.headers, body: init.body, redirect: init.redirect })
      return new Response(null, { status: 204 })
    },
  ),
}))
const { deliverWebhook } = await import('../../src/lib/forms')
afterEach(() => {
  sent.length = 0
  vi.useRealTimers()
})

// The documented receiver check.
function receive(
  secret: string,
  header: string | undefined,
  rawBody: string,
  now = Date.now(),
): 'accepted' | 'bad signature' | 'too old' {
  const parts = Object.fromEntries(
    (header || '').split(',').map((p) => p.split('=') as [string, string]),
  )
  const t = Number(parts.t)
  const expected = Buffer.from(
    createHmac('sha256', secret).update(`${parts.t}.${rawBody}`).digest('hex'),
  )
  const given = Buffer.from(parts.v1 || '')
  if (!t || given.length !== expected.length || !timingSafeEqual(given, expected))
    return 'bad signature'
  if (Math.abs(now / 1000 - t) > 300) return 'too old'
  return 'accepted'
}

describe('form webhooks', () => {
  const secret = 'whsec-test-0123456789'
  const enquiry = { form: 'Contact', data: { name: 'Ada', message: 'Hello "there" ✓' } }

  it('sends the exact signed bytes, which the documented receiver accepts', async () => {
    expect(await deliverWebhook('https://8.8.8.8/hook', secret, enquiry)).toBe('delivered')
    const [delivery] = sent
    expect(delivery.redirect).toBe('manual')
    expect(JSON.parse(delivery.body)).toEqual(enquiry)
    const header = delivery.headers['X-DesignOS-Signature-256']
    expect(header).toMatch(/^t=\d{10},v1=[0-9a-f]{64}$/)
    expect(receive(secret, header, delivery.body)).toBe('accepted')
    // The older body-only header is still sent, and is right.
    expect(delivery.headers['X-DesignOS-Signature']).toBe(
      `sha256=${createHmac('sha256', secret).update(delivery.body).digest('hex')}`,
    )
  })

  it('a changed body, another secret, or a moved timestamp is refused', async () => {
    await deliverWebhook('https://8.8.8.8/hook', secret, enquiry)
    const { headers, body } = sent[0]
    const header = headers['X-DesignOS-Signature-256']
    expect(receive(secret, header, body.replace('Ada', 'Eve'))).toBe('bad signature')
    expect(receive('another-secret', header, body)).toBe('bad signature')
    // Moving t to make an old delivery look fresh breaks the signature.
    const moved = header.replace(/^t=\d+/, `t=${Math.floor(Date.now() / 1000) + 1}`)
    expect(receive(secret, moved, body)).toBe('bad signature')
    expect(receive(secret, undefined, body)).toBe('bad signature')
  })

  it('a captured delivery replayed more than 5 minutes later is refused', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-17T12:00:00Z'))
    await deliverWebhook('https://8.8.8.8/hook', secret, enquiry)
    const { headers, body } = sent[0]
    const header = headers['X-DesignOS-Signature-256']
    expect(receive(secret, header, body, Date.parse('2026-12-17T12:04:00Z'))).toBe('accepted')
    expect(receive(secret, header, body, Date.parse('2026-12-17T12:05:01Z'))).toBe('too old')
    // Each delivery is signed with its own time.
    vi.setSystemTime(new Date('2026-12-17T12:10:00Z'))
    await deliverWebhook('https://8.8.8.8/hook', secret, enquiry)
    expect(sent[1].headers['X-DesignOS-Signature-256']).toMatch(/^t=1797509400,/)
  })

  it('never sends to internal addresses or plain http', async () => {
    for (const url of [
      'https://127.0.0.1/hook',
      'https://169.254.169.254/latest/meta-data',
      'https://[::1]/hook',
      'https://10.0.0.5/hook',
      'http://8.8.8.8/hook',
    ])
      expect(await deliverWebhook(url, secret, enquiry)).toBe('blocked')
    expect(sent).toHaveLength(0)
  })
})
