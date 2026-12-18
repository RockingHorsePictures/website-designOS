import { describe, expect, it } from 'vitest'
import { csvCell, enquiriesCSV } from '../../src/lib/enquiry-csv'

describe('enquiries as CSV', () => {
  it('keeps formulas, commas, quotes and line breaks as plain text', () => {
    expect(csvCell('=HYPERLINK("http://x")')).toBe(`"'=HYPERLINK(""http://x"")"`)
    expect(csvCell('+44 20 7946 0000')).toBe(`'+44 20 7946 0000`)
    expect(csvCell('-1')).toBe(`'-1`)
    expect(csvCell('@sum')).toBe(`'@sum`)
    expect(csvCell('a, b')).toBe('"a, b"')
    expect(csvCell('one\ntwo')).toBe('"one\ntwo"')
    expect(csvCell(null)).toBe('')
  })
  it('has one row per enquiry and one column per question', () => {
    const csv = enquiriesCSV([
      {
        createdAt: '2026-12-16T10:00:00.000Z',
        status: 'new',
        form: { title: 'Demo enquiry form' },
        name: 'Ada',
        email: 'ada@example.com',
        page: '/',
        channel: 'live',
        data: { name: 'Ada', budget: 'small', consent: true },
        questions: {
          fields: [
            { key: 'name', label: 'Name' },
            { key: 'budget', label: 'Budget', choices: { small: 'Under £5k' } },
            { key: 'consent', label: 'I agree', type: 'checkbox' },
          ],
        },
      },
      { status: 'spam', name: 'Bot', data: { message: 'Buy now' } },
    ])
    expect(csv.startsWith('﻿')).toBe(true)
    const [header, first, second] = csv.slice(1).trim().split('\r\n')
    expect(header).toBe(
      'Received,Status,Form,Name,Email,Page,Sent from,Internal notes,Name,Budget,I agree,Message',
    )
    expect(first).toBe(
      '2026-12-16T10:00:00.000Z,New,Demo enquiry form,Ada,ada@example.com,/,Live site,,Ada,Under £5k,Yes,',
    )
    expect(second).toBe(',Spam,Contact section,Bot,,,Live site,,,,,Buy now')
  })
})
