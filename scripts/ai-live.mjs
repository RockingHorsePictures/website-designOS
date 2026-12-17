// The live-site AI connection: talks to the website over HTTPS with a key the owner approved.
// No database credentials are involved. The key is stored in .designos/ai-live.json (ignored by
// Git, private to this folder); never print or paste it.
import { existsSync, readFileSync, writeFileSync, mkdirSync, statSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import os from 'node:os'
import path from 'node:path'

// DESIGNOS_AI_LIVE_FILE lets tests use a throwaway file instead of the developer's real connection.
export const liveFile = process.env.DESIGNOS_AI_LIVE_FILE || '.designos/ai-live.json'
export const hasLive = () => existsSync(liveFile)
const siteOf = (input) => {
  const value = String(input || '').trim()
  if (!value)
    throw new Error('Give the live site address: npm run ai:connect -- live https://your-site.com')
  const url = new URL(/^https?:\/\//.test(value) ? value : `https://${value}`)
  if (url.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(url.hostname))
    throw new Error('Use the site’s https:// address.')
  return url.origin
}
async function call(site, pathname, init = {}) {
  let res
  try {
    res = await fetch(`${site}${pathname}`, { ...init, signal: AbortSignal.timeout(90_000) })
  } catch (error) {
    throw Object.assign(new Error(`Could not reach ${site} (${error.message}).`), {
      retriable: true,
    })
  }
  const text = await res.text()
  let body
  try {
    body = JSON.parse(text)
  } catch {
    body = {
      error: `The site answered ${res.status}${res.status === 404 ? ' (is it on Design OS 0.7 or later?)' : ''}.`,
    }
  }
  if (!res.ok)
    throw Object.assign(new Error(body.error || `The site answered ${res.status}.`), {
      retriable: [502, 503, 504].includes(res.status),
    })
  return body
}
// Writes carry a requestId, so the site applies a repeated request only once: a request that
// timed out or met a temporary error can be sent again safely.
async function withRetries(send) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await send()
    } catch (error) {
      if (!error.retriable || attempt >= 3) throw error
      await new Promise((r) => setTimeout(r, 1500 * attempt))
    }
  }
}
const saved = () => JSON.parse(readFileSync(liveFile, 'utf8'))
// The site and the header that signs in as the AI connection (scripts/screenshot.ts sends it to
// the site's own address only).
export const liveAuth = () => auth()
const auth = () => {
  const { site, key } = saved()
  return { site, headers: { Authorization: `users API-Key ${key}` } }
}

export async function connectLive(address) {
  const site = siteOf(address)
  const label = `${os.userInfo().username || 'AI tool'} on ${os.hostname()}`
  const started = await call(site, '/api/ai/connect', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ step: 'start', label }),
  })
  console.log(
    `\nOpen this link, signed in as an administrator, and type the code:\n\n  ${started.approveURL}\n\nCode: ${started.code}\n\nOnly approve it if you started this yourself. Waiting up to ${started.expiresInMinutes} minutes…`,
  )
  const deadline = Date.now() + started.expiresInMinutes * 60_000
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 3000))
    const result = await call(site, '/api/ai/connect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ step: 'collect', code: started.code, secret: started.secret }),
    })
    if (result.status === 'pending') continue
    if (result.status !== 'approved')
      throw new Error(
        result.status === 'denied'
          ? 'The connection was declined.'
          : 'The request expired. Run it again.',
      )
    mkdirSync(path.dirname(liveFile), { recursive: true })
    writeFileSync(
      liveFile,
      JSON.stringify({ site, key: result.key, connectedAt: new Date().toISOString() }),
      {
        mode: 0o600,
      },
    )
    const status = await liveCall('check')
    console.log(`\nConnected to ${site}. ${status.scope}`)
    return status
  }
  throw new Error('The request expired. Run it again.')
}

export async function liveCall(command, requestFile) {
  const { site, headers } = auth()
  if (command === 'check') return call(site, '/api/ai/info?for=status', { headers })
  if (command === 'context') return call(site, '/api/ai/info?for=context', { headers })
  if (command === 'health') return call(site, '/api/ai/info?for=health', { headers })
  if (command !== 'request') throw new Error(`Unsupported live command: ${command}`)
  if (!requestFile) throw new Error('Provide a JSON request file. See docs/AI_CONNECTION.md.')
  const input = JSON.parse(readFileSync(requestFile, 'utf8'))
  if (input.action !== 'read') input.requestId ||= randomUUID()
  // One task's writes can share a batch (shown and undone together in Changes by AI).
  if (input.action !== 'read' && process.env.DESIGNOS_BATCH_ID)
    input.batchId ||= process.env.DESIGNOS_BATCH_ID
  if (input.action !== 'read' && input.batchId && process.env.DESIGNOS_BATCH_NAME)
    input.batchName ||= process.env.DESIGNOS_BATCH_NAME
  if (input.action === 'upload') {
    const root = process.cwd()
    const file = path.resolve(root, String(input.file || ''))
    if (!file.startsWith(root + path.sep) || !existsSync(file) || !statSync(file).isFile())
      throw new Error(
        'Provide a JSON request file whose "file" is an image inside this website folder.',
      )
    if (statSync(file).size > 4_000_000)
      throw new Error('Images uploaded to the live site must be under 4 MB. Resize it first.')
    const form = new FormData()
    const { file: _path, ...rest } = input
    void _path
    form.set('request', JSON.stringify(rest))
    const type = {
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.png': 'image/png',
      '.webp': 'image/webp',
      '.avif': 'image/avif',
    }[path.extname(file).toLowerCase()]
    form.set(
      'file',
      new Blob([readFileSync(file)], { type: type || 'application/octet-stream' }),
      path.basename(file),
    )
    return withRetries(() => call(site, '/api/ai/request', { method: 'POST', headers, body: form }))
  }
  return withRetries(() =>
    call(site, '/api/ai/request', {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    }),
  )
}
