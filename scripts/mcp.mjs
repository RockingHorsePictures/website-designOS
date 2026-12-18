#!/usr/bin/env node
// Design OS MCP server (stdio). Exposes this website's CMS bridge, section registry, site health
// and audit crawler as tools for Claude Code, Claude Desktop/Cowork and other MCP clients.
// Every CMS operation runs through scripts/ai.mjs, so the restricted AI accounts, lock hooks and
// read-only Production rules apply unchanged. Credentials never enter tool results.
// Register: see docs/AI_TOOLKIT.md (`.mcp.json` is included for Claude Code).
import { spawn } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { randomBytes } from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createInterface } from 'node:readline'
import { findMissing, removeOldReads, saveIfLarge } from './mcp-results.mjs'
import { databaseEnvironments, envFiles, envLabels, envPath } from './ai-env.mjs'
import { bridgePool } from './mcp-bridges.mjs'
import { downloadImage } from './fetch-image.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
process.chdir(root)
const tsx = path.join(root, 'node_modules/tsx/dist/cli.mjs')
const LIMIT = 150_000

function run(args, timeout = 180_000) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, args, { cwd: root, windowsHide: true, env: process.env })
    let stdout = ''
    let stderr = ''
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      child.kill()
    }, timeout)
    child.stdout.on('data', (d) => (stdout += d))
    child.stderr.on('data', (d) => (stderr += d))
    child.on('error', (error) => {
      clearTimeout(timer)
      resolve({ code: null, timedOut, stdout: '', stderr: error.message })
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      resolve({
        code,
        timedOut,
        stdout: stdout.trim(),
        stderr: stderr.replace(/npm notice.*\n?/g, '').trim(),
      })
    })
  })
}
// Why a command failed, in words, or '' when it succeeded. A command that was stopped (a timeout,
// or a signal) has no exit code; it is a failure, never output to parse.
function failure(r, what, timeout = 180_000) {
  if (r.timedOut)
    return `${what} took longer than ${Math.round(timeout / 1000)} seconds and was stopped. Try again, or narrow the request.`
  if (r.code === 0) return ''
  return (
    r.stderr ||
    r.stdout ||
    `${what} stopped unexpectedly${r.code === null ? '' : ` (exit code ${r.code})`}.`
  )
}
const clip = (text) =>
  text.length > LIMIT
    ? `${text.slice(0, LIMIT)}\n… [truncated ${text.length - LIMIT} characters; narrow the request or read the saved file]`
    : text
// A long-lived bridge per local database profile (local, installer-preview-db, production), so
// each call isn't a cold start (scripts/mcp-bridges.mjs). Restarted when the site's code or env
// files change. Live goes over HTTPS and needs none.
function codeVersion() {
  let newest = 0
  const walk = (at) => {
    let info
    try {
      info = statSync(at)
    } catch {
      return
    }
    if (info.isDirectory()) for (const name of readdirSync(at)) walk(path.join(at, name))
    else newest = Math.max(newest, info.mtimeMs)
  }
  for (const at of ['payload.config.ts', 'src', ...Object.keys(envFiles).map(envPath)]) walk(at)
  return newest
}
const bridges = bridgePool({
  version: codeVersion,
  start(environment) {
    const found = databaseEnvironments()
    if (found.error) throw new Error(found.error)
    if (!found.environments[environment])
      throw new Error(`Choose one of: ${['live', ...Object.keys(found.environments)].join(', ')}.`)
    return spawn(process.execPath, [tsx, 'scripts/ai-client.ts', 'serve'], {
      cwd: root,
      windowsHide: true,
      env: {
        ...process.env,
        ...found.environments[environment],
        DB_PUSH: 'false',
        DESIGNOS_AI_PROFILE: envLabels[environment],
      },
    })
  },
})

