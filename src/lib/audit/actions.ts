// The kinds of audit log entry (src/cms/collections/AuditLog.ts). New kinds are only ever added:
// each is a database enum value.
export const auditActions = [
  { value: 'sign-in', label: 'Signed in' },
  { value: 'sign-in-refused', label: 'Sign-in refused' },
  { value: 'second-step', label: 'Two-step code entered' },
  { value: 'second-step-refused', label: 'Two-step code refused' },
  { value: 'two-factor-reset', label: 'Two-step sign-in reset' },
  { value: 'recovery-codes', label: 'Recovery codes replaced' },
  { value: 'account-created', label: 'Account created' },
  { value: 'role-changed', label: 'Role changed' },
  { value: 'password-changed', label: 'Password changed' },
  { value: 'preview', label: 'Preview saved' },
  { value: 'publish', label: 'Published' },
  { value: 'unpublish', label: 'Unpublished' },
  { value: 'approved', label: 'Approved' },
  { value: 'locked', label: 'Locked' },
  { value: 'unlocked', label: 'Approval removed' },
  { value: 'import', label: 'Content import started' },
  { value: 'demo-removed', label: 'Demo content removed' },
  { value: 'deleted', label: 'Deleted' },
  { value: 'session-ended', label: 'Session signed out' },
  { value: 'ai-connected', label: 'AI connected' },
  { value: 'ai-connection-refused', label: 'AI connection refused' },
  { value: 'ai-disconnected', label: 'AI disconnected' },
  { value: 'ai-editing', label: 'AI editing changed' },
  { value: 'signed-out-everywhere', label: 'Signed out everywhere' },
] as const
export type AuditAction = (typeof auditActions)[number]['value']
