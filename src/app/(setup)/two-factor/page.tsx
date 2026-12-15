import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import QRCode from 'qrcode'
import { cms } from '@/lib/cms'
import {
  enrolled,
  needsSecondFactor,
  sessionVerified,
  setupDetails,
  signedInPerson,
} from '@/lib/auth/two-factor'
import { safeReturnPath } from '@/lib/auth/return-path'
import { TwoFactorForm } from './TwoFactorForm'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Two-step sign-in', robots: { index: false, follow: false } }

// The second sign-in step after a password (src/lib/auth/two-factor.ts): set up an authenticator
// app the first time, then enter its code at each sign-in.
export default async function TwoFactor({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>
}) {
  const next = safeReturnPath((await searchParams).next)
  const payload = await cms()
  const request = await headers()
  const person = await signedInPerson(payload, request)
  if (!person) redirect('/admin/login')
  if (needsSecondFactor(person) && sessionVerified(request, person)) redirect(next)
  const required = needsSecondFactor(person)
  const isEnrolled = required && (await enrolled(payload, person.id))
  const setup = required && !isEnrolled ? await setupDetails(payload, person.id) : null
  const qr = setup
    ? await QRCode.toString(setup.url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' })
    : ''
  return (
    <main className="setup">
      <div className="setup-card">
        <div className="setup-mark" aria-hidden="true">
          D
        </div>
        <h1>{setup ? 'Set up two-step sign-in' : 'Two-step sign-in'}</h1>
        <p className="setup-lead">
          {!required
            ? 'This account does not use a code.'
            : setup
              ? 'Every password sign-in to this site also asks for a code from an authenticator app on your phone, so a stolen password is not enough.'
              : 'Enter the code from your authenticator app.'}
        </p>
        <TwoFactorForm
          mode={!required ? 'continue' : setup ? 'setup' : 'code'}
          next={next}
          secret={setup?.secret}
          qr={qr}
          email={person.email}
        />
      </div>
    </main>
  )
}
