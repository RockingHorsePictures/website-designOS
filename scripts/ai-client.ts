import { existsSync, readFileSync, mkdirSync, writeFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { randomBytes, createHash } from 'node:crypto'
import type { Payload, TypedUser } from 'payload'

let payload: Payload | undefined
const emit = (value: unknown) => console.log('DESIGNOS_RESULT:' + JSON.stringify(value))
try {
  const [command, requestFile] = process.argv.slice(2)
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
  const filename = `.designos/ai-${profile}.json`
  if (!existsSync(filename) && command !== 'connect')
    throw new Error(
      'AI access is not configured. Run npm run ai:connect in this website folder. It creates restricted accounts without changing your content.',
    )
  const { getPayload } = await import('payload')
  const { default: config } = await import('../payload.config')
  payload = await getPayload({ config })
  if (!existsSync(filename)) {
    mkdirSync('.designos', { recursive: true })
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
  if (command === 'context') {
    const { aiContext } = await import('../src/lib/ai-context')
    emit(await aiContext(payload, user))
  } else if (command === 'health') {
    const { loadSiteAudit } = await import('../src/lib/site-audit-load')
    emit(await loadSiteAudit(payload, user))
  } else if (command === 'request') {
    if (!requestFile)
      throw new Error('Provide a JSON request file. See docs/AI_CONNECTION.md for examples.')
    const { runAIRequest } = await import('../src/lib/ai-live/request')
    const input = JSON.parse(readFileSync(requestFile, 'utf8'))
    let upload: { data: Buffer; name: string; mimetype: string; size: number } | undefined
    if (input.action === 'upload') {
      // Only files inside this website folder.
      const root = process.cwd()
      const file = path.resolve(root, String(input.file || ''))
      if (file.startsWith(root + path.sep) && existsSync(file) && statSync(file).isFile()) {
        const data = readFileSync(file)
        const types: Record<string, string> = {
          '.jpg': 'image/jpeg',
          '.jpeg': 'image/jpeg',
          '.png': 'image/png',
          '.webp': 'image/webp',
          '.avif': 'image/avif',
        }
        upload = {
          data,
          name: path.basename(file),
          mimetype: types[path.extname(file).toLowerCase()] || 'application/octet-stream',
          size: data.byteLength,
        }
      }
    }
    emit(await runAIRequest(payload, user, input, { readOnly, upload }))
  } else
    emit({
      ready: true,
      scope: readOnly
        ? 'Read Production content and approvals'
        : `Edit unlocked ${profile === 'local' ? 'local development' : 'installer preview database'} content; cannot approve, delete or publish`,
    })
} catch (error) {
  // Database/adapter exceptions may contain SQL parameters. Never print them or login tokens.
  const { APIError } = await import('payload')
  const { issuesOf, withIssues } = await import('../src/lib/ai-live/errors')
  const message = error instanceof Error ? error.message : ''
  const safe =
    error instanceof APIError ||
    /^(The AI|The saved|AI access|Production AI|Provide a JSON|Choose one|This target|Supported actions|Globals already|An individual)/.test(
      message,
    )
  const issues = safe ? issuesOf(error) : []
  emit({
    ...(issues.length ? { issues } : {}),
    error: safe
      ? withIssues(message, issues)
      : error instanceof SyntaxError && /JSON/.test(message)
        ? 'The request file is not valid JSON.'
        : 'CMS connection failed. Check private environment files, database availability and applied migrations. For a revoked account, ask the administrator to reconnect it; do not use their login.',
  })
  process.exitCode = 1
} finally {
  await payload?.destroy()
  process.exit(process.exitCode || 0)
}
