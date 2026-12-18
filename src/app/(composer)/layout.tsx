import { cookies } from 'next/headers'
import '@/styles/layers.css'
import '@/styles/proof.css'
import '@/styles/media.css'
import '@/styles/typography.css'
import '@/styles/composer.css'
import '@/styles/picker.css'
import '@/styles/code-preview.css'
import { CodePreviewBanner } from '@/components/site/CodePreviewBanner'
import { InterfaceTextProvider } from '@/components/site/InterfaceText'
import { clientTextKeys, englishText } from '@/lib/interface-text/english'

// The page composer is an editing tool: no website header, footer, analytics or cookie notice.
// Sections that run in the browser (forms, videos) show their phrases in English here.
const englishClientText = Object.fromEntries(
  clientTextKeys.map((key) => [key, englishText[key].text]),
)
export const metadata = { robots: { index: false, follow: false } }
// The composer follows the admin theme: Payload keeps a chosen Light or Dark in this cookie; with
// no choice (Automatic) there is no cookie and composer.css follows the system setting.
const adminThemeCookie = 'payload-theme'
export default async function ComposerLayout({ children }: { children: React.ReactNode }) {
  const chosen = (await cookies()).get(adminThemeCookie)?.value
  const theme = chosen === 'dark' || chosen === 'light' ? chosen : undefined
  return (
    <html lang="en" data-theme={theme}>
      <body className="dos-composer-body">
        <CodePreviewBanner />
        <InterfaceTextProvider text={englishClientText}>{children}</InterfaceTextProvider>
      </body>
    </html>
  )
}
