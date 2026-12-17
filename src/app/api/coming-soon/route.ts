import { comingSoonHTML, comingSoonRetryAfter } from '@/lib/coming-soon'
import { defaultLocale } from '@/lib/locales'

// Where src/proxy.ts sends Live addresses while no release is Live (src/lib/coming-soon.ts).
export const dynamic = 'force-dynamic'
const respond = (body: string | null) =>
  new Response(body, {
    status: 503,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Retry-After': String(comingSoonRetryAfter),
      'Cache-Control': 'no-store',
    },
  })
export const GET = (request: Request) =>
  respond(comingSoonHTML(new URL(request.url).searchParams.get('locale') || defaultLocale))
export const HEAD = () => respond(null)
