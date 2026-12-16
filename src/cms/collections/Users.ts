import { codePreview, codePreviewMessage } from '../../lib/code-preview'
import { APIError, AuthenticationError, type CollectionConfig, type Where } from 'payload'
import { administrator, adminField, isAI, readOnlyAI } from '../access'
import { createHmac } from 'node:crypto'
import { purposeKey } from '../../lib/keys'
import { peopleRoles, roleLabels } from '../../lib/roles'
import { withinLimit, clientIP } from '../../lib/rate-limit'
import { mayUseAPIKey } from '../auth/api-key-guard'
import { recentlySignedIn } from '../auth/recent-sign-in'
import { breachedMessage, timesBreached } from '../../lib/auth/breached-password'
import { twoFactorEndpoints } from '../auth/two-factor-endpoints'
import { sessionEndpoints } from '../auth/session-endpoints'
import { recordSession, sessionIDFromToken } from '../../lib/auth/sessions'
import { audit } from '../../lib/audit'
import { securityAlert } from '../../lib/security-alerts'
import { siteOrigin } from '../../lib/urls'
import { needsSecondFactor } from '../../lib/auth/two-factor'

// PASSWORD_SIGN_IN: "all" (default), "admins" (administrators only, as a break-glass fallback
// once Google sign-in is set up) or "off". AI connection accounts always use their own
// credentials through the local bridge and are unaffected.
export const passwordPolicy = () =>
  (['all', 'admins', 'off'].includes(process.env.PASSWORD_SIGN_IN || '')
    ? process.env.PASSWORD_SIGN_IN
    : 'all') as 'all' | 'admins' | 'off'

// The throttle key for an account: a salted hash of the address typed, never the address itself.
const accountKey = (email: unknown) =>
  createHmac('sha256', purposeKey('login-throttle'))
    .update(
      String(email || '')
        .trim()
        .toLowerCase(),
    )
    .digest('hex')
    .slice(0, 32)

