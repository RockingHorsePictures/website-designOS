'use client'
import { SiteLink as Link } from '@/components/site/SiteLink'
import { useText } from '@/components/site/InterfaceText'

// Shown in place of a page that failed to render, inside the site's own layout and theme. The
// reference matches the server's log entry; it reveals nothing about the error itself.
export default function SiteError({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = error instanceof Error ? (error as Error & { digest?: string }).digest : undefined
  const t = useText()
  return (
    <main id="main">
      <section className="site-error">
        <h1>{t('errorHeading')}</h1>
        <p>{t('errorMessage')}</p>
        <p>
          <button type="button" onClick={() => retry()}>
            {t('tryAgain')}
          </button>{' '}
          <Link href="/">{t('goHome')}</Link>
        </p>
        {digest && <p className="meta">{t('errorReference', { code: digest })}</p>}
      </section>
    </main>
  )
}
