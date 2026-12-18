import type { AdminViewServerProps } from 'payload'
import { DefaultTemplate } from '@payloadcms/next/templates'
import { Gutter } from '@payloadcms/ui'
import { canEdit } from '@/lib/roles'
import { FindReplace } from './FindReplace'

// Admin → Find and replace (src/lib/find-replace.ts).
export async function FindReplaceView({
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
        <div className="dos-find">
          <h1>Find and replace</h1>
          {user && canEdit(user) ? (
            <>
              <p>
                Changes words across pages, posts, services, case studies, team, clients, reusable
                blocks, forms, image descriptions, the navigation and Site Settings, in the language
                you&rsquo;re editing. Web addresses, links and email addresses never change, and
                locked fields and sections are left as they are. Changes are saved to your workspace
                and reach the site with your next Preview and Live.
              </p>
              <FindReplace />
            </>
          ) : (
            <p>Your role can read content but not change it.</p>
          )}
        </div>
      </Gutter>
    </DefaultTemplate>
  )
}
