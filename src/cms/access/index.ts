import type { Access, FieldAccess } from 'payload'
import { canPublish, canSignOff } from '../../lib/roles'

// AI accounts are read-only when marked so, or when the owner's "allow AI edits until" time has
// passed (live-site connections: see src/lib/ai-live).
export const readOnlyAI = (
  user:
    | { role?: string; aiReadOnly?: boolean | null; aiWriteUntil?: string | null }
    | null
    | undefined,
) =>
  user?.role === 'ai' &&
  (user.aiReadOnly === true ||
    (Boolean(user.aiWriteUntil) && new Date(user.aiWriteUntil!).getTime() <= Date.now()))

export const isAI = (user: { role?: string } | null | undefined) => user?.role === 'ai'
// Human sign-offs (factual review, fact verification, approved sources): administrators, editors
// and reviewers; never AI or contributors (src/lib/roles.ts). Reviewers can change only these.
export const signOffField: FieldAccess = ({ req }) => canSignOff(req.user)
// Where visitors' data goes (form delivery, analytics, verification codes, webhook secrets):
// administrators and editors only, never AI or contributors.
export const destinationField: FieldAccess = ({ req }) => canPublish(req.user)

// Uploads are public only once released: anonymous visitors can read files that belong to the
// current Live or Preview release, never the whole library or unreleased uploads.
export const releasedAsset =
  (collection: 'media' | 'fonts'): Access =>
  async ({ req, data, isReadingStaticFile }) => {
    if (req.user) return true
    const { publicAssetIDs, publicAssetFilenames } = await import('../../lib/release-assets')
    const { previewOpen } = await import('../../lib/preview-access')
    // Files only the Preview release shows are private along with Preview.
    const withPreview = await previewOpen(req.payload, req.headers?.get('cookie'))
    // Serving a file: allowed only when a current release shows that exact file, even if its
    // record has since been given a new one (the old file is kept for that release). A released
    // record's newer, unreleased file stays private until a release shows it.
    if (isReadingStaticFile) {
      const filename = (data as { filename?: unknown } | undefined)?.filename
      return (
        typeof filename === 'string' &&
        (await publicAssetFilenames(req.payload, collection, withPreview)).has(filename)
      )
    }
    const ids = await publicAssetIDs(req.payload, collection, withPreview)
    return ids.length ? { id: { in: ids } } : false
  }
export const staffField: FieldAccess = ({ req }) => Boolean(req.user)

export const authenticated: Access = ({ req }) => Boolean(req.user)
export const administrator: Access = ({ req }) => req.user?.role === 'admin'
export const adminField: FieldAccess = ({ req }) => req.user?.role === 'admin'
export const publishedOrAuthenticated: Access = ({ req }) =>
  req.user ? true : { _status: { equals: 'published' } }
