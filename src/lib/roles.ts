// Who may do what (owner decisions, 2026-12-16). Server code checks these; the admin hides what a
// role cannot do. Per-collection permissions come after 1.0.
//   Administrator: everything, including people, AI access and security settings.
//   Editor: edits, approves, locks and unlocks, deletes and publishes; reads enquiries.
//   Contributor: edits and saves in the workspace. Cannot approve, lock, unlock, delete or
//     publish; their changes go back to "editable default" until an editor approves them.
//   Reviewer: reads everything except enquiries, approves content and signs off claims and
//     facts. Cannot edit content or publish.
//   AI contributor: edits unlocked content through the AI bridge only (src/cms/ai-bridge.ts).
export const roles = ['admin', 'editor', 'contributor', 'reviewer', 'ai'] as const
export type Role = (typeof roles)[number]
// The roles a person can be invited as (AI accounts are connected, not invited).
export const peopleRoles = ['admin', 'editor', 'contributor', 'reviewer'] as const
export type PersonRole = (typeof peopleRoles)[number]

export const roleLabels: Record<Role, string> = {
  admin: 'Administrator',
  editor: 'Editor',
  contributor: 'Contributor',
  reviewer: 'Reviewer',
  ai: 'AI contributor',
}
export const roleDescriptions: Record<PersonRole, string> = {
  admin: 'Everything an editor does, plus people, AI access and security settings.',
  editor: 'Edits, approves, locks and publishes, and answers enquiries.',
  contributor: 'Edits and saves. An editor approves and publishes their changes.',
  reviewer: 'Reads everything, approves content and signs off claims. Doesn’t edit or publish.',
}
export const isPersonRole = (value: unknown): value is PersonRole =>
  (peopleRoles as readonly unknown[]).includes(value)

type Someone = { role?: string | null } | null | undefined
const is = (user: Someone, ...allowed: Role[]) => (allowed as string[]).includes(user?.role || '')

// Publish (Save to Preview, Publish to Live, schedule), lock and unlock, delete, read enquiries,
// and change where visitors' data goes.
export const canPublish = (user: Someone) => is(user, 'admin', 'editor')
// Create and change content (AI: unlocked content through the bridge, and never sign-offs).
export const canEdit = (user: Someone) => is(user, 'admin', 'editor', 'contributor', 'ai')
// Approve fields and sign off claims and facts.
export const canSignOff = (user: Someone) => is(user, 'admin', 'editor', 'reviewer')
export const isReviewer = (user: Someone) => is(user, 'reviewer')
// Changes that still need an editor's approval: AI and contributor edits.
export const needsApproval = (user: Someone) => is(user, 'ai', 'contributor')
