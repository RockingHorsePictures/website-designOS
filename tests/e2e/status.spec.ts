import { expect, test } from '@playwright/test'
import { createPrivateKey } from 'node:crypto'
import {
  publicKeyFrom,
  publicKeyText,
  requestHeader,
  verifyBody,
  type FleetStatus,
} from '../../src/lib/fleet-status'

// The site's status for uptime checks and the fleet (src/app/api/status, fleet/README.md).
// Test-only fleet key: its public half is DESIGNOS_FLEET_PUBLIC_KEY in CI (.github/workflows/ci.yml).
const ciOnlyFleetKey = createPrivateKey({
  key: Buffer.concat([
    Buffer.from('302e020100300506032b657004220420', 'hex'),
    Buffer.from('hBjlf9Xy+KYK7e7Sp0DaKm1Ahoz/A0e4/HdaTZelMJU=', 'base64'),
  ]),
  format: 'der',
  type: 'pkcs8',
})

test('anyone learns only whether the site is up; the fleet gets its signed status', async ({
  request,
  baseURL,
}) => {
  const origin = new URL(baseURL!).origin
  test.skip(
    process.env.DESIGNOS_FLEET_PUBLIC_KEY !== publicKeyText(ciOnlyFleetKey),
    'The server needs the test fleet key (DESIGNOS_FLEET_PUBLIC_KEY).',
  )
  const open = await request.get('/api/status')
  expect(open.status()).toBe(200)
  expect(await open.json()).toEqual({ ok: true })
  expect(open.headers()['cache-control']).toBe('no-store')
  expect(open.headers()['x-designos-signature']).toBeUndefined()

  const time = Date.now()
  const signed = await request.get('/api/status', {
    headers: { authorization: requestHeader(ciOnlyFleetKey, origin, time) },
  })
  expect(signed.status()).toBe(200)
  const body = await signed.text()
  const status = JSON.parse(body) as FleetStatus
  expect(status).toMatchObject({
    format: 'design-os-status-v1',
    site: origin,
    request: time,
    database: { ok: true },
    migrations: { pending: [] },
    live: true,
    // Backups are not set up in tests, and the status says why.
    backup: { at: null, problem: expect.stringContaining('Backups are off') },
  })
  expect(status.version).toMatch(/^\d+\.\d+\.\d+/)
  expect(status.migrations!.applied).toBeGreaterThan(10)
  const siteKey = publicKeyFrom(status.publicKey)!
  expect(verifyBody(body, signed.headers()['x-designos-signature'], siteKey)).toBe(true)
  expect(
    verifyBody(
      body.replace('"live":true', '"live":false'),
      signed.headers()['x-designos-signature'],
      siteKey,
    ),
  ).toBe(false)

  // Old, other-site and unsigned requests get only the open answer.
  for (const authorization of [
    requestHeader(ciOnlyFleetKey, origin, time - 10 * 60_000),
    requestHeader(ciOnlyFleetKey, 'https://other.example.com', time),
    'DesignOS-Fleet t=1, sig=AAAA',
  ]) {
    const refused = await request.get('/api/status', { headers: { authorization } })
    expect(await refused.json()).toEqual({ ok: true })
  }
})
