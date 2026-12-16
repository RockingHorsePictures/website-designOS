import { cms, currentUser } from '@/lib/cms'
import { invitationDays, inviteTeammate } from '@/lib/invitation'
import { isPersonRole } from '@/lib/roles'

// Administrators invite teammates by email (src/lib/invitation.ts): the account gets an unusable
// random password, and the invitation, in the site's name, links to setting a password (for 7
// days) and/or signing in with Google.
export async function POST(request: Request) {
  const user = await currentUser()
  if (user?.role !== 'admin')
    return Response.json({ error: 'Only administrators can invite people.' }, { status: 403 })
  const origin = new URL(request.url).origin
  if (request.headers.get('origin') !== origin)
    return Response.json({ error: 'Invalid origin.' }, { status: 403 })
  const body = (await request.json().catch(() => ({}))) as {
    name?: string
    email?: string
    role?: string
  }
  const email = String(body.email || '')
    .trim()
    .toLowerCase()
  const name =
    String(body.name || '')
      .trim()
      .slice(0, 120) || email
  const role = isPersonRole(body.role) ? body.role : 'editor'
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    return Response.json({ error: 'Enter a valid email address.' }, { status: 400 })
  const payload = await cms()
  if ((await payload.count({ collection: 'users', where: { email: { equals: email } } })).totalDocs)
    return Response.json({ error: 'That person already has an account.' }, { status: 409 })
  const { emailed, link, google } = await inviteTeammate(payload, user, {
    name,
    email,
    role,
    site: origin,
  })
  const message = emailed
    ? `We emailed ${email} an invitation${link ? ` with a link to set their password (it works for ${invitationDays} days)` : ' to sign in with Google'}.`
    : link
      ? `Account created, but email is not set up, so send ${name} this link yourself. It sets their password and works once, for ${invitationDays} days.${google ? ` They can also sign in with Google using ${email}.` : ''}`
      : google
        ? `${name} can now sign in with Google using ${email}. Email is not set up, so let them know yourself.`
        : `Account created, but this site has no way for ${name} to sign in: password sign-in is off for their role and Sign in with Google is not set up.`
  // The link is shown to the administrator only when it could not be emailed.
  return Response.json({ ok: true, message, ...(emailed ? {} : { link }) })
}
