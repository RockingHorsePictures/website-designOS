// The long-lived local bridge (`scripts/ai-client.ts serve`, used by the MCP server for local
// database profiles) on a disposable database: it signs in once, answers requests in order, keeps
// errors safe, and stops answering the moment its AI account is revoked.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createInterface } from 'node:readline'
import { after, test } from 'node:test'
import nextEnv from '@next/env'
import sharp from 'sharp'
nextEnv.loadEnvConfig(process.cwd())
if (process.env.SITE_ENV !== 'local') throw new Error('Disposable local database only.')
const { getPayload } = await import('payload')
const { default: config } = await import('../payload.config')
const payload = await getPayload({ config })

const dir = mkdtempSync(path.join(os.tmpdir(), 'designos-serve-'))
const env = {
  ...process.env,
  DESIGNOS_AI_PROFILE: 'local',
  DB_PUSH: 'false',
  DESIGNOS_AI_CONNECTION_FILE: path.join(dir, 'ai-local.json'),
}
const client = ['node_modules/tsx/dist/cli.mjs', 'scripts/ai-client.ts']
let email = ''
let child: ReturnType<typeof spawn> | undefined
after(async () => {
  child?.kill()
  if (email)
    await payload
      .delete({ collection: 'users', where: { email: { equals: email } }, overrideAccess: true })
      .catch(() => null)
  rmSync(dir, { recursive: true, force: true })
  await payload.destroy()
})

// The bridge's replies, by request id, in the order they arrive.
const replies = new Map<number, (value: Record<string, unknown>) => void>()
const order: number[] = []
let stderr = ''
let next = 0
const ask = (command: string, request?: Record<string, unknown>) => {
  const id = ++next
  const answer = new Promise<Record<string, unknown>>((resolve) => replies.set(id, resolve))
  child!.stdin!.write(JSON.stringify({ id, command, request }) + '\n')
  return answer
}
// The MCP server and its tool calls.
let mcp: ReturnType<typeof spawn>
const answers = new Map<number, (value: Record<string, unknown>) => void>()
let mcpId = 0
const tool = async (name: string, args: Record<string, unknown>) => {
  const id = ++mcpId
  const answer = new Promise<Record<string, unknown>>((resolve) => answers.set(id, resolve))
  mcp.stdin!.write(
    JSON.stringify({
      jsonrpc: '2.0',
      id,
      method: 'tools/call',
      params: { name, arguments: args },
    }) + '\n',
  )
  const result = (await answer) as { isError?: boolean; content?: { text: string }[] }
  assert.equal(result.isError, undefined, result.content?.[0].text)
  return JSON.parse(result.content![0].text)
}
const toolError = async (name: string, args: Record<string, unknown>) => {
  const id = ++mcpId
  const answer = new Promise<Record<string, unknown>>((resolve) => answers.set(id, resolve))
  mcp.stdin!.write(
    JSON.stringify({
      jsonrpc: '2.0',
      id,
      method: 'tools/call',
      params: { name, arguments: args },
    }) + '\n',
  )
  const result = (await answer) as { isError?: boolean; content?: { text: string }[] }
  assert.equal(result.isError, true)
  return result.content![0].text
}

