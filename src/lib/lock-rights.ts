import type { Payload } from 'payload'
import { canPublish, canSignOff } from './roles'

// Who may change approvals and locks (src/app/api/protection/route.ts, the page composer).
// Approving: editors, administrators and reviewers. Locking: editors and administrators. Removing
// a lock: the same, or only administrators when Site Settings → Locks → Who can unlock says so.
// AI and contributors never do any of these (src/lib/roles.ts).
type Person = { role?: string | null }
export const canApprove = (user: Person) => canSignOff(user)
export const canLock = (user: Person) => canPublish(user)
export async function canUnlock(payload: Payload, user: Person) {
  if (user.role === 'admin') return true
  if (!canLock(user)) return false
  const settings = await payload.findGlobal({ slug: 'site-settings', depth: 0 })
  return settings.unlocking !== 'admins'
}
