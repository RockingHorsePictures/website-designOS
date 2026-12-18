import { readableAnswers, type Questions } from './enquiry-answers'

// Enquiries as a CSV file for a spreadsheet: one row each, the usual details first, then one
// column per question (named by the question, as the answers view shows it).
export type EnquiryRow = {
  createdAt?: string | null
  status?: string | null
  form?: { title?: string | null } | number | null
  name?: string | null
  email?: string | null
  page?: string | null
  channel?: string | null
  notes?: string | null
  data?: unknown
  questions?: unknown
}
export const statusLabels: Record<string, string> = {
  new: 'New',
  replied: 'Replied',
  archived: 'Archived',
  spam: 'Spam',
}

// A spreadsheet runs a cell starting with = + - @ (or a tab or return) as a formula; such text is
// kept as text by a leading apostrophe.
export function csvCell(value: unknown): string {
  let text = value === null || value === undefined ? '' : String(value)
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

export function enquiriesCSV(rows: EnquiryRow[]): string {
  const columns: { key: string; label: string }[] = []
  const seen = new Set<string>()
  const answers = rows.map((row) => {
    const list = readableAnswers(row.data, row.questions as Questions | null)
    for (const answer of list)
      if (!seen.has(answer.key)) {
        seen.add(answer.key)
        columns.push({ key: answer.key, label: answer.label })
      }
    return new Map(list.map((a) => [a.key, a.kind === 'empty' ? '' : a.text]))
  })
  const header = [
    'Received',
    'Status',
    'Form',
    'Name',
    'Email',
    'Page',
    'Sent from',
    'Internal notes',
    ...columns.map((c) => c.label),
  ]
  const lines = rows.map((row, i) =>
    [
      row.createdAt ?? '',
      statusLabels[row.status ?? ''] ?? row.status ?? '',
      typeof row.form === 'object' && row.form
        ? (row.form.title ?? '')
        : row.form
          ? 'A form'
          : 'Contact section',
      row.name ?? '',
      row.email ?? '',
      row.page ?? '',
      row.channel === 'preview' ? 'Preview' : 'Live site',
      row.notes ?? '',
      ...columns.map((c) => answers[i].get(c.key) ?? ''),
    ]
      .map(csvCell)
      .join(','),
  )
  // A byte-order mark so spreadsheet apps read accents and £ correctly.
  return `﻿${[header.map(csvCell).join(','), ...lines].join('\r\n')}\r\n`
}
