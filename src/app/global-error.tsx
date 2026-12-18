'use client'
import { comingSoonStyle } from '@/lib/coming-soon-style'

// Shown when a page's layout itself fails, for example when the database is unreachable and the
// page has never been cached. It replaces the whole document, so it carries its own styles.
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = error instanceof Error ? (error as Error & { digest?: string }).digest : undefined
  return (
    <html lang="en">
      <body style={{ margin: 0 }}>
        <title>Something went wrong</title>
        <main id="main" style={comingSoonStyle}>
          <h1>Something went wrong</h1>
          <p>This page couldn’t be shown. Please try again in a moment.</p>
          <p>
            <button type="button" onClick={() => retry()}>
              Try again
            </button>
          </p>
          {digest && <p style={{ fontSize: 13, color: '#52525b' }}>Reference: {digest}</p>}
        </main>
      </body>
    </html>
  )
}
