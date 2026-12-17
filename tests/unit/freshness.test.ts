import { describe, expect, it } from 'vitest'
import { freshnessOf } from '../../src/lib/freshness'
import { resetApprovalsOnAIEdit } from '../../src/cms/approvals'
import { schemaFor, personId } from '../../src/lib/search/metadata'
import { englishText } from '../../src/lib/interface-text'

// E-E-A-T: when content was last updated and who last reviewed it, for visitors and search
// engines. Only people sign off a review; an AI or contributor change clears it.
const person = { id: 4, name: 'Grace Hopper', slug: 'grace-hopper' }
describe('Last updated and Reviewed by', () => {
  it('shows "Last updated" on services, case studies, changed posts and pages that turn it on', () => {
    const doc = { updatedAt: '2026-12-10T09:00:00.000Z' }
    expect(freshnessOf(doc, 'services').updated).toBe(doc.updatedAt)
    expect(freshnessOf(doc, 'case-studies').updated).toBe(doc.updatedAt)
    expect(freshnessOf(doc, 'pages').updated).toBeNull()
    expect(freshnessOf({ ...doc, showLastUpdated: true }, 'pages').updated).toBe(doc.updatedAt)
    // A post changed after the day it was published, not one saved on that day.
    expect(freshnessOf(doc, 'posts', '2026-12-01T10:00:00.000Z').updated).toBe(doc.updatedAt)
    expect(freshnessOf(doc, 'posts', '2026-12-10T08:00:00.000Z').updated).toBeNull()
  })
  it('shows a review only with both its date and its person', () => {
    expect(
      freshnessOf({ lastReviewed: '2026-12-01', reviewedBy: person }, 'pages').reviewed,
    ).toEqual({
      date: '2026-12-01',
      person,
    })
    expect(freshnessOf({ lastReviewed: '2026-12-01' }, 'pages').reviewed).toBeNull()
    expect(freshnessOf({ lastReviewed: '2026-12-01', reviewedBy: 4 }, 'pages').reviewed).toBeNull()
  })
  it('clears the review when AI or a contributor changes the content, not when a reviewer does', () => {
    const originalDoc = {
      title: 'Prices',
      claimsReviewed: true,
      lastReviewed: '2026-12-01',
      reviewedBy: 4,
    }
    const run = (role: string, data: Record<string, unknown>) =>
      resetApprovalsOnAIEdit({
        collection: { slug: 'pages' },
        data: { ...data },
        originalDoc,
        operation: 'update',
        req: { user: { role } },
      } as never) as Record<string, unknown>
    expect(run('ai', { title: 'New prices' })).toMatchObject({
      lastReviewed: null,
      reviewedBy: null,
      claimsReviewed: false,
    })
    expect(run('contributor', { title: 'New prices' })).toMatchObject({ lastReviewed: null })
    expect(run('editor', { title: 'New prices' }).lastReviewed).toBeUndefined()
    // Setting the review itself isn't a change to the content.
    expect(run('ai', { lastReviewed: '2026-12-01' }).reviewedBy).toBeUndefined()
  })
  it('tells search engines who reviewed the page and when', () => {
    const page = schemaFor(
      {
        id: 1,
        title: 'Prices',
        slug: 'prices',
        summary: 'S',
        updatedAt: '',
        createdAt: '',
        lastReviewed: '2026-12-01T00:00:00.000Z',
        reviewedBy: person,
      } as never,
      'pages',
      { id: 1, companyName: 'Acme' } as never,
    )
    expect(page['@graph'].find((n) => n['@type'] === 'WebPage')).toMatchObject({
      lastReviewed: '2026-12-01T00:00:00.000Z',
      reviewedBy: { '@type': 'Person', '@id': personId('grace-hopper'), name: 'Grace Hopper' },
    })
  })
  it('has the phrases in English', () => {
    expect(englishText.lastUpdated.text).toContain('{date}')
    expect(englishText.reviewedBy.text).toMatch(/\{name\}.*\{date\}/)
  })
})
