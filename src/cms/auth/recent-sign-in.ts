import type { PayloadRequest } from 'payload'

// Whether the signed-in person started this session (by password or Google) in the last 15
// minutes. Refreshing a session keeps its start time. Changing an email address or password, or
// making new recovery codes, needs one.
export const recentSignIn = 15 * 60 * 1000
export async function recentlySignedIn(req: PayloadRequest) {
  const sid = (req.user as { _sid?: string } | null)?._sid
  if (!req.user || req.user.collection !== 'users' || !sid) return false
  const me = (await req.payload.db.findOne({
    collection: 'users',
    where: { id: { equals: req.user.id } },
    req,
  })) as { sessions?: { id: string; createdAt: string | Date }[] } | null
  const session = me?.sessions?.find((s) => s.id === sid)
  return Boolean(session && Date.now() - new Date(session.createdAt).getTime() < recentSignIn)
}
