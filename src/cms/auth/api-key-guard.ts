import type { Payload } from 'payload'
import { keyExpired } from '../../lib/ai-live/expiry'

// API keys are only for the site's live AI connection (src/lib/ai-live), never for people.
// Payload's built-in key sign-in accepts any account that has a key, so this wraps it: a key
// signs in only the live AI account. Installed from the Payload config's onInit.
export const apiKeyStrategyName = 'users-api-key'

type Strategy = Payload['authStrategies'][number] & { designosGuarded?: boolean }

export const mayUseAPIKey = (
  user: { role?: string | null; aiConnection?: string | null } | null | undefined,
) => user?.role === 'ai' && user.aiConnection === 'live'

export function restrictAPIKeySignIn(payload: Payload) {
  let found = false
  for (const strategy of payload.authStrategies as Strategy[]) {
    if (strategy.name !== apiKeyStrategyName) continue
    found = true
    if (strategy.designosGuarded) continue
    const authenticate = strategy.authenticate
    strategy.authenticate = async (args) => {
      const result = await authenticate(args)
      if (result.user && !mayUseAPIKey(result.user as never)) return { user: null }
      // An expired key signs in nobody until an administrator renews it.
      if (result.user && keyExpired((result.user as { aiKeyExpiresAt?: string }).aiKeyExpiresAt))
        return { user: null }
      return result
    }
    strategy.designosGuarded = true
  }
  // Fail closed if a Payload update renames the strategy: better no AI connection than an
  // unguarded key sign-in.
  if (!found)
    payload.authStrategies = payload.authStrategies.filter((s) => !/api-?key/i.test(s.name))
}
