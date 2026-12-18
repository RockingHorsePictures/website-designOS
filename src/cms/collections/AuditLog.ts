import type { CollectionConfig } from 'payload'
import { administrator } from '../access'
import { auditActions } from '../../lib/audit/actions'

// What people (and AI connections) did that matters for security: sign-ins, publishing,
// approvals and locks, account and role changes, imports and deletions. Only server code writes
// entries (src/lib/audit); nobody can create, change or delete one through the API or the admin,
// and only administrators can read them. Entries older than 12 months are removed.
export const AuditLog: CollectionConfig = {
  slug: 'audit-log',
  labels: { singular: 'Audit log entry', plural: 'Audit log' },
  defaultSort: '-createdAt',
  disableDuplicate: true,
  admin: {
    group: 'Administration',
    useAsTitle: 'summary',
    defaultColumns: ['createdAt', 'summary', 'actorEmail', 'action'],
    description:
      'Who signed in, published, approved or locked content, changed accounts, imported and deleted. Entries cannot be changed or deleted, and are kept for 12 months.',
  },
  access: {
    read: administrator,
    create: () => false,
    update: () => false,
    delete: () => false,
  },
  fields: [
    {
      name: 'action',
      type: 'select',
      required: true,
      index: true,
      options: auditActions.map(({ value, label }) => ({ value, label })),
    },
    { name: 'summary', type: 'text', required: true },
    { name: 'actorEmail', type: 'text', label: 'Who', index: true },
    { name: 'actorRole', type: 'text', label: 'Role' },
    { name: 'actorId', type: 'number', label: 'Account ID' },
    { name: 'targetCollection', type: 'text', label: 'Collection' },
    { name: 'targetId', type: 'text', label: 'Record ID' },
    { name: 'ip', type: 'text', label: 'Network address' },
    { name: 'detail', type: 'json' },
    {
      name: 'alert',
      type: 'checkbox',
      label: 'Security alert',
      index: true,
      admin: {
        description: 'Every administrator was told (by email, and on Overview for 14 days).',
      },
    },
  ],
}
