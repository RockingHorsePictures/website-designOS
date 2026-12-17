import { indexNowKey } from '@/lib/search/indexnow'

// The IndexNow key, served to search engines at /<key>.txt (src/proxy.ts rewrites it here).
export function GET() {
  const key = indexNowKey()
  return key
    ? new Response(key, {
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'public, max-age=3600',
        },
      })
    : new Response('Not configured', { status: 404 })
}
