import { afterEach, describe, expect, it, vi } from 'vitest'
import { breachCount, sha1Hex, timesBreached } from '../../src/lib/auth/breached-password'

describe('breached-password check (Have I Been Pwned range API)', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('hashes with SHA-1, upper case', () => {
    expect(sha1Hex('password')).toBe('5BAA61E4C9B93F3F0682250B6CF8331B7EE68FD8')
  })

  it('reads the count for the hash suffix, ignoring padding decoys and other hashes', () => {
    const body = [
      '0018A45C4D1DEF81644B54AB7F969B88D65:10',
      '1E4C9B93F3F0682250B6CF8331B7EE68FD8:9659365',
      '00D4F6E8FA6EECAD2A3AA415EEC418D38EC:0',
    ].join('\r\n')
    expect(breachCount(body, '1E4C9B93F3F0682250B6CF8331B7EE68FD8')).toBe(9659365)
    expect(breachCount(body, '00D4F6E8FA6EECAD2A3AA415EEC418D38EC')).toBe(0)
    expect(breachCount(body, 'FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF')).toBe(0)
  })

  it('sends only the first five hash characters, with padding asked for', async () => {
    const calls: { url: string; headers: Record<string, string> }[] = []
    vi.stubGlobal('fetch', async (url: string, init: { headers: Record<string, string> }) => {
      calls.push({ url, headers: init.headers })
      return new Response('1E4C9B93F3F0682250B6CF8331B7EE68FD8:3\n')
    })
    expect(await timesBreached('password')).toBe(3)
    expect(calls).toHaveLength(1)
    expect(calls[0].url).toBe('https://api.pwnedpasswords.com/range/5BAA6')
    expect(calls[0].url).not.toContain('5BAA61')
    expect(calls[0].headers['Add-Padding']).toBe('true')
    expect(await timesBreached('a-long-unusual-password-for-tests')).toBe(0)
  })

  it('answers null (allowed) when the service cannot be reached', async () => {
    vi.stubGlobal('fetch', async () => {
      throw new Error('offline')
    })
    expect(await timesBreached('password')).toBeNull()
    vi.stubGlobal('fetch', async () => new Response('busy', { status: 503 }))
    expect(await timesBreached('password')).toBeNull()
  })
})
