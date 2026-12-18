import type { AdminViewServerProps } from 'payload'
import { DefaultTemplate } from '@payloadcms/next/templates'
import { Gutter } from '@payloadcms/ui'
import { canPublish } from '@/lib/roles'
import { Activity } from './Activity'

// Admin → Activity (src/lib/activity.ts).
export async function ActivityView({ initPageResult, params, searchParams }: AdminViewServerProps) {
  const { req, locale, permissions, visibleEntities } = initPageResult
  const user = req.user as { role?: string } | null
  // The filters in the address (a record's history: ?collection=pages&id=3, or ?global=theme).
  const filters = new URLSearchParams()
  for (const key of ['collection', 'id', 'global', 'actor']) {
    const value = (searchParams as Record<string, unknown> | undefined)?.[key]
    if (typeof value === 'string' && value) filters.set(key, value.slice(0, 200))
  }
  // Names for the kinds of record, as the admin shows them.
  const kinds = Object.fromEntries([
    ...req.payload.config.collections.map((c) => [
      c.slug,
      typeof c.labels?.singular === 'string' ? c.labels.singular : c.slug,
    ]),
    ...req.payload.config.globals.map((g) => [
      `global:${g.slug}`,
      typeof g.label === 'string' ? g.label : g.slug,
    ]),
  ])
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
        <div className="dos-activity">
          <h1>Activity</h1>
          {user && canPublish(user) ? (
            <>
              <p>
                Every change people make to the site&rsquo;s content and settings, newest first,
                with what each field said before and after. Changes by AI are under{' '}
                <a href="/admin">Overview → Changes by AI</a>, where they can be undone. To put a
                record back as it was, open it and use <strong>Versions</strong>.
              </p>
              <Activity kinds={kinds} initial={filters.toString()} />
            </>
          ) : (
            <p>Only editors and administrators can see the activity log.</p>
          )}
        </div>
      </Gutter>
    </DefaultTemplate>
  )
}
