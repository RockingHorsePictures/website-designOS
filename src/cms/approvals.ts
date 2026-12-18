import type { CollectionBeforeChangeHook } from 'payload'
import { isAI } from './access'
import { needsApproval } from '../lib/roles'

// Human sign-offs vouch for specific content. When an AI account or a contributor (who can't sign
// off: src/lib/roles.ts) changes that content, the sign-off no longer covers it, so it returns to
// unreviewed:
// - an Approved Fact's verification (statement, source, category or what it is about) goes back
//   to Pending, without a verified date;
// - a record's "A person has checked factual claims" is cleared, and after an AI change it is
//   marked as including AI-assisted claims.
// An editor's or administrator's own edit keeps their sign-off: they are the reviewer.

const factContent = [
  'statement',
  'category',
  'sourceNote',
  'sourceURL',
  'publicSource',
  'client',
  'project',
  'service',
]
// Bookkeeping, approvals and ordering: changing these does not change what a reviewer checked.
const notContent = new Set([
  'id',
  'createdAt',
  'updatedAt',
  '_status',
  '_order',
  'position',
  'protection',
  'claimsReviewed',
  'lastReviewed',
  'reviewedBy',
  'aiAssisted',
  'evidence',
  'publishedAt',
  'demo',
])

const normalise = (value: unknown): unknown =>
  Array.isArray(value)
    ? value.map(normalise)
    : value && typeof value === 'object'
      ? 'id' in value && Object.keys(value).length > 1 && 'createdAt' in value
        ? (value as { id: unknown }).id
        : Object.fromEntries(
            Object.entries(value)
              .filter(([k]) => k !== 'id')
              .map(([k, v]) => [k, normalise(v)]),
          )
      : (value ?? null)
const same = (a: unknown, b: unknown) =>
  JSON.stringify(normalise(a)) === JSON.stringify(normalise(b))

export const resetApprovalsOnAIEdit: CollectionBeforeChangeHook = ({
  collection,
  data,
  originalDoc,
  operation,
  req,
}) => {
  // Also a contributor's change: they can't sign off, so what vouched for the old content goes.
  if (operation !== 'update' || !originalDoc || !needsApproval(req.user)) return data
  const changed = (keys: string[]) => keys.some((k) => k in data && !same(data[k], originalDoc[k]))
  if (collection.slug === 'approved-facts') {
    if (originalDoc.verification !== 'pending' && changed(factContent)) {
      data.verification = 'pending'
      data.verifiedAt = null
    }
    return data
  }
  if (
    'claimsReviewed' in originalDoc &&
    changed(Object.keys(data).filter((k) => !notContent.has(k)))
  ) {
    data.claimsReviewed = false
    // A review vouched for the content as it was.
    if (originalDoc.lastReviewed || originalDoc.reviewedBy) {
      data.lastReviewed = null
      data.reviewedBy = null
    }
    if (isAI(req.user)) data.aiAssisted = true
  }
  return data
}