export const Users: CollectionConfig = {
  slug: 'users',
  auth: {
    tokenExpiration: 7200,
    // No hard lockout: five wrong guesses from anyone used to lock the account (and with it Google
    // sign-in) for ten minutes. Password guessing is throttled per network address and per account
    // instead (beforeOperation below), and Google sign-in is never blocked by it.
    maxLoginAttempts: 0,
    cookies: { secure: process.env.SITE_ENV !== 'local', sameSite: 'Lax' },
    // Live-site AI connections authenticate with a key the owner approves (src/lib/ai-live).
    useAPIKey: true,
  },
  endpoints: [...twoFactorEndpoints, ...sessionEndpoints],
  admin: {
    useAsTitle: 'email',
    group: 'Administration',
    defaultColumns: ['name', 'email', 'role', 'updatedAt'],
  },
  access: {
    create: administrator,
    delete: administrator,
    read: ({ req }) =>
      req.user?.role === 'admin' ? true : req.user ? { id: { equals: req.user.id } } : false,
    // AI accounts are managed by administrators; they cannot change their own login details.
    update: ({ req }) =>
      readOnlyAI(req.user) || isAI(req.user)
        ? false
        : req.user?.role === 'admin'
          ? true
          : req.user
            ? { id: { equals: req.user.id } }
            : false,
  },
  hooks: {
    beforeOperation: [
      async ({ operation, req, args, context }) => {
        const http = req.payloadAPI !== 'local'
        // Code previews are throwaway copies: accounts are managed on the live site.
        if (codePreview() && ['create', 'delete'].includes(operation))
          throw new APIError(codePreviewMessage(), 403)
        // Accounts are created by administrators or the protected /setup page, never by an
        // anonymous "first user" registration on a freshly deployed site.
        if (operation === 'create' && http && !req.user)
          throw new APIError('Create the first administrator at /setup.', 403)
        if (http && (operation === 'login' || operation === 'forgotPassword')) {
          const ip = clientIP(req.headers)
          // Local development (test suites sign in repeatedly) uses much higher ceilings.
          const scale = process.env.SITE_ENV === 'local' ? 50 : 1
          const busy = () =>
            new APIError('Too many attempts. Wait a few minutes and try again.', 429)
          // Per network address; generous enough for an office sharing one IP.
          if (!(await withinLimit(req.payload, `auth-${operation}`, ip, 60 * scale, 900)))
            throw busy()
          if (operation === 'login') {
            // Per account (whether or not it exists, so this reveals nothing): a few tries from
            // one address, and a ceiling across all addresses that slows spread-out guessing.
            const account = accountKey((args as { data?: { email?: string } }).data?.email)
            if (
              !(await withinLimit(
                req.payload,
                'auth-login-pair',
                `${ip}|${account}`,
                10 * scale,
                900,
              )) ||
              !(await withinLimit(req.payload, 'auth-login-account', account, 30 * scale, 3600))
            )
              throw busy()
          }
        }
        // Password sign-in policy is enforced before any password is checked, so a disabled
        // password neither confirms a guess nor can be reset. Refusals look exactly like a wrong
        // password or an unknown address, so sign-in never reveals who has an account or who is
        // an administrator.
        const policy = passwordPolicy()
        if (
          http &&
          policy !== 'all' &&
          ['login', 'forgotPassword', 'resetPassword'].includes(operation)
        ) {
          const data = (args as { data?: { email?: string; token?: string } }).data || {}
          const where: Where | null = data.email
            ? { email: { equals: String(data.email).toLowerCase() } }
            : data.token
              ? { resetPasswordToken: { equals: String(data.token) } }
              : null
          const found = where
            ? (
                await req.payload.find({
                  collection: 'users',
                  where,
                  limit: 1,
                  depth: 0,
                  overrideAccess: true,
                  showHiddenFields: true,
                })
              ).docs[0]
            : null
          if (policy === 'off' || found?.role !== 'admin') {
            if (operation === 'login') throw new AuthenticationError(req.t)
            // The same "success" as for any address, but nothing is sent (and the reset itself is
            // refused below).
            if (operation === 'forgotPassword') return { ...args, disableEmail: true }
            throw new APIError('Password sign-in is turned off. Use Sign in with Google.', 403)
          }
        }
        // Changing an email address or password needs a recent sign-in, so a session left open
        // (or stolen) cannot take over an account.
        if (http && operation === 'update') {
          const { data, id } = args as { data?: Record<string, unknown>; id?: number | string }
          const password = typeof data?.password === 'string' && data.password.length > 0
          let email = typeof data?.email === 'string'
          if (email && id !== undefined) {
            const current = (await req.payload.db.findOne({
              collection: 'users',
              where: { id: { equals: id } },
              req,
            })) as { email?: string } | null
            email = String(data!.email).trim().toLowerCase() !== current?.email?.toLowerCase()
          }
          if ((password || email) && !(await recentlySignedIn(req)))
            throw new APIError(
              'For your safety, sign out and sign in again, then change the email address or password within 15 minutes.',
              403,
            )
        }
        // A new password that appears in known data breaches is refused (Have I Been Pwned's range
        // API; only a hash prefix leaves the server). Checked whenever a person sets a password
        // through the API or admin, and for /setup and BOOTSTRAP_PASSWORD, which pass
        // checkBreachedPassword. Scripts using the local API are not checked. If the service is
        // down, the password is allowed.
        const newPassword = (args as { data?: { password?: unknown } }).data?.password
        // Recorded in the audit log once the change is saved (afterChange below).
        if (operation === 'update' && typeof newPassword === 'string' && newPassword.length > 0)
          context.passwordChanged = true
        if (
          (http || context?.checkBreachedPassword) &&
          ['create', 'update', 'resetPassword'].includes(operation) &&
          typeof newPassword === 'string' &&
          newPassword.length > 0
        ) {
          const breached = await timesBreached(newPassword)
          if (breached === null)
            req.payload.logger.warn(
              'Breached-password check unavailable; the password was allowed.',
            )
          else if (breached > 0)
            // The message itself is the explanation: the admin shows it as the error notice
            // (a field-validation error would only say "invalid: password").
            throw new APIError(
              breachedMessage,
              400,
              { errors: [{ path: 'password', message: breachedMessage }] },
              true,
            )
        }
        return args
      },
    ],
    beforeChange: [
      async ({ data, originalDoc }) => {
        // API keys are only for the live AI connection, never for people. The key fields cannot be
        // written through the API at all (see the apiKey field below); this also stops server code
        // from giving one to the wrong account.
        const account = {
          role: data.role ?? originalDoc?.role,
          aiConnection: data.aiConnection ?? originalDoc?.aiConnection,
        }
        // (An update carries the stored values along: only a key being added or changed counts.)
        const addsKey =
          (data.enableAPIKey && !originalDoc?.enableAPIKey) ||
          (data.apiKey && data.apiKey !== originalDoc?.apiKey)
        if (addsKey && !mayUseAPIKey(account))
          throw new APIError('API keys can only be turned on for the live AI connection.', 400)
        return data
      },
    ],
    afterChange: [
      async ({ doc, previousDoc, operation, req, context }) => {
        // Accounts, roles and passwords in the audit log (src/lib/audit).
        const target = { collection: 'users', id: doc.id }
        // A new administrator is an alert to every administrator, except the site's first.
        const newAdmin =
          doc.role === 'admin' &&
          (operation === 'create' || previousDoc?.role !== 'admin') &&
          (
            await req.payload.count({
              collection: 'users',
              where: { and: [{ role: { equals: 'admin' } }, { id: { not_equals: doc.id } }] },
              overrideAccess: true,
              req,
            })
          ).totalDocs > 0
        if (newAdmin) {
          const by = (req.user as { email?: string } | undefined)?.email
          await securityAlert(
            req.payload,
            {
              action: operation === 'create' ? 'account-created' : 'role-changed',
              summary:
                operation === 'create'
                  ? `Created account ${doc.email} (admin)`
                  : `Changed the role of ${doc.email} from ${previousDoc?.role} to admin`,
              target,
            },
            {
              subject: `${doc.email} is now an administrator`,
              lines: [
                `${by || 'The server'} made ${doc.email} an administrator.`,
                'Administrators can manage people, settings, AI access and publishing.',
                `If you did not expect this, remove their access and check the audit log: ${siteOrigin()}/admin/collections/users/${doc.id}`,
              ],
            },
            { req },
          )
        } else if (operation === 'create')
          await audit(
            req.payload,
            {
              action: 'account-created',
              summary: `Created account ${doc.email} (${doc.role})`,
              target,
            },
            req,
          )
        else if (previousDoc?.role !== doc.role)
          await audit(
            req.payload,
            {
              action: 'role-changed',
              summary: `Changed the role of ${doc.email} from ${previousDoc?.role} to ${doc.role}`,
              target,
            },
            req,
          )
        if (operation === 'update' && context.passwordChanged) {
          context.passwordChanged = false
          await audit(
            req.payload,
            {
              action: 'password-changed',
              summary:
                String(req.user?.id) === String(doc.id)
                  ? `Changed their own password (${doc.email})`
                  : `Changed the password of ${doc.email}`,
              target,
            },
            req,
          )
        }
      },
      async ({ doc, previousDoc, req }) => {
        // An account that stops being the live AI connection loses its key at once.
        if (mayUseAPIKey(previousDoc) && !mayUseAPIKey(doc))
          await req.payload.update({
            collection: 'users',
            id: doc.id,
            overrideAccess: true,
            req,
            data: { enableAPIKey: false, apiKey: null } as never,
          })
        return doc
      },
    ],
    afterLogin: [
      async ({ user, req, token }) => {
        // What this session came from, for the account screen's list of sessions.
        const sid = sessionIDFromToken(token)
        if (sid)
          await recordSession(req.payload, {
            sid,
            userId: user.id,
            headers: req.headers,
            method: 'password',
          })
        if (req.payloadAPI === 'local') return
        await audit(req.payload, {
          action: 'sign-in',
          actor: user,
          summary: needsSecondFactor(user)
            ? 'Signed in with a password (two-step code next)'
            : 'Signed in with a password',
          target: { collection: 'users', id: user.id },
          headers: req.headers,
        })
      },
    ],
    // A refused password sign-in (wrong email or password) is recorded too.
    afterError: [
      async ({ error, req }) => {
        if (req.payloadAPI === 'local' || !(error instanceof AuthenticationError)) return
        if (!new URL(req.url || '/', 'http://localhost').pathname.endsWith('/users/login')) return
        const email = (req.data as { email?: unknown } | undefined)?.email
        await audit(req.payload, {
          action: 'sign-in-refused',
          actor: null,
          anonymous: true,
          summary: `Sign-in refused for ${typeof email === 'string' && email ? email.trim().toLowerCase().slice(0, 254) : 'an unknown address'}: wrong email or password`,
          headers: req.headers,
        })
      },
    ],
    afterOperation: [
      async ({ operation, result, req }) => {
        if (operation === 'resetPassword') {
          const user = (result as { user?: { id: number; email: string; role?: string } }).user
          if (user)
            await audit(req.payload, {
              action: 'password-changed',
              actor: user,
              summary: `Reset their password from an email link (${user.email})`,
              target: { collection: 'users', id: user.id },
              headers: req.headers,
            })
        }
        return result
      },
    ],
    beforeLogin: [
      ({ user, req }) => {
        const policy = passwordPolicy()
        if (req.payloadAPI === 'local' || user.role === 'ai' || policy === 'all') return user
        if (policy === 'admins' && user.role === 'admin') return user
        throw new AuthenticationError(req.t)
      },
    ],
  },
  fields: [
    {
      // Payload's built-in API key fields, merged with this override. Nobody can set, change or
      // read a key through the API or the admin; only the server's AI connection code
      // (src/lib/ai-live, which bypasses access) issues and revokes the live AI key.
      name: 'apiKey',
      type: 'text',
      access: { create: () => false, read: () => false, update: () => false },
    },
    // Retired with the hard lockout (maxLoginAttempts: 0). Kept, unused, so their columns stay:
    // migrations only ever add.
    {
      name: 'loginAttempts',
      type: 'number',
      defaultValue: 0,
      hidden: true,
      access: { create: () => false, update: () => false },
    },
    {
      name: 'lockUntil',
      type: 'date',
      hidden: true,
      access: { create: () => false, update: () => false },
    },
    {
      name: 'aiReadOnly',
      type: 'checkbox',
      defaultValue: false,
      label: 'Read-only AI connection',
      admin: {
        // Only AI accounts have a connection; people never see this.
        condition: (data) => data?.role === 'ai',
        description:
          'Production AI connections can read content and approvals but cannot change them.',
      },
      access: { create: adminField, update: adminField },
    },
    {
      // Live-site AI connections can write workspace drafts only until this time (set from
      // Overview → AI editing). Empty means the connection's read-only setting applies.
      name: 'aiWriteUntil',
      type: 'date',
      label: 'AI edits allowed until',
      admin: { condition: (data) => data?.role === 'ai', readOnly: true },
      access: { create: adminField, update: adminField },
    },
    {
      // The live AI connection's key stops working after this (src/lib/ai-live/expiry.ts). Set
      // when the connection is approved or renewed; never through the API.
      name: 'aiKeyExpiresAt',
      type: 'date',
      label: 'AI connection key expires',
      admin: {
        condition: (data) => data?.role === 'ai',
        readOnly: true,
        description: 'Renew it from Overview → AI editing.',
      },
      access: { create: () => false, update: () => false },
    },
    {
      // Whether administrators were emailed that the key expires soon (reset on renewal).
      name: 'aiKeyReminded',
      type: 'checkbox',
      hidden: true,
      access: { create: () => false, update: () => false },
    },
    {
      name: 'aiConnection',
      type: 'select',
      options: [{ label: 'Live site (approved from the admin)', value: 'live' }],
      admin: { condition: (data) => data?.role === 'ai', readOnly: true },
      access: { create: adminField, update: adminField },
    },
    { name: 'name', type: 'text', required: true },
    {
      name: 'role',
      type: 'select',
      required: true,
      defaultValue: 'editor',
      // What each can do: src/lib/roles.ts.
      options: [
        ...peopleRoles.map((value) => ({ value, label: roleLabels[value] })),
        { label: 'AI contributor (cannot approve or publish)', value: 'ai' },
      ],
      admin: {
        description:
          'Administrator: everything, including people and security. Editor: edits, approves and publishes. Contributor: edits; an editor approves and publishes. Reviewer: reads and approves; no edits.',
      },
      access: { create: adminField, update: adminField },
    },
    {
      // When this person last opened the notifications (src/lib/notifications.ts). Set only by
      // /api/notifications; never shown.
      name: 'notificationsSeenAt',
      type: 'date',
      admin: { hidden: true },
      access: { create: () => false, update: () => false },
    },
    {
      // When this person finished or skipped the first sign-in tour (src/editor/Help.tsx). Set only
      // by /api/tour; never shown.
      name: 'tourCompletedAt',
      type: 'date',
      admin: { hidden: true },
      access: { create: () => false, update: () => false },
    },
    {
      // Google's stable account ID, linked on first Google sign-in. Never shown or editable.
      name: 'googleSub',
      type: 'text',
      unique: true,
      index: true,
      admin: { hidden: true },
      access: { read: adminField, create: () => false, update: () => false },
    },
    // Two-step sign-in (src/lib/auth/two-factor.ts). The secret, the one being set up, the last
    // code step used and the recovery-code hashes are never returned by the API or written
    // through it; only the two-step endpoints change them.
    ...(['totpSecret', 'totpPending'] as const).map((name) => ({
      name,
      type: 'text' as const,
      hidden: true,
      access: { create: () => false, update: () => false },
    })),
    {
      name: 'totpLastStep',
      type: 'number',
      hidden: true,
      access: { create: () => false, update: () => false },
    },
    {
      name: 'totpRecoveryCodes',
      type: 'json',
      hidden: true,
      access: { create: () => false, update: () => false },
    },
    {
      name: 'totpEnabledAt',
      type: 'date',
      label: 'Two-step sign-in set up',
      admin: { hidden: true },
      access: { create: () => false, update: () => false },
    },
    {
      name: 'twoFactor',
      type: 'ui',
      admin: { components: { Field: '/src/editor/TwoFactorPanel#TwoFactorPanel' } },
    },
    {
      name: 'signedInSessions',
      type: 'ui',
      admin: { components: { Field: '/src/editor/SessionsPanel#SessionsPanel' } },
    },
  ],
}
