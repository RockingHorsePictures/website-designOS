import { createHmac } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { webhookSignatures } from '../../src/lib/forms'
import { securityTxt } from '../../src/lib/security-txt'
import { withoutPagePasswords } from '../../src/cms/collections/Releases'
import { pageAccessReturn } from '../../src/lib/page-access'

describe('webhook signatures', () => {
  it('sign the time with the body, and keep the body-only signature', () => {
    const json = '{"name":"Ada"}'
    const now = Date.UTC(2027, 0, 1, 12)
    const headers = webhookSignatures('secret', json, now)
    const t = Math.floor(now / 1000)
    const hmac = (value: string) => createHmac('sha256', 'secret').update(value).digest('hex')
    expect(headers['X-DesignOS-Signature-256']).toBe(`t=${t},v1=${hmac(`${t}.${json}`)}`)
    expect(headers['X-DesignOS-Signature']).toBe(`sha256=${hmac(json)}`)
    // A replay later carries the old time, which the receiver refuses.
    expect(webhookSignatures('secret', json, now + 600_000)['X-DesignOS-Signature-256']).not.toBe(
      headers['X-DesignOS-Signature-256'],
    )
  })
})

describe('security.txt', () => {
  it('names a contact and an expiry under a year ahead', () => {
    const now = Date.UTC(2027, 0, 1)
    const body = securityTxt('security@example.test', 'https://example.test', now)!
    expect(body).toContain('Contact: mailto:security@example.test')
    expect(body).toContain('Canonical: https://example.test/.well-known/security.txt')
    const expires = new Date(/Expires: (.+)/.exec(body)![1]).getTime()
    expect(expires).toBeGreaterThan(now)
    expect(expires - now).toBeLessThan(365 * 86_400_000)
    expect(securityTxt('https://example.test/report', 'https://example.test')).toContain(
      'Contact: https://example.test/report',
    )
    expect(securityTxt('  ', 'https://example.test')).toBeNull()
  })
})

describe('releases read through the API', () => {
  it('have no page-password hashes, in any language', () => {
    const snapshot = {
      version: 1,
      collections: { pages: [{ id: 1, pagePassword: 'scrypt$a$b', title: 'Private' }] },
      translations: { fr: { collections: { pages: [{ id: 1, pagePassword: 'scrypt$a$b' }] } } },
    }
    const shown = JSON.stringify(withoutPagePasswords(snapshot))
    expect(shown).not.toContain('pagePassword')
    expect(shown).toContain('Private')
    expect(snapshot.collections.pages[0].pagePassword).toBe('scrypt$a$b')
  })
})

describe('the page-password form', () => {
  const at = (referer: string, back = '/') =>
    pageAccessReturn(
      new Request('https://site.example/api/page-access', { method: 'POST', headers: { referer } }),
      back,
    )
  it('returns only to this site, whatever the Referer says', () => {
    for (const referer of [
      'https://site.example//evil.example/x',
      'https://evil.example/x',
      'https://evil.example/preview/x',
      'not a url',
    ]) {
      const { returnTo } = at(referer, '//evil.example')
      expect(returnTo.origin).toBe('https://site.example')
      expect(new URL(returnTo.href).host).toBe('site.example')
    }
    expect(at('https://evil.example/preview/x').channel).toBe('live')
  })
  it('returns to the page the visitor used', () => {
    expect(at('https://site.example/fr/about?x=1').returnTo.href).toBe(
      'https://site.example/fr/about',
    )
    const preview = at('https://site.example/preview/about')
    expect(preview.channel).toBe('preview')
    expect(preview.returnTo.pathname).toBe('/preview/about')
    expect(at('', '/team').returnTo.pathname).toBe('/team')
    // Without a Referer, the form's own address keeps the language and the Preview channel.
    expect(at('', '/fr/about').returnTo.pathname).toBe('/fr/about')
    const noReferer = at('', '/preview/fr/about')
    expect(noReferer.channel).toBe('preview')
    expect(noReferer.returnTo.pathname).toBe('/preview/fr/about')
    // A Referer from another site never chooses Preview, whatever the form says.
    expect(at('https://evil.example/x', '/preview/about').channel).toBe('live')
  })
})