async function bridge(command, environment, request) {
  // Local database profiles answer from a long-lived bridge; live, and the rest, from the CLI.
  if (environment && environment !== 'live' && ['request', 'health'].includes(command))
    return JSON.stringify(
      { [environment]: await bridges.call(environment, command, request) },
      null,
      2,
    )
  let file
  if (request) {
    mkdirSync('.designos/tmp', { recursive: true })
    file = `.designos/tmp/request-${randomBytes(6).toString('hex')}.json`
    writeFileSync(file, JSON.stringify(request), { mode: 0o600 })
  }
  try {
    const args = [
      'scripts/ai.mjs',
      command,
      ...(environment ? [environment] : []),
      ...(file ? [file] : []),
    ]
    const r = await run(args)
    const failed = failure(r, 'The CMS bridge')
    if (failed) throw new Error(failed)
    return r.stdout
  } finally {
    if (file) rmSync(file, { force: true })
  }
}
const target = {
  collection: {
    type: 'string',
    description:
      'Collection slug, e.g. pages, case-studies, services, team-members, clients, media, approved-facts, redirects.',
  },
  global: {
    type: 'string',
    description: 'Global slug: site-settings, theme, navigation or search-profile.',
  },
}
const env = (writable) => ({
  type: 'string',
  enum: writable
    ? ['live', 'local', 'installer-preview-db']
    : ['live', 'production', 'local', 'installer-preview-db'],
  description: writable
    ? 'Where to write. Use live (the live site’s workspace, as drafts; only while the owner allows AI edits); otherwise local (development database). installer-preview-db is the separate database older installer sites use for Vercel preview deployments: write there only when the owner asks. Nothing you write is visible until the owner saves a Preview.'
    : 'Which CMS: live (the live site’s workspace, authoritative approvals), production (older installer sites, read-only), local, or installer-preview-db (older installer sites’ preview-deployment database).',
})

// Large reads go to a file; validate_composition's records are looked up (scripts/mcp-results.mjs).
removeOldReads()
const missingRecords = (environment, references) =>
  findMissing(
    references,
    async (collection, ids) =>
      JSON.parse(
        await bridge('request', environment, {
          action: 'read',
          collection,
          where: { id: { in: ids } },
          select: ['id'],
        }),
      )[environment]?.docs || [],
  )

