import type { Payload } from 'payload'
import { aiProvider } from './runtime'
import {
  AIProviderError,
  type AIUsage,
  type AltTextInput,
  type AltTextResult,
  type SuggestRequest,
  type SuggestResult,
} from './providers'
import { reserveAICall, reserveAISpend, settleAISpend } from './budget'

export type Limited<T> = { status: 'ok'; result: T } | { status: 'limit' | 'budget' | 'off' }

// One AI call within the limits: the daily call limit, then the daily and monthly spend caps. The
// most the call can cost (`estimate`, millionths of a dollar; 0 when the provider doesn't report
// spend) is held first and replaced by what it cost.
export async function withinAILimits<T extends { usage?: AIUsage }>(
  payload: Payload,
  estimate: number,
  call: () => Promise<T>,
): Promise<Limited<T>> {
  if (process.env.AI_ENABLED !== 'true') return { status: 'off' }
  if (!(await reserveAICall(payload))) return { status: 'limit' }
  const reservation = estimate ? await reserveAISpend(payload, estimate) : null
  if (estimate && !reservation) return { status: 'budget' }
  try {
    const result = await call()
    if (reservation)
      await settleAISpend(
        payload,
        reservation,
        result.usage?.cost ?? estimate,
        result.usage?.tokens,
      )
    return { status: 'ok', result }
  } catch (error) {
    if (reservation) {
      const known = error instanceof AIProviderError ? error : null
      await settleAISpend(
        payload,
        reservation,
        known?.usage?.cost ?? (known && !known.charged ? 0 : estimate),
        known?.usage?.tokens,
      )
    }
    throw error
  }
}

// One automatic image description within the limits.
export async function describeImage(
  payload: Payload,
  input: AltTextInput,
): Promise<Limited<AltTextResult>> {
  const provider = aiProvider()
  return withinAILimits(payload, provider.altTextCost ?? 0, () => provider.suggestAltText(input))
}

// One request for suggestions within the limits; 'off' when the provider has none.
export async function askForSuggestions(
  payload: Payload,
  request: SuggestRequest,
): Promise<Limited<SuggestResult>> {
  const provider = aiProvider()
  if (!provider.suggest) return { status: 'off' }
  return withinAILimits(payload, provider.suggestCost?.(request) ?? 0, () =>
    provider.suggest!(request),
  )
}
