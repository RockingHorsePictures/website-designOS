import { describe, expect, it } from 'vitest'
import { describeDevice, sessionIDFromToken } from '../../src/lib/auth/sessions'

describe('signed-in sessions', () => {
  it('names devices people recognise', () => {
    const cases: [string, string][] = [
      [
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 Edg/140.0.0.0',
        'Edge on Windows',
      ],
      [
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
        'Safari on macOS',
      ],
      [
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
        'Safari on iPhone',
      ],
      [
        'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
        'Chrome on Android',
      ],
      [
        'Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0',
        'Firefox on Linux',
      ],
      ['curl/8.9.1', 'A script or app'],
      ['', 'A script or app'],
    ]
    for (const [ua, name] of cases) expect(describeDevice(ua)).toBe(name)
  })

  it('reads the session ID from a token Payload signed', () => {
    const part = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url')
    expect(sessionIDFromToken(`${part({ alg: 'HS256' })}.${part({ sid: 'abc-123' })}.sig`)).toBe(
      'abc-123',
    )
    expect(sessionIDFromToken(`${part({})}.${part({ id: 1 })}.sig`)).toBeNull()
    expect(sessionIDFromToken('not a token')).toBeNull()
  })
})
