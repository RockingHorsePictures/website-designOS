'use client'
import { useAuth, useDocumentInfo } from '@payloadcms/ui'
import { canEdit, canPublish } from '../lib/roles'

// Site-wide tools in the side menu (Locked content, Calendar, Preview comments, Find and replace, Activity, Changes by AI), for the roles that can use them (src/lib/roles.ts). Kept apart
// from WorkspaceNav so src/editor/Workspace.tsx stays free of Payload UI imports.
export function WorkspaceLinks() {
  const { user } = useAuth()
  const someone = user as { role?: string } | null
  return (
    <div className="dos-nav-home dos-nav-tools">
      <a href="/admin/locked" className="dos-nav-locked">
        Locked content
      </a>
      <a href="/admin/calendar" className="dos-nav-locked">
        Calendar
      </a>
      <a href="/admin/preview-comments" className="dos-nav-locked">
        Preview comments
      </a>
      {canEdit(someone) && (
        <a href="/admin/find-replace" className="dos-nav-locked">
          Find and replace
        </a>
      )}
      {canPublish(someone) && (
        <>
          <a href="/admin/activity" className="dos-nav-locked">
            Activity
          </a>
          <a href="/admin/ai-changes" className="dos-nav-locked">
            Changes by AI
          </a>
        </>
      )}
    </div>
  )
}

// "Activity" beside a record's save controls: its history in the activity log (editors and
// administrators, src/lib/activity.ts).
export function RecordActivityLink() {
  const { user } = useAuth()
  const { id, collectionSlug, globalSlug } = useDocumentInfo()
  if (!canPublish(user as { role?: string } | null)) return null
  const query = globalSlug
    ? `global=${encodeURIComponent(globalSlug)}`
    : collectionSlug && id !== undefined && id !== null
      ? `collection=${encodeURIComponent(collectionSlug)}&id=${encodeURIComponent(String(id))}`
      : null
  if (!query) return null
  return (
    <a className="dos-record-nav__link dos-record-activity" href={`/admin/activity?${query}`}>
      Activity
    </a>
  )
}