// Every live write says why (shown to the owner in Changes by AI) and belongs to a batch, so a
// task's writes are reviewed and undone together. One MCP session is one batch unless the AI
// passes its own batchId per task.
const sessionBatch = `mcp-${randomBytes(6).toString('hex')}`
const why = {
  rationale: {
    type: 'string',
    description:
      'Why you are making this change, in one sentence the site owner will read when reviewing it (e.g. "Shortened the hero heading to fit on phones, as asked").',
  },
  batchId: {
    type: 'string',
    description:
      'Optional: the same short id (letters, digits, - or _) for every write of one task, so the owner can review and undo the task together. Defaults to one batch per session.',
  },
  batchName: {
    type: 'string',
    description:
      'Optional: a short name for the batch the owner will see in Changes by AI (e.g. "Audit fixes, 17 Dec"). Give the same name on every write of the task.',
  },
}
const tools = [
  {
    name: 'designos_check',
    description:
      'Check which CMS environments this website folder can reach and the AI account scope for each. Run first.',
    inputSchema: { type: 'object', properties: {} },
    call: async () => bridge('check'),
  },
  {
    name: 'designos_context',
    description:
      "Refresh .designos/ai-context.json with current content, field approval states (default/approved/locked) and editable fields for every reachable environment, and return a summary. Locked fields must never be changed or bypassed; the live site's approvals are authoritative.",
    inputSchema: {
      type: 'object',
      properties: {
        full: {
          type: 'boolean',
          description: 'Return the full JSON (large) instead of a summary.',
        },
      },
    },
    call: async ({ full }) => {
      await bridge('context')
      const context = JSON.parse(readFileSync('.designos/ai-context.json', 'utf8'))
      if (full) return JSON.stringify(context, null, 2)
      const summary = Object.fromEntries(
        Object.entries(context).map(([name, value]) => [
          name,
          {
            globals: value.globals.map((g) => ({
              slug: g.slug,
              locked: Object.entries(g.document?.protection || {})
                .filter(([, p]) => p.state === 'locked')
                .map(([k]) => k),
              approved: Object.entries(g.document?.protection || {})
                .filter(([, p]) => p.state === 'approved')
                .map(([k]) => k),
            })),
            collections: value.collections.map((c) => ({
              slug: c.slug,
              total: c.total,
              truncated: c.truncated,
              records: c.documents.map((d) => ({
                id: d.id,
                title: d.title || d.name || d.statement || d.filename || d.from,
                slug: d.slug,
                locked: Object.entries(d.protection || {})
                  .filter(([, p]) => p.state === 'locked')
                  .map(([k]) => k),
              })),
            })),
          },
        ]),
      )
      return JSON.stringify({ file: '.designos/ai-context.json', summary }, null, 2)
    },
  },
  {
    name: 'cms_read',
    description:
      'Read CMS content as the restricted AI account. Collections return drafts (the editable workspace). Query with where, page and limit (up to 100 a page; the result says totalDocs and hasNextPage), choose fields with select and order with sort. A large result is saved to a file under .designos/tmp and summarised.',
    inputSchema: {
      type: 'object',
      properties: {
        environment: env(false),
        ...target,
        locale: {
          type: 'string',
          description: 'Language code for translated content, e.g. fr. Omit for the main language.',
        },
        id: { type: ['number', 'string'] },
        where: {
          type: 'object',
          description: 'Payload where query, e.g. {"slug":{"equals":"about"}}',
        },
        page: { type: 'number' },
        limit: { type: 'number', description: 'Records per page, 1–100 (default 100).' },
        select: {
          type: 'array',
          items: { type: 'string' },
          description:
            'Only these fields, e.g. ["title", "slug", "seo.title"]. id and updatedAt always come back.',
        },
        sort: {
          type: ['string', 'array'],
          items: { type: 'string' },
          description:
            'Field name(s) to order by; put - in front for descending, e.g. "-updatedAt".',
        },
        depth: {
          type: 'number',
          description: 'Fill in related records this many levels deep, 0–3 (default 0: ids only).',
        },
      },
      required: ['environment'],
    },
    call: async ({ environment, ...request }) =>
      saveIfLarge(
        environment,
        await bridge('request', environment, { action: 'read', ...request }),
      ),
  },
  {
    name: 'describe_collection',
    description:
      'What a collection or global holds, as a JSON Schema of its fields (built-in and bespoke collections alike), with Design OS flags on each: x-ai-writable (whether you may set it), x-lockable, x-protection (with an id: default, approved or locked; never change a locked field), x-localized and x-relation-to. Without a collection or global, lists what can be described.',
    inputSchema: {
      type: 'object',
      properties: {
        environment: env(false),
        ...target,
        id: {
          type: ['number', 'string'],
          description: 'Optional: a record, to include each field’s approval or lock.',
        },
      },
      required: ['environment'],
    },
    call: async ({ environment, ...request }) =>
      bridge('request', environment, { action: 'describe', ...request }),
  },
  {
    name: 'cms_write',
    description:
      'Create or update CMS content (saved as a workspace draft). Locked fields are rejected; AI accounts cannot approve, delete or publish. A person reviews (Changes by AI, with before/after and Undo), saves a site Preview and publishes. On live, read the record first and pass its updatedAt as expectedUpdatedAt, and say why in rationale. Validate page compositions with validate_composition first.',
    inputSchema: {
      type: 'object',
      properties: {
        environment: env(true),
        action: { type: 'string', enum: ['create', 'update'] },
        ...target,
        locale: {
          type: 'string',
          description: 'Language code to write a translation, e.g. fr. Omit for the main language.',
        },
        id: { type: ['number', 'string'], description: 'Required for collection updates.' },
        data: {
          type: 'object',
          description: 'Only the fields you are changing. Other fields keep their current values.',
        },
        expectedUpdatedAt: {
          type: 'string',
          description:
            'Live updates: the updatedAt of the record when you read it. The write is refused if someone saved it since; read it again and reapply only your change.',
        },
        ...why,
      },
      required: ['environment', 'action', 'data', 'rationale'],
    },
    call: async ({ environment, ...request }) =>
      bridge('request', environment, { batchId: sessionBatch, ...request }),
  },
  {
    name: 'cms_batch',
    description:
      'Up to 25 creates and updates written together: if any is refused (a lock, a newer edit, an invalid field), none is saved, and the error names the operation. Each is checked and logged like a cms_write, as one batch the owner reviews and can undo together in Changes by AI. Use it for one task that touches several records.',
    inputSchema: {
      type: 'object',
      properties: {
        environment: env(true),
        operations: {
          type: 'array',
          minItems: 1,
          maxItems: 25,
          items: {
            type: 'object',
            properties: {
              action: { type: 'string', enum: ['create', 'update'] },
              ...target,
              id: { type: ['number', 'string'], description: 'Required for collection updates.' },
              locale: { type: 'string' },
              data: { type: 'object', description: 'Only the fields you are changing.' },
              expectedUpdatedAt: {
                type: 'string',
                description: 'Live updates: the updatedAt of the record when you read it.',
              },
              rationale: {
                type: 'string',
                description: 'Optional: why this change, if it differs from the batch’s rationale.',
              },
            },
            required: ['action', 'data'],
          },
        },
        ...why,
      },
      required: ['environment', 'operations', 'rationale'],
    },
    call: async ({ environment, ...request }) =>
      bridge('request', environment, { batchId: sessionBatch, ...request, action: 'batch' }),
  },
  {
    name: 'cms_upload_image',
    description:
      'Upload an image into the media library with its description (alt text): a file inside this website folder, or an https:// address (downloaded on this computer; JPEG, PNG, WebP or AVIF only).',
    inputSchema: {
      type: 'object',
      properties: {
        environment: env(true),
        file: { type: 'string', description: 'Path relative to the website folder.' },
        url: {
          type: 'string',
          description:
            'Instead of file: the https:// address of the image itself (not the page it is on).',
        },
        alt: { type: 'string', description: 'What the image shows, for people who cannot see it.' },
        decorative: { type: 'boolean' },
        caption: { type: 'string' },
        ...why,
      },
      required: ['environment', 'rationale'],
    },
    call: async ({
      environment,
      file,
      url,
      alt = '',
      decorative = false,
      caption,
      rationale,
      batchId = sessionBatch,
      batchName,
    }) => {
      if (Boolean(file) === Boolean(url)) throw new Error('Give either file or url.')
      const image = url ? await downloadImage(url) : undefined
      try {
        return await bridge('request', environment, {
          action: 'upload',
          collection: 'media',
          file: image?.file ?? file,
          rationale,
          batchId,
          ...(batchName ? { batchName } : {}),
          data: { alt, decorative, ...(caption ? { caption } : {}) },
        })
      } finally {
        if (image) rmSync(image.folder, { recursive: true, force: true })
      }
    },
  },
  {
    name: 'preview_page',
    description:
      'Screenshot website pages as a visitor sees them, at phone, tablet and desktop widths (390, 768, 1440 px by default), with reduced motion off and on. Returns the first screen at each width as images, the full-page screenshot files (read them to see the whole page), each page’s heading, whether it scrolls sideways (a layout break), and console errors and failed requests. With draft: true, shows unpublished drafts, signed in as the AI connection. Use it to check a design or content change before asking the owner to review it.',
    inputSchema: {
      type: 'object',
      properties: {
        environment: {
          type: 'string',
          enum: ['live', 'local'],
          description:
            'live: the live site (Live pages, or drafts with draft: true). local: the site running on this computer (npm run dev).',
        },
        url: { type: 'string', description: 'Instead of environment: any https:// address.' },
        paths: {
          type: 'array',
          items: { type: 'string' },
          maxItems: 10,
          description: 'Paths on the site, e.g. ["/", "/about"]. Default: the home page.',
        },
        draft: { type: 'boolean', description: 'Show unpublished drafts (live or local only).' },
        base: {
          type: 'string',
          description: 'local only: the local address, default http://localhost:3000.',
        },
        widths: {
          type: 'array',
          items: { type: 'integer', minimum: 320, maximum: 2560 },
          maxItems: 6,
        },
        motion: { type: 'string', enum: ['both', 'full', 'reduce'] },
      },
    },
    call: async ({ environment, url, paths = [], draft, base, widths, motion }) => {
      if (Boolean(environment) === Boolean(url)) throw new Error('Give either environment or url.')
      const r = await run(
        [
          tsx,
          'scripts/screenshot.ts',
          url ?? environment,
          ...paths,
          ...(draft ? ['--draft'] : []),
          ...(base ? ['--base', base] : []),
          ...(widths?.length ? ['--widths', widths.join(',')] : []),
          ...(motion ? ['--motion', motion] : []),
        ],
        300_000,
      )
      const failed = failure(r, 'The screenshots', 300_000)
      if (failed) throw new Error(failed)
      const summary = JSON.parse(r.stdout)
      // The first screen of each width, for the first page, as images (at most 4).
      const first =
        summary.pages[0]?.shots.filter(
          (shot) => shot.motion === summary.pages[0].shots[0].motion,
        ) ?? []
      return {
        text: JSON.stringify(summary, null, 2),
        images: first.slice(0, 4).map((shot) => ({
          data: readFileSync(shot.firstScreen).toString('base64'),
          mimeType: 'image/jpeg',
        })),
      }
    },
  },
  {
    name: 'list_sections',
    description:
      'The page section library: every section type with its label, purpose, default props and JSON schema. Use it to compose pages (Pages.composition = {root:{props:{}},content:[{type,props:{id,...}}]}). Bespoke site sections appear here once registered.',
    inputSchema: { type: 'object', properties: {} },
    call: async () => {
      const r = await run([tsx, 'scripts/sections.ts', 'catalog'])
      const failed = failure(r, 'Listing the sections')
      if (failed) throw new Error(failed)
      return r.stdout
    },
  },
  {
    name: 'validate_composition',
    description:
      'Validate a page (or reusable block) composition against the section schemas and run content checks (links, alt text, evidence, empty sections) before saving it. Give an environment to also check that every image, fact, case study, client, service, person, post, form and reusable block it points to exists there. The result is an error when the composition is invalid or points to a record that does not exist.',
    inputSchema: {
      type: 'object',
      properties: {
        composition: { type: 'object' },
        kind: {
          type: 'string',
          enum: ['page', 'block'],
          description: 'page (default) or block: a reusable block, which cannot hold another one.',
        },
        environment: {
          ...env(false),
          description:
            'Optional: check the records the composition points to exist in this CMS (the one you will write to).',
        },
      },
      required: ['composition'],
    },
    call: async ({ composition, kind = 'page', environment }) => {
      mkdirSync('.designos/tmp', { recursive: true })
      const file = `.designos/tmp/composition-${randomBytes(6).toString('hex')}.json`
      writeFileSync(file, JSON.stringify(composition))
      let result
      try {
        const r = await run([
          tsx,
          'scripts/sections.ts',
          'validate',
          file,
          ...(kind === 'block' ? ['--block'] : []),
        ])
        // Exit code 1 with a result is an invalid composition; anything else is a failure.
        if (r.timedOut || (r.code !== 0 && r.code !== 1)) throw new Error(failure(r, 'Validation'))
        try {
          result = JSON.parse(r.stdout)
        } catch {
          throw new Error(r.stderr || 'Validation gave no result.')
        }
      } finally {
        rmSync(file, { force: true })
      }
      if (environment) result.missing = await missingRecords(environment, result.references || {})
      const missing = Object.values(result.missing || {}).some((ids) => ids.length)
      return { text: JSON.stringify(result, null, 2), isError: !result.valid || missing }
    },
  },
  {
    name: 'site_health',
    description:
      'Whole-site CMS checks on the editable workspace: broken internal links, orphan pages, duplicate titles/descriptions, missing alt text, unsupported claims, missing brand/contact details. Returns findings with admin links.',
    inputSchema: {
      type: 'object',
      properties: { environment: env(false) },
      required: ['environment'],
    },
    call: async ({ environment }) => bridge('health', environment),
  },
  {
    name: 'audit_site',
    description:
      'Crawl a deployed or local URL of this site and measure SEO, AEO (answer engines), GEO (generative engines), structured data, accessibility, crawler policy (search/answer/training bots), sitemap and llms.txt. Writes report.md and report.json under .designos/audits and returns the Markdown report. Non-production sites are noindex, so launch-only checks are skipped there.',
    inputSchema: {
      type: 'object',
      properties: {
        url: {
          type: 'string',
          description: 'Origin to crawl, e.g. http://localhost:3000 or the Production URL.',
        },
        maxPages: { type: 'number', description: 'Default 200.' },
      },
    },
    call: async ({ url, maxPages = 200 }) => {
      const r = await run(
        [tsx, 'scripts/audit.ts', ...(url ? [url] : []), '--max', String(maxPages), '--json'],
        900_000,
      )
      const failed = failure(r, 'The audit', 900_000)
      if (failed) throw new Error(failed)
      let dir
      try {
        dir = JSON.parse(r.stdout.split('\n').pop()).dir
      } catch {
        throw new Error('The audit finished without a report. Run npm run audit to see why.')
      }
      const report = readFileSync(path.join(dir, 'report.md'), 'utf8')
      return `${report}\nFull data: ${path.join(dir, 'report.json')}`
    },
  },
]

