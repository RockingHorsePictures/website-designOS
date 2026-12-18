import { afterEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { proxy } from '../../src/proxy'
import { indexNowKey, notifyIndexNow } from '../../src/lib/search/indexnow'
import { privatePaths } from '../../src/lib/search/crawlers'
import { GET } from '../../src/app/api/indexnow-key/route'

// IndexNow: a key file authorises only addresses in its folder and below, so it must be served
// at the root (https://www.indexnow.org/documentation), where robots.txt doesn't block it.
const key = 'a1b2c3d4-e5f6-4789-abcd-0123456789ab'
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('IndexNow', () => {
  it('serves the key at /<key>.txt, at the root, and nothing for other names', async () => {
    vi.stubEnv('INDEXNOW_KEY', key)
    const response = await proxy(new NextRequest(`https://example.test/${key}.txt`))
    expect(response.headers.get('x-middleware-rewrite')).toBe(
      'https://example.test/api/indexnow-key',
    )
    const other = await proxy(new NextRequest('https://example.test/someone-else-key.txt'))
    expect(other.headers.get('x-middleware-rewrite')).toBeNull()
    const served = GET()
    expect(served.status).toBe(200)
    expect(await served.text()).toBe(key)
    expect(privatePaths.some((p) => `/${key}.txt`.startsWith(p))).toBe(false)
  })
  it('tells search engines where the key is, and covers the pages it lists', async () => {
    vi.stubEnv('INDEXNOW_KEY', key)
    vi.stubEnv('SITE_ENV', 'production')
    vi.stubEnv('NEXT_PUBLIC_SERVER_URL', 'https://example.test')
    const sent = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(
      async () => new Response(null, { status: 200 }),
    )
    vi.stubGlobal('fetch', sent)
    await notifyIndexNow(['/about', '/fr/about'], { warn: () => {} })
    const body = JSON.parse(String(sent.mock.calls[0][1].body))
    expect(body.keyLocation).toBe(`https://example.test/${key}.txt`)
    const folder = new URL('.', body.keyLocation).href
    expect(body.urlList.every((url: string) => url.startsWith(folder))).toBe(true)
  })
  it('ignores a key IndexNow would reject, and says so', async () => {
    expect(indexNowKey('short')).toBeNull()
    expect(indexNowKey('has a space in it')).toBeNull()
    expect(indexNowKey('../../etc/passwd')).toBeNull()
    vi.stubEnv('INDEXNOW_KEY', 'not/valid')
    vi.stubEnv('SITE_ENV', 'production')
    const sent = vi.fn()
    vi.stubGlobal('fetch', sent)
    const warn = vi.fn()
    await notifyIndexNow(['/about'], { warn })
    expect(sent).not.toHaveBeenCalled()
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('IndexNow skipped'))
    expect(GET().status).toBe(404)
  })
})
