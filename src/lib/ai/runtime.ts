import type {
  AIProvider,
  AltTextInput,
  AltTextResult,
  Recommendation,
  SuggestRequest,
  SuggestResult,
} from './providers'
import { DisabledAIProvider } from './providers'
import { AnthropicAIProvider } from './anthropic'

// The HTTPS contract (docs/ARCHITECTURE.md): any service that answers POST /alt-text and
// POST /suggest.
class HTTPAIProvider implements AIProvider {
  private async call(operation: string, input: unknown, timeout = 15000) {
    const base = process.env.AI_BASE_URL
    if (!base?.startsWith('https://')) throw new Error('AI provider must use HTTPS.')
    const response = await fetch(`${base.replace(/\/$/, '')}/${operation}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${process.env.AI_API_KEY}`,
      },
      signal: AbortSignal.timeout(timeout),
      body: JSON.stringify({
        model: process.env.AI_MODEL,
        input,
        rules:
          'Only approved facts may support factual claims. Never infer identities, locations, demographics, awards, outcomes or capabilities. Describe image purpose concisely. Suggestions require human review. Never publish.',
      }),
    })
    if (!response.ok) throw new Error(`AI provider error ${response.status}`)
    return response.json()
  }
  async suggestAltText(input: AltTextInput): Promise<AltTextResult> {
    const result = await this.call('alt-text', input)
    if (typeof result.text !== 'string' || result.text.length > 500)
      throw new Error('Invalid image description response.')
    return {
      text: result.text,
      needsReview: true,
      reason:
        typeof result.reason === 'string'
          ? result.reason
          : 'Review this AI suggestion before using it.',
    }
  }
  // Answers { data } following the request's JSON schema; the caller checks it.
  async suggest(request: SuggestRequest): Promise<SuggestResult> {
    const result = await this.call('suggest', request, 60000)
    if (!result || typeof result !== 'object' || !('data' in result))
      throw new Error('Invalid suggestions response.')
    return { data: result.data, refused: result.refused === true }
  }
  async recommend(): Promise<Recommendation[]> {
    return []
  } // Full Search Intelligence is outside this foundation phase.
}
// AI_PROVIDER=anthropic uses Anthropic's API directly (src/lib/ai/anthropic.ts); otherwise the
// HTTPS contract above, when AI_BASE_URL is set.
export function aiProvider(): AIProvider {
  if (process.env.AI_ENABLED !== 'true') return new DisabledAIProvider()
  if (process.env.AI_PROVIDER === 'anthropic')
    return process.env.ANTHROPIC_API_KEY || process.env.AI_API_KEY
      ? new AnthropicAIProvider()
      : new DisabledAIProvider()
  return process.env.AI_API_KEY && process.env.AI_BASE_URL
    ? new HTTPAIProvider()
    : new DisabledAIProvider()
}
