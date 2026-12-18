import { randomBytes } from 'node:crypto'
import { redirect } from 'next/navigation'
import { cms } from '@/lib/cms'
import { googleEnabled } from '@/lib/auth/google'
import { SetupForm } from './SetupForm'
import { codePreview, liveAddress } from '@/lib/code-preview'
import { setupCodeRequired } from './actions'
import { setupCodeStrong } from '@/lib/setup-code'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Set up your website', robots: { index: false, follow: false } }

export default async function Setup() {
  if (codePreview())
    return (
      <main className="setup">
        <div className="setup-card">
          <h1>Set up your website on its live address</h1>
          <p className="setup-lead">
            This is a code preview: a test copy for checking design and code changes, so nothing can
            be saved here. Create your administrator on your live address instead
            {liveAddress() ? `: ${liveAddress()}/setup` : ''}.
          </p>
        </div>
      </main>
    )
  const payload = await cms()
  if ((await payload.count({ collection: 'users', overrideAccess: true })).totalDocs)
    redirect('/admin')
  const needsCode = await setupCodeRequired()
  const code = process.env.DESIGNOS_SETUP_CODE || ''
  const configured = !needsCode || setupCodeStrong(code)
  // A fresh random code to copy, for owners who haven't chosen one (shown only before setup).
  const suggestion = randomBytes(18).toString('base64url')
  return (
    <main className="setup">
      <div className="setup-card">
        <div className="setup-mark" aria-hidden="true">
          D
        </div>
        <h1>Welcome to your new website</h1>
        <p className="setup-lead">
          Create the administrator account for this site. You can invite your team afterwards.
        </p>
        {configured ? (
          <SetupForm needsCode={needsCode} google={googleEnabled()} />
        ) : (
          <div className="setup-help">
            <p>
              <strong>One step first:</strong>{' '}
              {code ? 'your setup code is too short. Change' : 'add an environment variable named'}{' '}
              <code>DESIGNOS_SETUP_CODE</code> in your Vercel project → Settings → Environment
              Variables to 16 or more random characters, then redeploy. It stops anyone else
              claiming this site before you do.
            </p>
            <p>
              You can use this one, made just now: <code>{suggestion}</code>
            </p>
          </div>
        )}
      </div>
    </main>
  )
}