// MCP protocol versions this server speaks, newest first. It offers tools only, which every one
// of these supports the same way.
const protocolVersions = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']
const send = (message) => process.stdout.write(JSON.stringify(message) + '\n')
const version = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')).version
const requests = createInterface({ input: process.stdin })
// When the client goes, the long-lived bridges finish what they were doing and stop.
requests.on('close', () => {
  bridges.stopAll()
})
requests.on('line', async (line) => {
  if (!line.trim()) return
  let message
  try {
    message = JSON.parse(line)
  } catch {
    return send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } })
  }
  const { id, method, params = {} } = message
  if (id === undefined) return // notifications (initialized, cancelled) need no reply
  const reply = (result) => send({ jsonrpc: '2.0', id, result })
  const fail = (code, text) => send({ jsonrpc: '2.0', id, error: { code, message: text } })
  if (method === 'initialize')
    return reply({
      // The client's version when this server speaks it; otherwise the newest this server
      // speaks, and the client decides whether to go on.
      protocolVersion: protocolVersions.includes(params.protocolVersion)
        ? params.protocolVersion
        : protocolVersions[0],
      capabilities: { tools: {} },
      serverInfo: { name: 'design-os', version },
      instructions:
        'Design OS website tools. Start with designos_check and designos_context. Never change locked fields; AI cannot approve, delete or publish. Read AI_SITE_CONTRACT.md in this folder before building. Facts must come from approved records or the owner.',
    })
  if (method === 'ping') return reply({})
  if (method === 'tools/list')
    return reply({
      tools: tools.map(({ name, description, inputSchema }) => ({
        name,
        description,
        inputSchema,
      })),
    })
  if (method === 'tools/call') {
    const tool = tools.find((t) => t.name === params.name)
    if (!tool) return fail(-32602, `Unknown tool: ${params.name}`)
    try {
      const result = await tool.call(params.arguments || {})
      const {
        text,
        isError,
        images = [],
      } = result && typeof result === 'object' ? result : { text: result, isError: false }
      return reply({
        content: [
          { type: 'text', text: clip(String(text)) },
          ...images.map((image) => ({ type: 'image', data: image.data, mimeType: image.mimeType })),
        ],
        ...(isError ? { isError: true } : {}),
      })
    } catch (error) {
      return reply({
        content: [{ type: 'text', text: error instanceof Error ? error.message : String(error) }],
        isError: true,
      })
    }
  }
  return fail(-32601, `Method not found: ${method}`)
})
if (!existsSync(path.join(root, 'node_modules')))
  process.stderr.write('Run npm ci in this website folder first.\n')
