import type { CollectionConfig } from 'payload'

// What a sign-in came from, kept beside Payload's own session record (users_sessions) so people
// can tell their sessions apart on the account screen (src/lib/auth/sessions.ts). Server code
// only: nobody reads or writes these through the API. Rows for ended sessions are removed at the
// person's next sign-in.
export const SessionDetails: CollectionConfig = {
  slug: 'session-details',
  admin: { hidden: true },
  access: {
    read: () => false,
    create: () => false,
    update: () => false,
    delete: () => false,
  },
  fields: [
    { name: 'sid', type: 'text', required: true, unique: true, index: true },
    { name: 'userId', type: 'number', required: true, index: true },
    { name: 'device', type: 'text' },
    { name: 'ip', type: 'text' },
    { name: 'method', type: 'text' },
  ],
}
