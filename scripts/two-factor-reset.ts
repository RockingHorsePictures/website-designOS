// Break-glass: resets one account's two-step sign-in when nobody who can sign in is able to do it
// from the admin (the only administrator lost their phone and their recovery codes). Needs the
// site's database address, like migrations. The person sets two-step sign-in up again at their next
// sign-in; their current sessions end.
//
//   npm run two-factor:reset -- person@example.com
import nextEnv from '@next/env'
nextEnv.loadEnvConfig(process.cwd())
const email = process.argv[2]?.trim().toLowerCase()
if (!email || !email.includes('@')) {
  console.error('Usage: npm run two-factor:reset -- person@example.com')
  process.exit(1)
}
const { getPayload } = await import('payload')
const { default: config } = await import('../payload.config')
const { resetSecondFactor } = await import('../src/lib/auth/two-factor')
const payload = await getPayload({ config })
const found = await payload.find({
  collection: 'users',
  where: { email: { equals: email } },
  limit: 1,
  overrideAccess: true,
})
const user = found.docs[0]
if (!user) {
  console.error(`No account with the address ${email}.`)
  process.exit(1)
}
await resetSecondFactor(payload, user.id)
console.log(`Two-step sign-in reset for ${email}. It is set up again at the next sign-in.`)
process.exit(0)
