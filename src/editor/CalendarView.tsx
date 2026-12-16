import type { AdminViewServerProps } from 'payload'
import { DefaultTemplate } from '@payloadcms/next/templates'
import { Gutter } from '@payloadcms/ui'
import { parseMonth, monthKey } from '@/lib/calendar-dates'
import { ContentCalendar } from './ContentCalendar'

// Admin → Calendar: blog posts by the day they show as published (src/lib/content-calendar.ts).
export async function CalendarView({ initPageResult, params, searchParams }: AdminViewServerProps) {
  const { req, locale, permissions, visibleEntities } = initPageResult
  const user = req.user as { role?: string } | null
  const month = typeof searchParams?.month === 'string' ? searchParams.month : ''
  const { year, month: number } = parseMonth(month)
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
        <div className="dos-activity dos-calendar">
          <h1>Calendar</h1>
          {user && user.role !== 'ai' ? (
            <>
              <p>
                Your blog posts on the day each shows as published, and the next scheduled publish.
                A post reaches visitors with the next publish of the whole site.
              </p>
              <ContentCalendar initialMonth={monthKey(year, number)} />
            </>
          ) : (
            <p>Sign in to see the calendar.</p>
          )}
        </div>
      </Gutter>
    </DefaultTemplate>
  )
}
