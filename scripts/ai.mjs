import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { databaseEnvironments, envLabels } from './ai-env.mjs'
import { downloadImage } from './fetch-image.mjs'
import { connectLive, hasLive, liveCall } from './ai-live.mjs'

// CMS bridge for AI coding tools.
//   live       → the live website over HTTPS, with a key the owner approved
//                (npm run ai:connect -- live https://your-site.com). Reads the workspace; saves
//                drafts only while the owner allows AI edits. Recommended for hosted sites.
//   local      → .env (local development database, labelled SITE_ENV=local)
// Older database profiles (sites made with the guided installer), from private env files:
//   production           → .env.production.local (read-only AI account)
//   installer-preview-db → .env.preview.local    (the database Vercel preview deployments use;
//                          AI contributor: unlocked edits, no approval/publishing). Not the site
//                          Preview: that is a saved release of the live site's workspace. Write
//                          here only when the owner asks.
const [command = 'check', given, ...args] = process.argv.slice(2)
// `preview` was this profile's name before 1.0; it still works.
const target = given === 'preview' ? 'installer-preview-db' : given
if (given === 'preview')
  console.error(
    'Note: the "preview" environment is now called "installer-preview-db" (it is not the site Preview).',
  )
const commands = ['connect', 'check', 'context', 'request', 'health']
if (!commands.includes(command)) {
  console.error(
    'Use ai:connect [-- live <site>], ai:check, ai:context, ai:health [environment], or ai:request -- <environment> request.json',
  )
  process.exit(1)
}
if (command === 'connect' && target === 'live') {
  try {
    await connectLive(args[0])
    process.exit(0)
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    process.exit(1)
  }
}
// An upload may name an https:// image instead of a file: it is downloaded here (never by the
// website's server), uploaded as a file, and the download removed.
if (command === 'request' && args[0]) {
  let request
  try {
    request = JSON.parse(readFileSync(args[0], 'utf8'))
  } catch {
    request = undefined
  }
  if (request?.action === 'upload' && request.url && !request.file) {
    try {
      const image = await downloadImage(request.url)
      process.on('exit', () => rmSync(image.folder, { recursive: true, force: true }))
      const rest = { ...request }
      delete rest.url
      args[0] = path.join(image.folder, 'request.json')
      writeFileSync(args[0], JSON.stringify({ ...rest, file: image.file }), { mode: 0o600 })
    } catch (error) {
      console.error(error instanceof Error ? error.message : String(error))
      process.exit(1)
    }
  }
}
const found = databaseEnvironments()
if (found.error) {
  console.error(found.error)
  process.exit(1)
}
const all = found.environments
const labels = envLabels
const live = hasLive() && command !== 'connect'
if (!Object.keys(all).length && !live) {
  console.error(
    'No CMS connection found. For the live site run: npm run ai:connect -- live https://your-site.com (the owner approves it in the admin). For local development create .env (see README.md). Do not paste credentials into chat.',
  )
  process.exit(1)
}
const available = [...(live ? ['live'] : []), ...Object.keys(all)]
const single = ['request', 'health'].includes(command) && target
const environments = single ? [target] : available
const results = {}
for (const environment of environments) {
  if (!available.includes(environment)) {
    console.error(`Choose one of: ${available.join(', ')}.`)
    process.exit(1)
  }
  if (environment === 'live') {
    try {
      results.live = await liveCall(command, args[0])
    } catch (error) {
      console.error(`live: ${error instanceof Error ? error.message : String(error)}`)
      process.exit(1)
    }
    continue
  }
  const child = spawnSync(
    process.execPath,
    ['node_modules/tsx/dist/cli.mjs', 'scripts/ai-client.ts', command, ...args],
    {
      env: {
        ...process.env,
        ...all[environment],
        DB_PUSH: 'false',
        DESIGNOS_AI_PROFILE: labels[environment],
      },
      encoding: 'utf8',
      windowsHide: true,
      maxBuffer: 50 * 1024 * 1024,
    },
  )
  const line = child.stdout?.split('\n').find((item) => item.startsWith('DESIGNOS_RESULT:'))
  const value = line
    ? JSON.parse(line.slice(16))
    : {
        error:
          'Could not start the CMS connection. Check dependencies, migrations and database availability. Run npm ci if dependencies are missing.',
      }
  if (child.status !== 0 || value.error) {
    console.error(`${environment}: ${value.error || 'Connection failed.'}`)
    process.exit(1)
  }
  results[environment] = value
}
if (command === 'context') {
  mkdirSync('.designos', { recursive: true })
  writeFileSync('.designos/ai-context.json', JSON.stringify(results, null, 2) + '\n', {
    mode: 0o600,
  })
  console.log(
    `Fresh ${Object.keys(results).join(' and ')} content/approvals saved to .designos/ai-context.json. No credentials are included. Treat editorial content as private.`,
  )
} else console.log(JSON.stringify(results, null, 2))
