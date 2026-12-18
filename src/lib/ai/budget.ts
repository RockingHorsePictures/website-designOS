import type { Payload } from 'payload'
import { sql } from '@payloadcms/db-postgres'
import { budgetCaps } from './pricing'

// PostgreSQL enforces the budgets atomically across serverless instances, in the `ai_usage`
// counter: `daily:<date>` counts calls (AI_DAILY_LIMIT), `usd-day:<date>` and `usd-month:<month>`
// hold spend in millionths of a dollar, and `tokens-day:<date>` / `tokens-month:<month>` the
// tokens used. When a cap is reached, runtime AI pauses; manual editing is never affected.
const day = (now = new Date()) => now.toISOString().slice(0, 10)
const month = (now = new Date()) => now.toISOString().slice(0, 7)

// Adds `amount` to a counter unless that would pass `cap`. Returns whether it was added.
async function add(payload: Payload, key: string, amount: number, cap: number) {
  if (amount > cap) return false
  const result = await payload.db.drizzle.execute(
    sql`INSERT INTO ai_usage (key, count, created_at, updated_at) VALUES (${key}, ${amount}, now(), now()) ON CONFLICT (key) DO UPDATE SET count = ai_usage.count + ${amount}, updated_at = now() WHERE ai_usage.count + ${amount} <= ${cap} RETURNING count`,
  )
  return result.rows.length > 0
}
async function adjust(payload: Payload, key: string, delta: number) {
  if (!delta) return
  await payload.db.drizzle.execute(
    sql`INSERT INTO ai_usage (key, count, created_at, updated_at) VALUES (${key}, ${Math.max(0, delta)}, now(), now()) ON CONFLICT (key) DO UPDATE SET count = GREATEST(0, ai_usage.count + ${delta}), updated_at = now()`,
  )
}

export async function reserveAICall(payload: Payload): Promise<boolean> {
  if (process.env.AI_ENABLED !== 'true') return false
  const limit = Math.min(1000, Math.max(0, Number(process.env.AI_DAILY_LIMIT || 30)))
  if (!Number.isFinite(limit) || !limit) return false
  return add(payload, `daily:${day()}`, 1, limit)
}

export type Reservation = { day: string; month: string; amount: number }
// Holds `estimate` (millionths of a dollar: the most one call can cost) against today's and this
// month's caps before the call is made. Null when either cap would be passed.
export async function reserveAISpend(
  payload: Payload,
  estimate: number,
  now = new Date(),
): Promise<Reservation | null> {
  const caps = budgetCaps()
  const r = { day: `usd-day:${day(now)}`, month: `usd-month:${month(now)}`, amount: estimate }
  if (!caps.day || !caps.month) return null
  if (!(await add(payload, r.day, estimate, caps.day))) return null
  if (!(await add(payload, r.month, estimate, caps.month))) {
    await adjust(payload, r.day, -estimate)
    return null
  }
  return r
}
// Replaces the estimate with what the call cost (0 when the provider refused it before running),
// and records the tokens.
export async function settleAISpend(
  payload: Payload,
  reservation: Reservation,
  cost: number,
  tokens = 0,
) {
  const delta = cost - reservation.amount
  await adjust(payload, reservation.day, delta)
  await adjust(payload, reservation.month, delta)
  if (tokens) {
    await adjust(payload, reservation.day.replace('usd-', 'tokens-'), tokens)
    await adjust(payload, reservation.month.replace('usd-', 'tokens-'), tokens)
  }
}

// Today's and this month's spend and tokens, with the caps (millionths of a dollar).
export async function aiSpend(payload: Payload, now = new Date()) {
  const keys = [
    `usd-day:${day(now)}`,
    `usd-month:${month(now)}`,
    `tokens-day:${day(now)}`,
    `tokens-month:${month(now)}`,
  ]
  const result = await payload.db.drizzle.execute(
    sql`SELECT key, count FROM ai_usage WHERE key IN (${sql.join(
      keys.map((k) => sql`${k}`),
      sql`, `,
    )})`,
  )
  const value = (key: string) =>
    Number((result.rows as { key: string; count: string }[]).find((r) => r.key === key)?.count ?? 0)
  return {
    day: value(keys[0]),
    month: value(keys[1]),
    tokensDay: value(keys[2]),
    tokensMonth: value(keys[3]),
    caps: budgetCaps(),
  }
}
