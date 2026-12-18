import type { Payload } from 'payload'

// Who may change approvals and locks (src/app/api/protection/route.ts, the page composer).
// Approving and locking: anyone who can publish. Removing a lock: the same people, or only
// administrators when Site Settings → Locks → Who can unlock says so. AI never does either.
type Person = { role?: string | null }
export const canApprove = (user: Person) => user.role === 'admin' || user.role === 'editor'
export async function canUnlock(payload: Payload, user: Person) {
  if (user.role === 'admin') return true
  if (!canApprove(user)) return false
  const settings = await payload.findGlobal({ slug: 'site-settings', depth: 0 })
  return settings.unlocking !== 'admins'
}
