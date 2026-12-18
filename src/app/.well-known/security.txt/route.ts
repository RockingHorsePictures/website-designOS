import { siteCMS } from '@/lib/site'
import { securityTxt } from '@/lib/security-txt'
import { siteOrigin } from '@/lib/urls'

export const dynamic = 'force-dynamic'

// The contact is SECURITY_CONTACT (an email address or https URL) or, without it, the email
// address in the Live Site settings. A site with neither publishes no file rather than a wrong one.
export async function GET() {
  const configured = process.env.SECURITY_CONTACT?.trim()
  const settings = configured
    ? null
    : await (await siteCMS()).findGlobal({ slug: 'site-settings' }).catch(() => null)
  const body = securityTxt(configured || settings?.email || '', siteOrigin())
  if (!body) return new Response('Not found', { status: 404 })
  return new Response(body, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
    },
  })
}
