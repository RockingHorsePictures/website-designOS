import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { createServer, type IncomingMessage } from 'node:http'
import type { AddressInfo } from 'node:net'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'

// The live-site AI client (scripts/ai-live.mjs) against a stand-in site: how it sends an image
// upload, and how it retries a write that met a temporary error or timed out, with the same
// requestId so the site applies it only once.
type Seen = { url: string; headers: IncomingMessage['headers']; body: Buffer }
const seen: Seen[] = []
let answers: { status: number; body: unknown }[] = []
const site = createServer((req, res) => {
  const chunks: Buffer[] = []
  req.on('data', (c: Buffer) => chunks.push(c))
  req.on('end', () => {
    seen.push({ url: req.url!, headers: req.headers, body: Buffer.concat(chunks) })
    const answer = answers.shift() ?? { status: 200, body: { ok: true } }
    res.writeHead(answer.status, { 'content-type': 'application/json' })
    res.end(JSON.stringify(answer.body))
  })
})
mkdirSync('.designos/tmp', { recursive: true })
const dir = mkdtempSync(path.join('.designos', 'tmp', 'live-client-'))
let live: typeof import('../../scripts/ai-live.mjs')
const write = (name: string, value: unknown) => {
  const file = path.join(dir, name)
  writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value))
  return file
}
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
)

beforeAll(async () => {
  await new Promise<void>((resolve) => site.listen(0, '127.0.0.1', resolve))
  const { port } = site.address() as AddressInfo
  vi.stubEnv(
    'DESIGNOS_AI_LIVE_FILE',
    write('ai-live.json', { site: `http://127.0.0.1:${port}`, key: 'test-only-key' }),
  )
  vi.stubEnv('DESIGNOS_BATCH_ID', '')
  live = await import('../../scripts/ai-live.mjs')
})
afterEach(() => {
  seen.length = 0
  answers = []
  vi.unstubAllGlobals()
})
afterAll(() => {
  vi.unstubAllEnvs()
  site.close()
  rmSync(dir, { recursive: true, force: true })
})

describe('the live AI client', () => {
  it('uploads an image as multipart form data: the request, then the file', async () => {
    writeFileSync(path.join(dir, 'photo.png'), png)
    const request = write('upload.json', {
      action: 'upload',
      collection: 'media',
      file: path.join(dir, 'photo.png'),
      data: { alt: 'A desk' },
      rationale: 'Adds a photo.',
    })
    await live.liveCall('request', request)
    expect(seen).toHaveLength(1)
    const [sent] = seen
    expect(sent.url).toBe('/api/ai/request')
    expect(sent.headers.authorization).toBe('users API-Key test-only-key')
    const form = await new Response(new Uint8Array(sent.body), {
      headers: { 'content-type': String(sent.headers['content-type']) },
    }).formData()
    const fields = JSON.parse(String(form.get('request')))
    expect(fields).toMatchObject({ action: 'upload', collection: 'media', data: { alt: 'A desk' } })
    expect(fields.file).toBeUndefined()
    expect(fields.requestId).toMatch(/^[0-9a-f-]{36}$/)
    const file = form.get('file') as File
    expect(file.name).toBe('photo.png')
    expect(file.type).toBe('image/png')
    expect(Buffer.from(await file.arrayBuffer()).equals(png)).toBe(true)
  })

  it('refuses a file that is not an image, before sending anything', async () => {
    write('notes.png', 'not an image')
    const request = write('bad.json', {
      action: 'upload',
      collection: 'media',
      file: path.join(dir, 'notes.png'),
      data: {},
      rationale: 'x',
    })
    await expect(live.liveCall('request', request)).rejects.toThrow(/not a JPEG, PNG, WebP or AVIF/)
    expect(seen).toHaveLength(0)
  })

  it(
    'sends a write again after a temporary error, with the same requestId',
    { timeout: 20_000 },
    async () => {
      answers = [
        { status: 503, body: { error: 'Busy.' } },
        { status: 502, body: {} },
        { status: 200, body: { id: 7 } },
      ]
      const request = write('create.json', {
        action: 'create',
        collection: 'clients',
        data: { name: 'A' },
        rationale: 'x',
      })
      expect(await live.liveCall('request', request)).toEqual({ id: 7 })
      const ids = seen.map((s) => JSON.parse(s.body.toString()).requestId)
      expect(ids).toHaveLength(3)
      expect(new Set(ids).size).toBe(1)
    },
  )

  it('does not retry a refusal, and gives the site’s reason', async () => {
    answers = [{ status: 409, body: { error: 'This changed since you read it.' } }]
    const request = write('update.json', {
      action: 'update',
      collection: 'clients',
      id: 1,
      data: { name: 'B' },
      rationale: 'x',
    })
    await expect(live.liveCall('request', request)).rejects.toThrow(
      'This changed since you read it.',
    )
    expect(seen).toHaveLength(1)
  })

  it(
    'stops waiting for a site that does not answer, tries three times, then says so',
    { timeout: 20_000 },
    async () => {
      const sent: { signal: AbortSignal | null | undefined; body: string }[] = []
      vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
        sent.push({ signal: init.signal, body: String(init.body) })
        throw new DOMException('The operation was aborted due to timeout', 'TimeoutError')
      })
      const request = write('slow.json', {
        action: 'create',
        collection: 'clients',
        data: { name: 'C' },
        rationale: 'x',
      })
      await expect(live.liveCall('request', request)).rejects.toThrow(/^Could not reach http/)
      expect(sent).toHaveLength(3)
      for (const s of sent) expect(s.signal).toBeInstanceOf(AbortSignal)
      expect(new Set(sent.map((s) => JSON.parse(s.body).requestId)).size).toBe(1)
    },
  )
})
