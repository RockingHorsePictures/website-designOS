import { afterEach, describe, expect, it, vi } from 'vitest'
import Anthropic from '@anthropic-ai/sdk'
import { AnthropicAIProvider } from '../../src/lib/ai/anthropic'
import { AIProviderError } from '../../src/lib/ai/providers'
import { aiProvider } from '../../src/lib/ai/runtime'
import { budgetCaps, defaultModel, microDollars, priceOf, prices } from '../../src/lib/ai/pricing'

const image = {
  image: { base64: 'aGVsbG8=', mimeType: 'image/png' },
  context: 'Our studio',
  approvedFacts: [],
}
type Sent = { url: string; headers: Headers; body: Record<string, unknown> }
function client(reply: (sent: Sent) => Response) {
  const sent: Sent[] = []
  const fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const request = {
      url: String(url),
      headers: new Headers(init?.headers),
      body: JSON.parse(String(init?.body)),
    }
    sent.push(request)
    return reply(request)
  })
  return { anthropic: new Anthropic({ apiKey: 'test-key', fetch, maxRetries: 0 }), sent }
}
const message = (text: string, extra: Record<string, unknown> = {}) =>
  new Response(
    JSON.stringify({
      id: 'msg_1',
      type: 'message',
      role: 'assistant',
      model: 'claude-opus-5-5',
      content: [{ type: 'text', text }],
      stop_reason: 'end_turn',
      stop_sequence: null,
      usage: {
        input_tokens: 1000,
        output_tokens: 50,
        cache_read_input_tokens: 0,
        cache_creation_input_tokens: 0,
      },
      ...extra,
    }),
    { status: 200, headers: { 'content-type': 'application/json' } },
  )

afterEach(() => vi.unstubAllEnvs())

describe('runtime AI pricing and caps', () => {
  it('defaults to Claude Opus 5.5 and prices tokens in millionths of a dollar', () => {
    expect(defaultModel).toBe('claude-opus-5-5')
    expect(
      microDollars(
        {
          input_tokens: 1000,
          output_tokens: 100,
          cache_read_input_tokens: 2000,
          cache_creation_input_tokens: 400,
        },
        prices['claude-opus-5-5'],
      ),
    ).toBe(1000 * 4 + 100 * 20 + 2000 * 0.2 + 400 * 5)
  })
  it('prices an unknown model from the environment, or at the dearest listed rate', () => {
    expect(priceOf('custom-model', { AI_PRICE_INPUT: '1', AI_PRICE_OUTPUT: '3' })).toMatchObject({
      input: 1,
      output: 3,
    })
    expect(priceOf('custom-model', {})).toEqual(prices['claude-fable-5-2'])
  })
  it('caps spend at $2 a day and $20 a month unless set; 0 turns AI off', () => {
    expect(budgetCaps({})).toEqual({ day: 2_000_000, month: 20_000_000 })
    expect(budgetCaps({ AI_DAILY_BUDGET_USD: '0.5', AI_MONTHLY_BUDGET_USD: '5' })).toEqual({
      day: 500_000,
      month: 5_000_000,
    })
    expect(budgetCaps({ AI_DAILY_BUDGET_USD: '0' }).day).toBe(0)
  })
})

describe('provider choice', () => {
  it('is off unless enabled, Anthropic with AI_PROVIDER=anthropic, otherwise the HTTPS contract', () => {
    vi.stubEnv('AI_ENABLED', 'false')
    expect(aiProvider().constructor.name).toBe('DisabledAIProvider')
    vi.stubEnv('AI_ENABLED', 'true')
    vi.stubEnv('AI_PROVIDER', 'anthropic')
    vi.stubEnv('ANTHROPIC_API_KEY', 'k')
    expect(aiProvider()).toBeInstanceOf(AnthropicAIProvider)
    vi.stubEnv('ANTHROPIC_API_KEY', '')
    vi.stubEnv('AI_API_KEY', '')
    expect(aiProvider().constructor.name).toBe('DisabledAIProvider')
    vi.stubEnv('AI_PROVIDER', '')
    vi.stubEnv('AI_API_KEY', 'k')
    vi.stubEnv('AI_BASE_URL', 'https://ai.example.test')
    expect(aiProvider().constructor.name).toBe('HTTPAIProvider')
  })
})

