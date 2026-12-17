import { existsSync, readFileSync, mkdirSync, writeFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { randomBytes, createHash } from 'node:crypto'
import { createInterface } from 'node:readline'
import type { Payload, TypedUser } from 'payload'

let payload: Payload | undefined
const emit = (value: unknown) => console.log('DESIGNOS_RESULT:' + JSON.stringify(value))
type Session = { payload: Payload; user: TypedUser; readOnly: boolean; profile: string }

// Checks this folder's AI connection for the environment it runs in and signs in as its account.
async function setup(command: string): Promise<Session> {
  const profile = process.env.DESIGNOS_AI_PROFILE || process.env.SITE_ENV
  if (
    !['production', 'preview', 'local'].includes(profile || '') ||
    process.env.SITE_ENV !== profile ||
    process.env.DATABASE_ENV !== profile
  )
    throw new Error('The AI profile must match this site environment.')
  const readOnly = profile === 'production'
  const database = new URL(process.env.DATABASE_URL!)
  const databaseIdentity = createHash('sha256')
    .update(`${database.hostname.replace('-pooler.', '.')}|${database.port}|${database.pathname}`)
    .digest('hex')
  // Tests point this at a temporary file, so they never touch the folder's own connection.
  const filename = process.env.DESIGNOS_AI_CONNECTION_FILE || `.designos/ai-${profile}.json`
  if (!existsSync(filename) && command !== 'connect')
    throw new Error(
      'AI access is not configured. Run npm run ai:connect in this website folder. It creates restricted accounts without changing your content.',
    )
  const { getPayload } = await import('payload')
  const { default: config } = await import('../payload.config')
  payload = await getPayload({ config })
  if (!existsSync(filename)) {
    mkdirSync(path.dirname(filename), { recursive: true })
    writeFileSync(
      filename,
      JSON.stringify({
        email: `designos-ai-${profile}-${randomBytes(8).toString('hex')}@connection.invalid`,
        password: randomBytes(48).toString('base64url'),
        readOnly,
        databaseIdentity,
      }),
      { mode: 0o600, flag: 'wx' },
    )
  }
  const credentials = JSON.parse(readFileSync(filename, 'utf8'))
  if (credentials.databaseIdentity !== databaseIdentity)
    throw new Error(
      'The saved AI connection belongs to another database. Restore this site’s own connection files; do not reuse another site’s credentials.',
    )
  if (credentials.readOnly !== readOnly)
    throw new Error('The saved AI connection has the wrong scope. Repair it before continuing.')
  if (command === 'connect') {
    const existing = await payload.find({
      collection: 'users',
      where: { email: { equals: credentials.email } },
      limit: 1,
    })
    if (!existing.totalDocs)
      await payload.create({
        collection: 'users',
        data: {
          name: readOnly ? 'AI — Production reader' : 'AI — preview-database contributor',
          email: credentials.email,
          password: credentials.password,
          role: 'ai',
          aiReadOnly: readOnly,
        },
      })
  }
  const login = await payload.login({
    collection: 'users',
    data: { email: credentials.email, password: credentials.password },
  })
  if (!login.user || login.user.role !== 'ai' || Boolean(login.user.aiReadOnly) !== readOnly)
    throw new Error(
      'The AI account scope changed. Ask the site administrator to review it. No permissions were changed automatically.',
    )
  const user = { ...login.user, collection: 'users' } as TypedUser
  return { payload, user, readOnly, profile: profile! }
}

// The file an upload request names, when it is inside this website folder.
function uploadOf(input: { action?: unknown; file?: unknown }) {
  if (input.action !== 'upload') return undefined
  const root = process.cwd()
  const file = path.resolve(root, String(input.file || ''))
  if (!file.startsWith(root + path.sep) || !existsSync(file) || !statSync(file).isFile())
    return undefined
  const data = readFileSync(file)
  const types: Record<string, string> = {
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.webp': 'image/webp',
    '.avif': 'image/avif',
  }
  return {
    data,
    name: path.basename(file),
    mimetype: types[path.extname(file).toLowerCase()] || 'application/octet-stream',
    size: data.byteLength,
  }
}

async function handle(
  { payload, user, readOnly, profile }: Session,
  command: string,
  input?: Record<string, unknown>,
) {
  if (command === 'context') {
    const { aiContext } = await import('../src/lib/ai-context')
    return aiContext(payload, user)
  }
  if (command === 'health') {
    const { loadSiteAudit } = await import('../src/lib/site-audit-load')
    return loadSiteAudit(payload, user)
  }
  if (command === 'request') {
    if (!input)
      throw new Error('Provide a JSON request file. See docs/AI_CONNECTION.md for examples.')
    const { runAIRequest } = await import('../src/lib/ai-live/request')
    return runAIRequest(payload, user, input as never, { readOnly, upload: uploadOf(input) })
  }
  return {
    ready: true,
    scope: readOnly
      ? 'Read Production content and approvals'
      : `Edit unlocked ${profile === 'local' ? 'local development' : 'installer preview database'} content; cannot approve, delete or publish`,
  }
}

// What went wrong, safe to show: database and adapter exceptions may contain SQL parameters, so
// they are never printed, and nor are login tokens.
async function safeError(error: unknown) {
  const { APIError } = await import('payload')
  const { issuesOf, withIssues } = await import('../src/lib/ai-live/errors')
  const message = error instanceof Error ? error.message : ''
  const safe =
    error instanceof APIError ||
    /^(The AI|The saved|AI access|Production AI|Provide a JSON|Choose one|This target|Supported actions|Globals already|An individual)/.test(
      message,
    )
  const issues = safe ? issuesOf(error) : []
  return {
    ...(issues.length ? { issues } : {}),
    error: safe
      ? withIssues(message, issues)
      : error instanceof SyntaxError && /JSON/.test(message)
        ? 'The request file is not valid JSON.'
        : 'CMS connection failed. Check private environment files, database availability and applied migrations. For a revoked account, ask the administrator to reconnect it; do not use their login.',
  }
}

// The AI account must still exist with the same scope: checked before every request a
// long-lived bridge answers, so a revoked account stops working at once.
async function stillAllowed({ payload, user, readOnly }: Session) {
  const current = await payload
    .findByID({ collection: 'users', id: user.id, depth: 0, overrideAccess: true })
    .catch(() => null)
  if (!current || current.role !== 'ai' || Boolean(current.aiReadOnly) !== readOnly)
    throw new Error(
      'The AI account scope changed. Ask the site administrator to review it. No permissions were changed automatically.',
    )
}

const [command, requestFile] = process.argv.slice(2)
if (command === 'serve') {
  // Long-lived: signs in once, then answers one JSON request per line on stdin
  // ({ id, command, request }) with a DESIGNOS_REPLY line, in order, until stdin closes. The MCP
  // server keeps one per local database profile, so each call isn't a cold start.
  let session: Session | undefined
  try {
    session = await setup(command)
    emit({ ready: true })
  } catch (error) {
    emit(await safeError(error))
    await payload?.destroy()
    process.exit(1)
  }
  const reply = (id: unknown, value: unknown) =>
    console.log('DESIGNOS_REPLY:' + JSON.stringify({ id, value }))
  let queue = Promise.resolve()
  const lines = createInterface({ input: process.stdin })
  lines.on('line', (line) => {
    queue = queue.then(async () => {
      let message: { id?: unknown; command?: string; request?: Record<string, unknown> }
      try {
        message = JSON.parse(line)
      } catch {
        return
      }
      try {
        await stillAllowed(session!)
        reply(message.id, await handle(session!, String(message.command), message.request))
      } catch (error) {
        reply(message.id, await safeError(error))
      }
    })
  })
  lines.on('close', async () => {
    await queue
    await payload?.destroy()
    process.exit(0)
  })
} else {
  try {
    const session = await setup(command)
    const input = requestFile ? JSON.parse(readFileSync(requestFile, 'utf8')) : undefined
    emit(await handle(session, command, input))
  } catch (error) {
    emit(await safeError(error))
    process.exitCode = 1
  } finally {
    await payload?.destroy()
    process.exit(process.exitCode || 0)
  }
}
