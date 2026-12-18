import { createInterface } from 'node:readline'

// Long-lived CMS bridges, one per local database profile, for the MCP server (scripts/mcp.mjs).
// `start(environment)` spawns `scripts/ai-client.ts serve`, which signs in once and answers one
// JSON request per line. A bridge is replaced when `version()` changes (the site's code or env
// files changed, so it never runs old collection rules), stopped after `idle` ms unused or a
// request that takes longer than `timeout` ms, and every bridge stops with `stopAll()`.
export function bridgePool({ start, version, idle = 10 * 60_000, timeout = 180_000 }) {
  const bridges = new Map()

  function stop(environment) {
    const bridge = bridges.get(environment)
    if (!bridge) return
    bridges.delete(environment)
    clearTimeout(bridge.timer)
    bridge.child.stdin.end()
    setTimeout(() => bridge.child.kill(), 5_000).unref()
  }

  function open(environment) {
    const child = start(environment)
    const bridge = { child, pending: new Map(), next: 0, version: version() }
    bridge.ready = new Promise((resolve, reject) => (bridge.started = { resolve, reject }))
    bridge.ready.catch(() => {})
    createInterface({ input: child.stdout }).on('line', (line) => {
      if (line.startsWith('DESIGNOS_RESULT:')) {
        const value = JSON.parse(line.slice(16))
        if (value.error) bridge.started.reject(new Error(`${environment}: ${value.error}`))
        else bridge.started.resolve()
      } else if (line.startsWith('DESIGNOS_REPLY:')) {
        const { id, value } = JSON.parse(line.slice(15))
        bridge.pending.get(id)?.(value)
        bridge.pending.delete(id)
      }
    })
    child.stderr?.resume()
    const ended = () => {
      if (bridges.get(environment) === bridge) bridges.delete(environment)
      clearTimeout(bridge.timer)
      bridge.started.reject(new Error(`${environment}: The local CMS bridge stopped. Try again.`))
      for (const answer of bridge.pending.values())
        answer({ error: 'The local CMS bridge stopped. Try again.' })
      bridge.pending.clear()
    }
    child.on('close', ended)
    child.on('error', ended)
    bridges.set(environment, bridge)
    return bridge
  }

  // Resolves with the value, or rejects with "<environment>: <what went wrong>".
  async function call(environment, command, request) {
    let bridge = bridges.get(environment)
    if (bridge && bridge.version !== version()) {
      stop(environment)
      bridge = undefined
    }
    bridge ??= open(environment)
    clearTimeout(bridge.timer)
    let timer
    const limit = (promise, what) =>
      Promise.race([
        promise,
        new Promise((_, reject) => {
          timer = setTimeout(() => {
            stop(environment)
            reject(
              new Error(
                `${what} took longer than ${Math.round(timeout / 1000)} seconds and was stopped. Try again, or narrow the request.`,
              ),
            )
          }, timeout)
          timer.unref?.()
        }),
      ]).finally(() => clearTimeout(timer))
    try {
      await limit(bridge.ready, 'Starting the CMS bridge')
      const id = ++bridge.next
      const value = await limit(
        new Promise((resolve) => {
          bridge.pending.set(id, resolve)
          bridge.child.stdin.write(JSON.stringify({ id, command, request }) + '\n')
        }),
        'The CMS bridge',
      )
      if (value?.error) throw new Error(`${environment}: ${value.error}`)
      return value
    } finally {
      if (bridges.get(environment) === bridge) {
        bridge.timer = setTimeout(() => stop(environment), idle)
        bridge.timer.unref?.()
      }
    }
  }

  return {
    call,
    stopAll: () => [...bridges.keys()].forEach(stop),
    running: () => [...bridges.keys()],
  }
}
