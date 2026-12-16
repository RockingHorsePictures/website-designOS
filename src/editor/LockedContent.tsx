import type { AdminViewServerProps } from 'payload'
import { DefaultTemplate } from '@payloadcms/next/templates'
import { Gutter } from '@payloadcms/ui'
import { lockedContent } from '@/lib/locked-content'
import { canUnlock } from '@/lib/lock-rights'

// Admin → Locked content: every locked field and section on the site, who locked it, and any
// unlock requests still waiting (src/lib/locked-content.ts). Unlocking happens on the record.
const day = (at?: string) =>
  at ? new Date(at).toLocaleDateString('en-GB', { dateStyle: 'medium' }) : ''

export async function LockedContentView({
  initPageResult,
  params,
  searchParams,
}: AdminViewServerProps) {
  const { req, locale, permissions, visibleEntities } = initPageResult
  const user = req.user as { role?: string } | null
  const signedIn = Boolean(user) && user?.role !== 'ai'
  const records = signedIn ? await lockedContent(req.payload) : []
  const unlocking = signedIn && (await canUnlock(req.payload, user!))
  const waiting = records.reduce(
    (count, record) => count + record.locks.filter((lock) => lock.requests.length).length,
    0,
  )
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
        <div className="dos-locked">
          <h1>Locked content</h1>
          {!signedIn ? (
            <p>Sign in as a person to see locked content.</p>
          ) : (
            <>
              <p>
                Locked fields and sections are read-only for everyone, people and AI, until they are
                unlocked.{' '}
                {unlocking
                  ? 'Open a record to unlock it.'
                  : 'On this site only administrators can unlock; use Ask to unlock on the record.'}
              </p>
              {waiting > 0 && (
                <p role="note" className="dos-locked-waiting">
                  {waiting === 1 ? '1 unlock request is' : `${waiting} unlock requests are`}{' '}
                  waiting.
                </p>
              )}
              {records.length === 0 ? (
                <p>Nothing is locked.</p>
              ) : (
                records.map((record) => (
                  <section
                    key={record.href}
                    className="dos-locked-record"
                    aria-label={record.title}
                  >
                    <h2>
                      <a href={record.href}>{record.title}</a>
                    </h2>
                    <ul>
                      {record.locks.map((lock) => (
                        <li key={lock.name}>
                          <span>
                            <strong>{lock.section ? lock.label : `“${lock.label}”`}</strong>
                            {lock.by && ` locked by ${lock.by}`}
                            {lock.at && ` on ${day(lock.at)}`}
                          </span>
                          {lock.requests.length > 0 && (
                            <span className="dos-locked-request">
                              Unlock asked for by{' '}
                              {[...new Set(lock.requests.map((request) => request.by))].join(', ')}{' '}
                              ({day(lock.requests[0].at)})
                            </span>
                          )}
                          <a
                            href={
                              lock.section && record.composer
                                ? record.composer
                                : `${record.href}#approvals`
                            }
                          >
                            {lock.section ? 'Open in the composer' : 'Open'}
                          </a>
                        </li>
                      ))}
                    </ul>
                  </section>
                ))
              )}
            </>
          )}
        </div>
      </Gutter>
    </DefaultTemplate>
  )
}