test('connecting once creates the restricted AI account', async () => {
  // Connect once (creates the restricted account), as `npm run ai:connect` does.
  const connected = spawnSync(process.execPath, [...client, 'connect'], {
    env,
    encoding: 'utf8',
    windowsHide: true,
  })
  assert.match(connected.stdout, /DESIGNOS_RESULT:\{"ready":true/, connected.stderr)
  email = (
    await payload.find({
      collection: 'users',
      where: { role: { equals: 'ai' }, email: { like: 'designos-ai-local-' } },
      sort: '-createdAt',
      limit: 1,
    })
  ).docs[0].email
})

test('the long-lived bridge signs in once', async () => {
  const started = Date.now()
  child = spawn(process.execPath, [...client, 'serve'], { env, windowsHide: true })
  let ready!: (value: Record<string, unknown>) => void
  const readyLine = new Promise<Record<string, unknown>>((resolve) => (ready = resolve))
  createInterface({ input: child.stdout! }).on('line', (line) => {
    if (line.startsWith('DESIGNOS_RESULT:')) ready(JSON.parse(line.slice(16)))
    if (line.startsWith('DESIGNOS_REPLY:')) {
      const { id, value } = JSON.parse(line.slice(15))
      order.push(id)
      replies.get(id)?.(value)
    }
  })
  child.stderr!.on('data', (d) => (stderr += d))
  assert.deepEqual(await readyLine, { ready: true }, stderr)
  console.log(`  signed in once in ${Date.now() - started} ms`)
})

test('requests are answered in the order sent, each with its own id', async () => {
  const at = Date.now()
  const [first, second, check] = await Promise.all([
    ask('request', { action: 'read', collection: 'services', limit: 1 }),
    ask('request', { action: 'describe', collection: 'services' }),
    ask('check'),
  ])
  const took = Date.now() - at
  assert.equal(typeof first.totalDocs, 'number')
  assert.equal(second.slug, 'services')
  assert.equal(check.ready, true)
  assert.match(String(check.scope), /local development/)
  assert.deepEqual(order, [1, 2, 3])
  console.log(`  three requests answered in ${took} ms, in order`)
})

test('the bridge answers context and site health', async () => {
  const at = Date.now()
  const context = await ask('context')
  assert.ok(context && typeof context === 'object' && !('error' in context))
  const health = await ask('health')
  assert.ok(health && !('error' in health))
  console.log(`  context and site health in ${Date.now() - at} ms`)
})

test('a refused request says why, and the bridge keeps answering', async () => {
  // A refused request says why (with field paths), and the bridge keeps answering.
  const refused = await ask('request', { action: 'delete', collection: 'services', id: 1 })
  assert.match(String(refused.error), /Supported actions|not available|cannot/i)
  const missing = await ask('request')
  assert.match(String(missing.error), /Provide a JSON request/)
  child!.stdin!.write('not json\n')
  const still = await ask('request', { action: 'read', collection: 'services', limit: 1 })
  assert.equal(typeof still.totalDocs, 'number', 'a line that is not JSON is ignored')
})

test('through the MCP server, local reads reuse one long-lived bridge', async () => {
  // Through the MCP server: local reads come from one long-lived bridge, stopped with the server.
  writeFileSync(
    path.join(dir, '.env'),
    [
      `DATABASE_URL=${process.env.DATABASE_URL}`,
      `PAYLOAD_SECRET=${process.env.PAYLOAD_SECRET}`,
      'SITE_ENV=local',
      'DATABASE_ENV=local',
    ].join('\n'),
    { mode: 0o600 },
  )
  mcp = spawn(process.execPath, ['scripts/mcp.mjs'], {
    env: { ...env, DESIGNOS_ENV_DIR: dir },
    windowsHide: true,
  })
  createInterface({ input: mcp.stdout! }).on('line', (line) => {
    const message = JSON.parse(line)
    answers.get(message.id)?.(message.result ?? { error: message.error })
  })
  const timed = async (name: string, args: Record<string, unknown>) => {
    const at = Date.now()
    const value = await tool(name, args)
    return { value, ms: Date.now() - at }
  }
  const cold = await timed('cms_read', { environment: 'local', collection: 'services', limit: 1 })
  const warm = await timed('cms_read', { environment: 'local', collection: 'services', limit: 1 })
  const described = await timed('describe_collection', {
    environment: 'local',
    collection: 'pages',
  })
  assert.equal(typeof cold.value.local.totalDocs, 'number')
  assert.deepEqual(warm.value, cold.value)
  assert.equal(described.value.local.slug, 'pages')
  assert.ok(warm.ms < cold.ms, `the second read (${warm.ms} ms) reuses the bridge (${cold.ms} ms)`)
  console.log(`  MCP: first local read ${cold.ms} ms, then ${warm.ms} ms and ${described.ms} ms`)
})

test('images upload through the bridge; unsafe image addresses are refused', async () => {
  // An image through the long-lived bridge: a file in this folder, or a refused address.
  const imageFile = `.designos/tmp/serve-test-${Date.now()}.png`
  mkdirSync('.designos/tmp', { recursive: true })
  writeFileSync(
    imageFile,
    await sharp({ create: { width: 8, height: 8, channels: 3, background: '#336699' } })
      .png()
      .toBuffer(),
  )
  try {
    const uploaded = await tool('cms_upload_image', {
      environment: 'local',
      file: imageFile,
      alt: 'A blue square.',
      rationale: 'Checks uploads through the long-lived bridge.',
    })
    assert.equal(uploaded.local.alt, 'A blue square.')
    assert.equal(uploaded.local.mimeType, 'image/png')
    await payload.delete({ collection: 'media', id: uploaded.local.id, overrideAccess: true })
  } finally {
    rmSync(imageFile, { force: true })
  }
  for (const [args, message] of [
    [{ url: 'http://example.com/a.png' }, /https:\/\//],
    [{ url: 'https://127.0.0.1/a.png' }, /private network/],
    [{ url: 'https://example.com/a.png', file: 'a.png' }, /either file or url/],
    [{}, /either file or url/],
  ] as const)
    assert.match(
      await toolError('cms_upload_image', { environment: 'local', rationale: 'Test.', ...args }),
      message,
    )
})

test('the MCP server stops its local bridge when it closes', async () => {
  const mcpExited = new Promise<number | null>((resolve) => mcp.on('close', resolve))
  mcp.stdin!.end()
  assert.equal(await mcpExited, 0)
  // The server's open pipes to its bridge would keep it running: exiting means the bridge stopped.
})

test('the long-lived bridge stops answering when its account is revoked, without a restart', async () => {
  // Revoked between requests: the next one is refused, without a restart.
  const ai = (await payload.find({ collection: 'users', where: { email: { equals: email } } }))
    .docs[0]
  await payload.update({
    collection: 'users',
    id: ai.id,
    data: { aiReadOnly: true },
    overrideAccess: true,
  })
  const revoked = await ask('request', { action: 'read', collection: 'services', limit: 1 })
  assert.match(String(revoked.error), /AI account scope changed/)
  await payload.delete({ collection: 'users', id: ai.id, overrideAccess: true })
  const gone = await ask('check')
  assert.match(String(gone.error), /AI account scope changed/)
})

test('it exits cleanly when the MCP server closes it', async () => {
  // Closing stdin lets it finish and exit cleanly.
  const exited = new Promise<number | null>((resolve) => child!.on('close', resolve))
  child!.stdin!.end()
  assert.equal(await exited, 0)
  child = undefined
})
