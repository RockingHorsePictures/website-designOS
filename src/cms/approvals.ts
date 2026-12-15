import type { CollectionBeforeChangeHook } from 'payload'
import { isAI } from './access'

// Human sign-offs vouch for specific content. When an AI account changes that content, the
// sign-off no longer covers it, so it returns to unreviewed:
// - an Approved Fact's verification (statement, source, category or what it is about) goes back
//   to Pending, without a verified date;
// - a record's "A person has checked factual claims" is cleared, and it is marked as including
//   AI-assisted claims.
// A person's own edit keeps their sign-off: they are the reviewer.

const factContent = [
  'statement',
  'category',
  'sourceNote',
  'sourceURL',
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
  if (operation !== 'update' || !originalDoc || !isAI(req.user)) return data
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
    data.aiAssisted = true
  }
  return data
}
