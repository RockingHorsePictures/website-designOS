import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('payload', async (original) => ({
  ...(await original<typeof import('payload')>()),
  createLocalReq: async () => ({}),
}))

// In development the Payload instance outlives a hot reload of src/lib/auth/two-factor.ts. The
// second-step endpoints must still reach Payload's own session check, or nobody can finish
// signing in (they got "Sign in again." from `next dev`).
describe('two-step sign-in across a reload', () => {
  const person = { id: 1, collection: 'users', role: 'admin', _sid: 'session-1' }
  let payload: {
    authStrategies: {
      name: string
      authenticate: (args: { headers: Headers }) => Promise<unknown>
    }[]
  }
  beforeEach(() => {
    vi.resetModules()
    payload = {
      authStrategies: [{ name: 'local-jwt', authenticate: async () => ({ user: person }) }],
    }
  })
  const load = () => import('../../src/lib/auth/two-factor')

  it('finds the signed-in person for the second step, and nobody else gets in without it', async () => {
    const first = await load()
    first.requireSecondFactor(payload as never)
    const headers = new Headers()
    expect(await first.signedInPerson(payload as never, headers)).toEqual(person)
    // Payload's own requests are refused until the second step is done.
    expect(await payload.authStrategies[0].authenticate({ headers })).toEqual({ user: null })

    vi.resetModules()
    const reloaded = await load()
    reloaded.requireSecondFactor(payload as never)
    expect(await reloaded.signedInPerson(payload as never, headers)).toEqual(person)
    expect(await payload.authStrategies[0].authenticate({ headers })).toEqual({ user: null })
  })
})
