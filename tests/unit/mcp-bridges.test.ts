import { afterEach, describe, expect, it } from 'vitest'
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { bridgePool } from '../../scripts/mcp-bridges.mjs'

// A stand-in for `scripts/ai-client.ts serve`, speaking the same protocol.
const fake = `
const mode = process.env.FAKE_MODE
if (mode === 'refuse') { console.log('DESIGNOS_RESULT:' + JSON.stringify({ error: 'AI access is not configured.' })); process.exit(1) }
console.log('DESIGNOS_RESULT:{"ready":true}')
require('node:readline').createInterface({ input: process.stdin }).on('line', (line) => {
  const { id, command, request } = JSON.parse(line)
  if (command === 'crash') process.exit(3)
  if (command === 'hang') return
  const reply = (value) => console.log('DESIGNOS_REPLY:' + JSON.stringify({ id, value }))
  if (command === 'fail') reply({ error: 'Operation 1: This field is locked.' })
  else setTimeout(() => reply({ pid: process.pid, command, request }), request?.delay ?? 0)
}).on('close', () => process.exit(0))
`
const dir = mkdtempSync(path.join(os.tmpdir(), 'designos-bridges-'))
const script = path.join(dir, 'fake-serve.cjs')
writeFileSync(script, fake)
const pools: ReturnType<typeof bridgePool>[] = []
afterEach(() => pools.splice(0).forEach((pool) => pool.stopAll()))

function pool(options: { mode?: string; idle?: number; timeout?: number } = {}) {
  const state = { version: 1, starts: 0 }
  const made = bridgePool({
    version: () => state.version,
    idle: options.idle,
    timeout: options.timeout,
    start: () => {
      state.starts++
      return spawn(process.execPath, [script], {
        env: { ...process.env, FAKE_MODE: options.mode ?? '' },
      })
    },
  })
  pools.push(made)
  return { ...made, state }
}

describe('MCP long-lived bridges', () => {
  it('starts one bridge and answers each request in order', async () => {
    const bridges = pool()
    const answers = await Promise.all([
      bridges.call('local', 'request', { delay: 30, n: 1 }),
      bridges.call('local', 'request', { n: 2 }),
      bridges.call('local', 'health'),
    ])
    expect(answers.map((a) => a.request?.n ?? a.command)).toEqual([1, 2, 'health'])
    expect(new Set(answers.map((a) => a.pid)).size).toBe(1)
    expect(bridges.state.starts).toBe(1)
    expect(bridges.running()).toEqual(['local'])
  })

  it('starts a new bridge when the site changes', async () => {
    const bridges = pool()
    const before = await bridges.call('local', 'check')
    bridges.state.version = 2
    const after = await bridges.call('local', 'check')
    expect(after.pid).not.toBe(before.pid)
    expect(bridges.state.starts).toBe(2)
  })

  it('passes on a refusal with its environment, and keeps the bridge', async () => {
    const bridges = pool()
    await expect(bridges.call('local', 'fail')).rejects.toThrow(
      'local: Operation 1: This field is locked.',
    )
    await bridges.call('local', 'check')
    expect(bridges.state.starts).toBe(1)
  })

  it('says why a bridge could not start', async () => {
    await expect(pool({ mode: 'refuse' }).call('local', 'check')).rejects.toThrow(
      'local: AI access is not configured.',
    )
  })

  it('stops a request that takes too long, and starts afresh next time', async () => {
    const bridges = pool({ timeout: 300 })
    await expect(bridges.call('local', 'hang')).rejects.toThrow(/took longer than 0 seconds/)
    expect(bridges.running()).toEqual([])
    await bridges.call('local', 'check')
    expect(bridges.state.starts).toBe(2)
  })

  it('answers a request whose bridge stopped, rather than waiting', async () => {
    const bridges = pool()
    await expect(bridges.call('local', 'crash')).rejects.toThrow(/stopped\. Try again/)
    expect(bridges.running()).toEqual([])
  })

  it('stops an unused bridge', async () => {
    const bridges = pool({ idle: 100 })
    await bridges.call('local', 'check')
    await new Promise((resolve) => setTimeout(resolve, 250))
    expect(bridges.running()).toEqual([])
  })
})

process.on('exit', () => rmSync(dir, { recursive: true, force: true }))