describe('Anthropic provider', () => {
  it('asks for a description as structured output, with caching and refusal fallback', async () => {
    const { anthropic, sent } = client(() =>
      message('{"text":"A designer sketching at a desk","reason":"Check the setting."}'),
    )
    const provider = new AnthropicAIProvider(anthropic, 'claude-opus-5-5')
    const result = await provider.suggestAltText(image)
    expect(result).toEqual({
      text: 'A designer sketching at a desk',
      needsReview: true,
      reason: 'Check the setting.',
      usage: { model: 'claude-opus-5-5', cost: 1000 * 4 + 50 * 20, tokens: 1050 },
    })
    const [request] = sent
    expect(request.url).toContain('/v1/messages')
    expect(request.headers.get('anthropic-beta')).toContain('server-side-fallback-2026-07-01')
    expect(request.body).toMatchObject({
      model: 'claude-opus-5-5',
      fallbacks: 'default',
      output_config: { effort: 'low', format: { type: 'json_schema' } },
      system: [{ type: 'text', cache_control: { type: 'ephemeral' } }],
    })
    expect(request.body).not.toHaveProperty('thinking')
    expect(JSON.stringify(request.body.messages)).toContain('Our studio')
  })
  it('sends no fallbacks for a model without them', async () => {
    const { anthropic, sent } = client(() =>
      message('{"text":"x","reason":"y"}', { model: 'claude-haiku-5-5' }),
    )
    await new AnthropicAIProvider(anthropic, 'claude-haiku-5-5').suggestAltText(image)
    expect(sent[0].body).not.toHaveProperty('fallbacks')
    expect(sent[0].headers.get('anthropic-beta') ?? '').not.toContain('server-side-fallback')
  })
  it('counts the dearer model when a fallback answered', async () => {
    const { anthropic } = client(() =>
      message('{"text":"x","reason":"y"}', { model: 'claude-opus-4-8' }),
    )
    const result = await new AnthropicAIProvider(anthropic, 'claude-opus-5-5').suggestAltText(image)
    expect(result.usage?.cost).toBe(1000 * 5 + 50 * 25)
  })
  it('turns a refusal into an empty suggestion that still counts its cost', async () => {
    const { anthropic } = client(() => message('', { stop_reason: 'refusal', content: [] }))
    const result = await new AnthropicAIProvider(anthropic).suggestAltText(image)
    expect(result.text).toBe('')
    expect(result.reason).toMatch(/declined/)
    expect(result.usage?.cost).toBeGreaterThan(0)
  })
  it('reports an API error as not charged, and a bad answer as charged', async () => {
    const failing = client(
      () =>
        new Response(
          JSON.stringify({
            type: 'error',
            error: { type: 'invalid_request_error', message: 'no' },
          }),
          { status: 400, headers: { 'content-type': 'application/json' } },
        ),
    )
    const error = await new AnthropicAIProvider(failing.anthropic)
      .suggestAltText(image)
      .catch((e) => e)
    expect(error).toBeInstanceOf(AIProviderError)
    expect(error.charged).toBe(false)
    const garbled = client(() => message('not json'))
    const bad = await new AnthropicAIProvider(garbled.anthropic)
      .suggestAltText(image)
      .catch((e) => e)
    expect(bad.charged).toBe(true)
    expect(bad.usage.tokens).toBe(1050)
  })
  it('holds the most a description can cost before the call', () => {
    const provider = new AnthropicAIProvider(client(() => message('')).anthropic, 'claude-opus-5-5')
    expect(provider.altTextCost).toBe(6000 * 4 + 1024 * 20)
  })
})
