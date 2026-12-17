import type { AdminViewServerProps } from 'payload'
import { DefaultTemplate } from '@payloadcms/next/templates'
import { Gutter } from '@payloadcms/ui'
import { canPublish } from '@/lib/roles'
import { AIChanges } from './AIChanges'

// Admin → Changes by AI (src/lib/ai-live/changes.ts).
export async function AIChangesView({
  initPageResult,
  params,
  searchParams,
}: AdminViewServerProps) {
  const { req, locale, permissions, visibleEntities } = initPageResult
  const user = req.user as { role?: string } | null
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
        <div className="dos-activity dos-ai-review">
          <h1>Changes by AI</h1>
          {user && canPublish(user) ? (
            <>
              <p>
                Everything your AI connection changed on this site, newest first, grouped by task,
                with its reason and what each field said before and after. AI changes are drafts:
                nothing reaches the site until someone saves a Preview and publishes. Undo restores
                only what the AI changed and keeps anything a person changed since. Undoing
                something the AI added removes it, so you&rsquo;ll be asked first.
              </p>
              <AIChanges
                kinds={kinds}
                batch={
                  typeof searchParams?.batch === 'string' &&
                  /^[A-Za-z0-9_-]{1,100}$/.test(searchParams.batch)
                    ? searchParams.batch
                    : undefined
                }
              />
            </>
          ) : (
            <p>Only editors and administrators can review changes by AI.</p>
          )}
        </div>
      </Gutter>
    </DefaultTemplate>
  )
}
