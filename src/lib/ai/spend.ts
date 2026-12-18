import type { Payload } from 'payload'
import { aiProvider } from './runtime'
import { AIProviderError, type AltTextInput, type AltTextResult } from './providers'
import { reserveAICall, reserveAISpend, settleAISpend } from './budget'

export type Described =
  | { status: 'ok'; result: AltTextResult }
  | { status: 'limit' | 'budget' | 'off' }

// One automatic image description within the limits: the daily call limit, then the daily and
// monthly spend caps. The most a call can cost is held first and replaced by what it cost.
export async function describeImage(payload: Payload, input: AltTextInput): Promise<Described> {
  if (process.env.AI_ENABLED !== 'true') return { status: 'off' }
  const provider = aiProvider()
  if (!(await reserveAICall(payload))) return { status: 'limit' }
  const estimate = provider.altTextCost ?? 0
  const reservation = estimate ? await reserveAISpend(payload, estimate) : null
  if (estimate && !reservation) return { status: 'budget' }
  try {
    const result = await provider.suggestAltText(input)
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
