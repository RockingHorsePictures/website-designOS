import { currentUser } from '@/lib/cms'
import { codePreview, codePreviewMessage } from '@/lib/code-preview'
import { ConnectDecision } from './ConnectDecision'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Connect your AI', robots: { index: false, follow: false } }

// Opened from the link `npm run ai:connect -- live <site>` prints. An administrator types the code
// their AI tool shows, checks the request and approves (or declines) it. A code in the link is
// ignored: following someone else's link must never be enough to connect their tool.
export default async function ConnectAI({
  searchParams,
}: {
  searchParams: Promise<{ code?: string }>
}) {
  const { code = '' } = await searchParams
  const card = (children: React.ReactNode) => (
    <main className="setup">
      <div className="setup-card">
        <div className="setup-mark" aria-hidden="true">
          D
        </div>
        {children}
      </div>
    </main>
  )
  if (codePreview())
    return card(
      <>
        <h1>Connect your AI on the live address</h1>
        <p className="setup-lead">{codePreviewMessage()}</p>
      </>,
    )
  const user = await currentUser()
  if (!user)
    return card(
      <>
        <h1>Connect your AI</h1>
        <p className="setup-lead">Sign in as an administrator first, then open this link again.</p>
        <p>
          <a href={`/admin/login?redirect=${encodeURIComponent('/connect-ai')}`}>Sign in</a>
        </p>
      </>,
    )
  if (user.role !== 'admin')
    return card(
      <>
        <h1>Connect your AI</h1>
        <p className="setup-lead">Only an administrator can connect an AI tool to this website.</p>
      </>,
    )
  return card(
    <>
      <h1>Connect your AI</h1>
      <p className="setup-lead">
        Type the code your AI tool shows (from <code>npm run ai:connect -- live</code>). Codes last
        15 minutes.
      </p>
      {code && (
        <p role="note" className="setup-warning">
          For your safety, links don&apos;t fill in the code. Type the one your own AI tool shows.
        </p>
      )}
      <ul className="setup-list">
        <li>It can read your workspace: pages, records, settings and their approvals.</li>
        <li>
          It can save drafts only while you allow AI edits (Overview → AI editing). Every change is
          listed there with Undo.
        </li>
        <li>
          It can never save a Preview, publish, approve, unlock, change locked fields or delete.
        </li>
      </ul>
      <ConnectDecision />
    </>,
  )
}
