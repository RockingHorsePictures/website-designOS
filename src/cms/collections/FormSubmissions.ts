import type { Access, CollectionConfig } from 'payload'
import { administrator } from '../access'

// Enquiries contain personal data: people with editor accounts can read them; AI accounts cannot.
// Submissions are never part of site releases. Records are created only by /api/forms/contact.
const staff: Access = ({ req }) => ['admin', 'editor'].includes(req.user?.role || '')
// What the visitor sent, and how it was delivered, cannot be changed afterwards: only the status
// and internal notes are editable.
const fixed = { update: () => false }
export const FormSubmissions: CollectionConfig = {
  slug: 'form-submissions',
  labels: { singular: 'Enquiry', plural: 'Enquiries' },
  admin: {
    group: 'Enquiries',
    useAsTitle: 'name',
    defaultColumns: ['name', 'email', 'status', 'createdAt'],
    description:
      'Messages sent through Contact sections. Delete records you no longer need; they are personal data.',
  },
  access: { create: () => false, read: staff, update: staff, delete: administrator },
  fields: [
    {
      name: 'status',
      type: 'select',
      options: ['new', 'replied', 'archived', 'spam'],
      defaultValue: 'new',
      required: true,
      admin: { position: 'sidebar' },
    },
    {
      name: 'form',
      type: 'relationship',
      relationTo: 'forms',
      access: fixed,
      admin: { readOnly: true },
    },
    { name: 'name', type: 'text', access: fixed, admin: { readOnly: true } },
    { name: 'email', type: 'email', access: fixed, admin: { readOnly: true } },
    { name: 'message', type: 'textarea', access: fixed, admin: { readOnly: true } },
    {
      name: 'data',
      label: 'All answers',
      type: 'json',
      access: fixed,
      admin: { readOnly: true },
    },
    {
      name: 'delivery',
      label: 'Webhook delivery',
      type: 'text',
      access: fixed,
      admin: { readOnly: true, position: 'sidebar' },
    },
    { name: 'page', type: 'text', access: fixed, admin: { readOnly: true, position: 'sidebar' } },
    {
      name: 'channel',
      type: 'select',
      options: ['live', 'preview'],
      defaultValue: 'live',
      access: fixed,
      admin: { readOnly: true, position: 'sidebar' },
    },
    { name: 'notes', type: 'textarea', label: 'Internal notes' },
    // Salted hash used only for rate limiting; the address itself is never stored.
    { name: 'senderKey', type: 'text', index: true, access: fixed, admin: { hidden: true } },
  ],
}
