import { cms, currentUser } from '@/lib/cms'
import { calendarMonth } from '@/lib/content-calendar'

// The content calendar (src/lib/content-calendar.ts): one month of blog posts.
export async function GET(request: Request) {
  const value = await calendarMonth(
    await cms(),
    await currentUser(),
    new URL(request.url).searchParams.get('month') || '',
  )
  if (!value) return Response.json({ error: 'Sign in.' }, { status: 401 })
  return Response.json(value, { headers: { 'Cache-Control': 'private, no-store' } })
}
