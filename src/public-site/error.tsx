'use client'
import { SiteLink as Link } from '@/components/site/SiteLink'

// Shown in place of a page that failed to render, inside the site's own layout and theme. The
// reference matches the server's log entry; it reveals nothing about the error itself.
export default function SiteError({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = error instanceof Error ? (error as Error & { digest?: string }).digest : undefined
  return (
    <main id="main">
      <section className="site-error">
        <h1>Something went wrong</h1>
        <p>This page couldn’t be shown. Please try again in a moment.</p>
        <p>
          <button type="button" onClick={() => retry()}>
            Try again
          </button>{' '}
          <Link href="/">Go to the home page</Link>
        </p>
        {digest && <p className="meta">Reference: {digest}</p>}
      </section>
    </main>
  )
}
