// Resets one person's two-step sign-in from the command line, for when nobody can sign in to do
// it in the admin: the site secret was rotated without keeping the previous one
// (docs/OPERATIONS.md#secrets), or the only administrator lost their phone and recovery codes.
// It needs the site's database address, like `npm run backup:restore`. The person sets two-step
// sign-in up again at their next sign-in; their sessions end. The audit log records it.
//
//   npm run users:reset-two-factor -- --email person@example.com
import nextEnv from '@next/env'
import { parseArgs } from 'node:util'
nextEnv.loadEnvConfig(process.cwd())

const { values } = parseArgs({ options: { email: { type: 'string' } } })
const email = values.email?.trim().toLowerCase()
if (!email) {
  console.error('Usage: npm run users:reset-two-factor -- --email person@example.com')
  process.exit(2)
}
const { getPayload } = await import('payload')
const { default: config } = await import('../payload.config')
const { resetSecondFactor } = await import('../src/lib/auth/two-factor')
const { audit } = await import('../src/lib/audit')
const payload = await getPayload({ config })
try {
  const found = await payload.find({
    collection: 'users',
    where: { email: { equals: email } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  const user = found.docs[0]
  if (!user) throw new Error(`No account uses ${email}.`)
  await resetSecondFactor(payload, user.id)
  await audit(payload, {
    action: 'two-factor-reset',
    actor: null,
    summary: `Reset two-step sign-in for ${user.email} from the command line and ended their sessions`,
    target: { collection: 'users', id: user.id },
    alert: true,
  })
  console.log(
    `Reset two-step sign-in for ${user.email}. They set it up again at their next sign-in.`,
  )
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
} finally {
  process.exit(process.exitCode || 0)
}
