// What runtime AI costs, for the daily and monthly budget (src/lib/ai/budget.ts). Prices are US
// dollars per million tokens, from Anthropic's published list (December 2026). Pure.
export type Price = { input: number; output: number; cacheRead: number; cacheWrite: number }
const price = (input: number, output: number, cacheRead: number): Price => ({
  input,
  output,
  cacheRead,
  // A five-minute cache write costs a quarter more than ordinary input.
  cacheWrite: input * 1.25,
})
export const prices: Record<string, Price> = {
  'claude-fable-5-2': price(8, 40, 0.2),
  'claude-opus-5-5': price(4, 20, 0.2),
  'claude-opus-5': price(5, 25, 0.5),
  'claude-opus-4-8': price(5, 25, 0.5),
  'claude-sonnet-5-5': price(2, 10, 0.1),
  'claude-sonnet-5': price(2, 10, 0.2),
  'claude-haiku-5-5': price(0.1, 0.5, 0.01),
}
// The model runtime AI uses unless AI_MODEL names another (owner decision, 2026-12-17).
export const defaultModel = 'claude-opus-5-5'

// A model missing from the list is priced from AI_PRICE_INPUT and AI_PRICE_OUTPUT (dollars per
// million tokens) when set, otherwise at the most expensive listed rate, so the caps still hold.
export function priceOf(model: string, env: Record<string, string | undefined> = process.env) {
  const known = prices[model]
  if (known) return known
  const input = Number(env.AI_PRICE_INPUT)
  const output = Number(env.AI_PRICE_OUTPUT)
  if (input > 0 && output > 0) return price(input, output, input / 10)
  return Object.values(prices).reduce((a, b) => (b.output > a.output ? b : a))
}

export type TokenUsage = {
  input_tokens: number
  output_tokens: number
  cache_read_input_tokens?: number | null
  cache_creation_input_tokens?: number | null
}
// Cost in millionths of a dollar (integers keep the shared counter exact).
export function microDollars(usage: TokenUsage, rate: Price): number {
  return Math.ceil(
    usage.input_tokens * rate.input +
      usage.output_tokens * rate.output +
      (usage.cache_read_input_tokens ?? 0) * rate.cacheRead +
      (usage.cache_creation_input_tokens ?? 0) * rate.cacheWrite,
  )
}
export const tokensOf = (usage: TokenUsage) =>
  usage.input_tokens +
  usage.output_tokens +
  (usage.cache_read_input_tokens ?? 0) +
  (usage.cache_creation_input_tokens ?? 0)

// The caps, in millionths of a dollar: AI_DAILY_BUDGET_USD and AI_MONTHLY_BUDGET_USD, $2 a day and
// $20 a month unless set (owner decision, 2026-12-17). 0 turns runtime AI off.
export function budgetCaps(env: Record<string, string | undefined> = process.env) {
  const cap = (value: string | undefined, fallback: number) => {
    const n = value === undefined || value === '' ? fallback : Number(value)
    return Number.isFinite(n) && n > 0 ? Math.round(Math.min(n, 10_000) * 1_000_000) : 0
  }
  return { day: cap(env.AI_DAILY_BUDGET_USD, 2), month: cap(env.AI_MONTHLY_BUDGET_USD, 20) }
}
