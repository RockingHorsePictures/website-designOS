import type { AdminViewServerProps } from 'payload'
import { DefaultTemplate } from '@payloadcms/next/templates'
import { Gutter } from '@payloadcms/ui'
import { PreviewCommentList } from './PreviewCommentList'

// Admin → Preview comments: every comment people left on Preview pages (src/lib/preview-comments.ts).
export async function PreviewCommentsView({
  initPageResult,
  params,
  searchParams,
}: AdminViewServerProps) {
  const { req, locale, permissions, visibleEntities } = initPageResult
  const user = req.user as { role?: string } | null
  return (
    <DefaultTemplate
      i18n={req.i18n}
      locale={locale}
      params={params}
      payload={req.payload}
      permissions={permissions}
      searchParams={searchParams}
      user={req.user || undefined}
      visibleEntities={visibleEntities}
      // The header's Search, bell and Help, as on Payload's own screens.
      viewActions={req.payload.config.admin?.components?.actions}
    >
      <Gutter>
        <div className="dos-activity dos-preview-comments">
          <h1>Preview comments</h1>
          {user && user.role !== 'ai' ? (
            <>
              <p>
                What people said while checking the Preview, newest first. To add one, open a page
                in Preview and choose <strong>Comments</strong> in the bar at the bottom; select
                words first to quote them. Only people signed in to the admin see comments.
              </p>
              <PreviewCommentList />
            </>
          ) : (
            <p>Sign in to read comments on the Preview.</p>
          )}
        </div>
      </Gutter>
    </DefaultTemplate>
  )
}
