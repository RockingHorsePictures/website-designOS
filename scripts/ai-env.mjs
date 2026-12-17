import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { parseEnv } from 'node:util'
import { applyHostedDefaults } from '../src/lib/env-defaults.mjs'

// The database profiles this website folder can reach, from its private env files, each checked
// to be labelled for what it is and to use its own database. Shared by the CLI (scripts/ai.mjs)
// and the MCP server's long-lived bridge.
//   local                → .env (local development database, labelled SITE_ENV=local)
//   production           → .env.production.local (read-only AI account; older installer sites)
//   installer-preview-db → .env.preview.local (older installer sites' preview-deployment database)
// Where `designos_context` / `npm run ai:context` saves the site's content and approvals.
// DESIGNOS_AI_CONTEXT_FILE lets tests use a throwaway file instead of the developer's own.
export const contextFile = process.env.DESIGNOS_AI_CONTEXT_FILE || '.designos/ai-context.json'
export const envFiles = {
  production: '.env.production.local',
  'installer-preview-db': '.env.preview.local',
  local: '.env',
}
// Where each file is: this folder, or (for tests only) DESIGNOS_ENV_DIR.
export const envPath = (environment) =>
  path.join(process.env.DESIGNOS_ENV_DIR || '.', envFiles[environment])
// The SITE_ENV and DATABASE_ENV label each file carries (Vercel's own environment names).
export const envLabels = {
  production: 'production',
  'installer-preview-db': 'preview',
  local: 'local',
}

// { environments: { name: values } } or { error } saying what to repair.
export function databaseEnvironments() {
  const environments = {}
  for (const environment of Object.keys(envFiles)) {
    const file = envPath(environment)
    if (!existsSync(file)) continue
    // Files pulled with `vercel env pull` carry VERCEL_ENV; derive the same labels and secrets the
    // deployment uses.
    const values = applyHostedDefaults({ ...parseEnv(readFileSync(file, 'utf8')) })
    // A plain .env belongs to the local profile only when it is explicitly labelled local.
    if (environment === 'local' && values.SITE_ENV !== 'local') continue
    if (
      values.SITE_ENV !== envLabels[environment] ||
      values.DATABASE_ENV !== envLabels[environment]
    )
      return {
        error: `The ${environment} environment is incorrectly labelled. Repair its site configuration before connecting.`,
      }
    environments[environment] = values
  }
  const urls = Object.values(environments).map((values) => values.DATABASE_URL)
  if (urls.some((url) => !url) || new Set(urls).size !== urls.length)
    return { error: 'Each environment must use its own separate database. Connection stopped.' }
  return { environments }
}
