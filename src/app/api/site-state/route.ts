import { cms } from '@/lib/cms'
import { channelRelease } from '@/lib/release-cache'

// Whether a release is Live, for src/proxy.ts (Coming soon). Public: it is what any visitor
// sees. While the database is down, the release this server last read still counts.
export const dynamic = 'force-dynamic'
export async function GET() {
  const live = Boolean((await channelRelease(await cms(), 'live'))?.snapshot)
  return Response.json({ live }, { headers: { 'Cache-Control': 'no-store' } })
}
