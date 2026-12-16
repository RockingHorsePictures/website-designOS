import type { Access, CollectionConfig } from 'payload'
import { enquiryExport, enquiryFromPerson } from '../auth/enquiry-endpoints'
import { statusLabels } from '../../lib/enquiry-csv'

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
      'Messages sent through Contact and Form sections. They are personal data: they are removed automatically after the period in Site Settings → Enquiries (12 months unless changed), and you can delete any sooner.',
    components: {
      beforeList: ['/src/editor/EnquiryErasure#EnquiryErasure'],
      beforeListTable: ['/src/editor/EnquiryFilters#EnquiryFilters'],
    },
  },
  // Staff can delete enquiries, including everything from one person on request.
  access: { create: () => false, read: staff, update: staff, delete: staff },
  endpoints: [enquiryFromPerson, enquiryExport],
  fields: [
    {
      name: 'status',
      type: 'select',
      options: Object.entries(statusLabels).map(([value, label]) => ({ value, label })),
      defaultValue: 'new',
      required: true,
      admin: { position: 'sidebar' },
    },
    // Reply by email and mark as replied (src/editor/EnquiryReply.tsx).
    {
      name: 'reply',
      type: 'ui',
      admin: { components: { Field: '/src/editor/EnquiryReply#EnquiryReply' } },
    },
    // Each answer under its question (src/editor/EnquiryAnswers.tsx).
    {
      name: 'answers',
      type: 'ui',
      admin: { components: { Field: '/src/editor/EnquiryAnswers#EnquiryAnswers' } },
    },
    { name: 'notes', type: 'textarea', label: 'Internal notes' },
    {
      type: 'collapsible',
      label: 'As received',
      admin: { initCollapsed: true },
      fields: [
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
          label: 'All answers (as stored)',
          type: 'json',
          access: fixed,
          admin: { readOnly: true },
        },
      ],
    },
    // The questions as the visitor saw them, so later form changes don't relabel old answers.
    { name: 'questions', type: 'json', access: fixed, admin: { hidden: true } },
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
    // Salted hash used only for rate limiting; the address itself is never stored.
    { name: 'senderKey', type: 'text', index: true, access: fixed, admin: { hidden: true } },
  ],
}
