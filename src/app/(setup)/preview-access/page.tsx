import { currentUser } from '@/lib/cms'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Preview is private', robots: { index: false, follow: false } }

// Where /preview sends visitors who are not signed in and have no valid share link
// (src/lib/site.ts). Only paths inside /preview are followed after signing in.
export default async function PreviewAccess({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>
}) {
  const { next: requested = '' } = await searchParams
  const next =
    /^\/preview(\/[^\s]*)?$/.test(requested) && !requested.includes('//') ? requested : '/preview'
  const user = await currentUser()
  return (
    <main className="setup">
      <div className="setup-card">
        <div className="setup-mark" aria-hidden="true">
          D
        </div>
        <h1>This preview is private</h1>
        {user ? (
          <p className="setup-lead">
            You are signed in. <a href={next}>Open the preview</a>.
          </p>
        ) : (
          <>
            <p className="setup-lead">
              Sign in to see it, or ask the site owner for a share link. Share links stop working
              after a few days, or when the owner revokes them.
            </p>
            <p>
              <a href={`/admin/login?redirect=${encodeURIComponent(next)}`}>Sign in</a>
            </p>
          </>
        )}
      </div>
    </main>
  )
}
