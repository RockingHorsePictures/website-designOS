import { randomBytes } from 'node:crypto'
import type { Payload } from 'payload'
import { passwordPolicy } from '../cms/collections/Users'
import { googleEnabled } from './auth/google'
import type { PersonRole } from './roles'
import { tokenDefaults, validColor } from '../design-system/tokens'

// Inviting a teammate: an account with an unusable random password, then an email in the site's
// name with a link to set a password that works for 7 days (Payload's own reset email lasts an
// hour and says "you requested a reset", which confuses someone who never asked).
export const invitationDays = 7

export type Invitation = {
  site: string
  company: string
  accent?: string
  inverse?: string
  inviter: string
  name: string
  email: string
  role: PersonRole
  // A set-password link, when this person may sign in with a password.
  link: string | null
  google: boolean
}

const roleText: Record<PersonRole, string> = {
  admin: 'an administrator (you can edit, publish and manage people and settings)',
  editor: 'an editor (you can edit and publish the website)',
  contributor: 'a contributor (you can edit the website; an editor approves and publishes)',
  reviewer: 'a reviewer (you can read and approve the website’s content)',
}

export const escapeHTML = (text: string) =>
  text.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  )

export function invitationEmail(invite: Invitation) {
  const host = new URL(invite.site).host
  const company = invite.company || host
  const signIn = `${invite.site}/admin/login`
  const accent = validColor(invite.accent) ? invite.accent : tokenDefaults.accent
  const inverse = validColor(invite.inverse) ? invite.inverse : tokenDefaults.inverse
  const subject = `${invite.inviter} invited you to edit the ${company} website`
  const intro = `${invite.inviter} has invited you to help edit the ${company} website${company === host ? '' : ` (${host})`} as ${roleText[invite.role]}.`
  const steps = invite.link
    ? [
        `Set your password: ${invite.link}`,
        `The link works once, for ${invitationDays} days.`,
        ...(invite.google ? [`Or sign in with Google using ${invite.email}: ${signIn}`] : []),
      ]
    : [`Sign in with Google using ${invite.email}: ${signIn}`]
  const twoStep =
    'The first time you sign in with a password, you will set up a six-digit code from an authenticator app on your phone.'
  const ignore = `If you were not expecting this, you can ignore this email: nothing happens until you sign in.`
  const text = [
    `Hi ${invite.name},`,
    '',
    intro,
    '',
    ...steps,
    '',
    ...(invite.link ? [twoStep, ''] : []),
    ignore,
  ].join('\n')

  const e = escapeHTML
  const button = (href: string, label: string) =>
    `<p style="margin:24px 0"><a href="${e(href)}" style="display:inline-block;padding:12px 20px;border-radius:6px;background:${accent};color:${inverse};font-weight:600;text-decoration:none">${e(label)}</a></p>`
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body style="margin:0;padding:24px;background:#f4f4f4;font-family:system-ui,-apple-system,'Segoe UI',sans-serif;color:#171717;line-height:1.5">
<div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:8px;overflow:hidden">
<div style="padding:16px 24px;background:${accent};color:${inverse};font-size:18px;font-weight:700">${e(company)}</div>
<div style="padding:24px">
<p>Hi ${e(invite.name)},</p>
<p>${e(intro)}</p>
${
  invite.link
    ? `${button(invite.link, 'Set your password')}
<p style="color:#595959;font-size:14px">The link works once, for ${invitationDays} days. If the button does not work, copy this address into your browser:<br><span style="word-break:break-all">${e(invite.link)}</span></p>
${invite.google ? `<p>Or <a href="${e(signIn)}">sign in with Google</a> using ${e(invite.email)}.</p>` : ''}
<p>${e(twoStep)}</p>`
    : `${button(signIn, 'Sign in with Google')}
<p style="color:#595959;font-size:14px">Use your Google account ${e(invite.email)}.</p>`
}
<p style="color:#595959;font-size:14px">${e(ignore)}</p>
</div></div></body></html>`
  return { subject, text, html }
}

// The site's name and colours for emails, from Site Settings and Theme.
export async function emailBrand(payload: Payload) {
  const [settings, theme] = await Promise.all([
    payload.findGlobal({ slug: 'site-settings', depth: 0, overrideAccess: true }).catch(() => null),
    payload.findGlobal({ slug: 'theme', depth: 0, overrideAccess: true }).catch(() => null),
  ])
  const colours = (theme || {}) as { accent?: string; inverse?: string }
  return {
    company: (settings as { companyName?: string } | null)?.companyName?.trim() || '',
    accent: colours.accent,
    inverse: colours.inverse,
  }
}

type Inviter = {
  id: number | string
  name?: string | null
  email?: string | null
  role?: string | null
}

// Creates the account and sends the invitation. Without email set up, the set-password link is
// returned so the administrator can pass it on themselves.
export async function inviteTeammate(
  payload: Payload,
  inviter: Inviter,
  { name, email, role, site }: { name: string; email: string; role: PersonRole; site: string },
) {
  await payload.create({
    collection: 'users',
    data: { name, email, role, password: randomBytes(32).toString('base64url') },
    user: inviter,
    overrideAccess: false,
  })
  // Only someone allowed a password gets a set-password link (PASSWORD_SIGN_IN: all, admins, off).
  const policy = passwordPolicy()
  const passwords = policy === 'all' || (policy === 'admins' && role === 'admin')
  const token = passwords
    ? await payload.forgotPassword({
        collection: 'users',
        data: { email },
        disableEmail: true,
        expiration: invitationDays * 24 * 60 * 60 * 1000,
      })
    : null
  const link = token ? `${site}/admin/reset/${token}` : null
  const google = googleEnabled()
  let emailed = false
  if (process.env.SMTP_HOST && (link || google)) {
    const message = invitationEmail({
      ...(await emailBrand(payload)),
      site,
      inviter: inviter.name?.trim() || inviter.email || 'An administrator',
      name,
      email,
      role,
      link,
      google,
    })
    emailed = await payload
      .sendEmail({ to: email, ...message })
      .then(() => true)
      .catch(() => {
        payload.logger.warn(`The invitation email to a new ${role} could not be sent.`)
        return false
      })
  }
  return { emailed, link, google }
}
