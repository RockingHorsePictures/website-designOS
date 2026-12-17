// Full-page screenshots of the website for design review, at phone, tablet and desktop widths,
// with reduced motion off and on.
//
//   npm run screenshot -- live /about /services          the live site (Live pages)
//   npm run screenshot -- live /about --draft             unpublished drafts, as the AI connection
//   npm run screenshot -- local / --base http://localhost:3000 [--draft]
//   npm run screenshot -- https://example.com/page        any address, signed in as nobody
//
// Options: --widths 390,768,1440 (default), --motion both|full|reduce (default both),
// --out <folder> (default .designos/screenshots/<time>). Prints a JSON summary: each page's
// status, title and main heading, each screenshot file, a first-screen JPEG per width, whether
// the page scrolls sideways (a layout break), and console errors and failed requests.
//
// Drafts sign in as this folder's AI connection: on live with its approved key, locally with the
// local AI account. The sign-in is sent to the site's own address only, never to other hosts the
// page loads from.
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { chromium, type Browser, type Page } from '@playwright/test'

type Motion = 'full' | 'reduce'
type Shot = {
  width: number
  motion: Motion
  file: string
  firstScreen: string
  height: number
  scrollsSideways: boolean
}
type PageResult = {
  path: string
  url: string
  status: number | null
  title: string
  h1: string
  shots: Shot[]
  consoleErrors: string[]
  failedRequests: string[]
}

class Refusal extends Error {}
const fail = (message: string): never => {
  throw new Refusal(message)
}

function options(argv: string[]) {
  const flags = new Map<string, string | true>()
  const rest: string[] = []
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (!arg.startsWith('--')) rest.push(arg)
    else if (arg === '--draft' || arg === '--json') flags.set(arg.slice(2), true)
    else flags.set(arg.slice(2), argv[++i] ?? '')
  }
  const [target, ...paths] = rest
  if (!target) fail('Say what to screenshot: live, local or an https:// address, then the paths.')
  const widths = String(flags.get('widths') ?? '390,768,1440')
    .split(',')
    .map(Number)
  if (
    !widths.length ||
    widths.length > 6 ||
    widths.some((w) => !Number.isInteger(w) || w < 320 || w > 2560)
  )
    fail('--widths takes up to 6 widths from 320 to 2560, e.g. 390,768,1440.')
  const motion = String(flags.get('motion') ?? 'both')
  if (!['both', 'full', 'reduce'].includes(motion)) fail('--motion is both, full or reduce.')
  if (paths.length > 10) fail('Screenshot up to 10 pages at a time.')
  for (const p of paths)
    if (!/^\/[^\s]*$/.test(p) || p.startsWith('//'))
      fail(`${p} is not a path on the site. Paths start with /, e.g. /about.`)
  return {
    target: target!,
    paths,
    draft: flags.get('draft') === true,
    widths,
    motions: (motion === 'both' ? ['full', 'reduce'] : [motion]) as Motion[],
    base: typeof flags.get('base') === 'string' ? String(flags.get('base')) : undefined,
    out:
      typeof flags.get('out') === 'string'
        ? String(flags.get('out'))
        : path.join('.designos/screenshots', new Date().toISOString().replace(/[:.]/g, '-')),
  }
}

// The address to open and, for drafts, the Authorization header that signs in as the AI account.
async function connection(o: ReturnType<typeof options>) {
  if (/^https?:\/\//.test(o.target)) {
    if (o.draft) fail('Drafts need live or local, not an address.')
    const url = new URL(o.target)
    return {
      origin: url.origin,
      paths: o.paths.length ? o.paths : [url.pathname + url.search],
      authorization: undefined,
    }
  }
  const paths = o.paths.length ? o.paths : ['/']
  if (o.target === 'live') {
    const { liveAuth, hasLive } = await import('./ai-live.mjs')
    if (!hasLive())
      fail('There is no live connection. Run npm run ai:connect -- live https://your-site.com')
    const { site, headers } = liveAuth()
    return {
      origin: new URL(site).origin,
      paths,
      authorization: o.draft ? headers.Authorization : undefined,
    }
  }
  if (o.target === 'local') {
    const { databaseEnvironments } = await import('./ai-env.mjs')
    const found = databaseEnvironments()
    const origin = new URL(
      o.base ||
        (found.environments as Record<string, Record<string, string>> | undefined)?.local
          ?.NEXT_PUBLIC_SERVER_URL ||
        'http://localhost:3000',
    ).origin
    if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin) && !o.base)
      fail('Give the local site with --base http://localhost:3000.')
    if (!o.draft) return { origin, paths, authorization: undefined }
    const file = process.env.DESIGNOS_AI_CONNECTION_FILE || '.designos/ai-local.json'
    if (!existsSync(file))
      fail('AI access is not configured. Run npm run ai:connect in this website folder.')
    const { email, password } = JSON.parse(readFileSync(file, 'utf8'))
    let response: Response
    try {
      response = await fetch(`${origin}/api/users/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: origin },
        body: JSON.stringify({ email, password }),
        signal: AbortSignal.timeout(30_000),
      })
    } catch {
      return fail(`The local site is not running at ${origin}. Start it with npm run dev.`)
    }
    const token = response.ok ? ((await response.json()) as { token?: string }).token : undefined
    if (!token)
      fail(
        'The local AI account could not sign in. Run npm run ai:connect to repair it (this site’s database must be the one it was made for).',
      )
    return { origin, paths, authorization: `JWT ${token}` }
  }
  return fail(`Choose live, local or an https:// address, not ${o.target}.`)
}

const slug = (p: string) =>
  p
    .replace(/[?#].*$/, '')
    .replace(/^\/|\/$/g, '')
    .replace(/[^A-Za-z0-9-]+/g, '-')
    .slice(0, 60) || 'home'

// Loads everything a visitor would scroll to (lazy images), waits for images and fonts, then
// returns to the top. Not "network idle": prefetching and analytics can keep a page busy.
// In-page code is a string: tsx would otherwise add helpers the page does not have.
const settleScript = `(async () => {
  const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const step = Math.max(200, Math.floor(window.innerHeight * 0.8))
  for (let y = 0; y < document.documentElement.scrollHeight && y < 40000; y += step) {
    window.scrollTo(0, y)
    await pause(40)
  }
  window.scrollTo(0, 0)
  const images = [...document.images].filter((image) => !image.complete)
  await Promise.race([
    Promise.all(images.map((image) => new Promise((resolve) => {
      image.addEventListener('load', resolve, { once: true })
      image.addEventListener('error', resolve, { once: true })
    }))),
    pause(10000),
  ])
  await Promise.race([document.fonts ? document.fonts.ready : null, pause(5000)])
  // Let entrance transitions finish (with reduced motion there should be none).
  await pause(600)
})()`
const settle = (page: Page) => page.evaluate(settleScript)
const measureScript = `({
  height: document.documentElement.scrollHeight,
  sideways: document.documentElement.scrollWidth > window.innerWidth + 1,
})`

async function main() {
  const o = options(process.argv.slice(2))
  const site = await connection(o)
  mkdirSync(o.out, { recursive: true })
  // Playwright's own Chromium, else the Chrome or Edge already on this computer.
  let browser: Browser | undefined
  for (const channel of [undefined, 'chrome', 'msedge']) {
    browser = await chromium.launch({ channel }).catch(() => undefined)
    if (browser) break
  }
  if (!browser)
    return fail(
      'No browser for screenshots. Install Chrome or Edge, or run: npx playwright install chromium',
    )
  const results: PageResult[] = []
  try {
    for (const p of site.paths) {
      const result: PageResult = {
        path: p,
        url: '',
        status: null,
        title: '',
        h1: '',
        shots: [],
        consoleErrors: [],
        failedRequests: [],
      }
      for (const motion of o.motions) {
        const context = await browser.newContext({
          reducedMotion: motion === 'reduce' ? 'reduce' : 'no-preference',
        })
        // The sign-in goes to this site only.
        if (site.authorization)
          await context.route('**/*', (route) => {
            const request = route.request()
            if (new URL(request.url()).origin !== site.origin) return route.continue()
            return route.continue({
              headers: { ...request.headers(), authorization: site.authorization! },
            })
          })
        const page = await context.newPage()
        // Draft screenshots show the page as visitors will see it: without the draft-preview bar
        // and the edit bar that signed-in people get.
        if (o.draft)
          await page.addInitScript(`addEventListener('DOMContentLoaded', () => {
            const style = document.createElement('style')
            style.textContent = '[data-preview-bar], .dos-edit-bar { display: none !important }'
            document.head.append(style)
          })`)
        page.on('console', (message) => {
          if (message.type() === 'error' && result.consoleErrors.length < 20)
            result.consoleErrors.push(
              `${message.text().slice(0, 300)}${message.location().url ? ` (${message.location().url.slice(0, 200)})` : ''}`,
            )
        })
        page.on('requestfailed', (request) => {
          // Prefetches cut short by the next navigation are not failures.
          if (request.failure()?.errorText === 'net::ERR_ABORTED') return
          if (result.failedRequests.length < 20)
            result.failedRequests.push(
              `${request.failure()?.errorText ?? 'failed'} ${request.url().slice(0, 200)}`,
            )
        })
        page.on('response', (response) => {
          if (response.status() >= 400 && result.failedRequests.length < 20)
            result.failedRequests.push(`${response.status()} ${response.url().slice(0, 200)}`)
        })
        // Drafts: the first visit in each browser turns on draft mode (a cookie), then the
        // workspace preview address is reused.
        let opened = ''
        for (const width of o.widths) {
          await page.setViewportSize({ width, height: 900 })
          const address = !o.draft
            ? `${site.origin}${p}`
            : opened || `${site.origin}/api/preview?path=${encodeURIComponent(p)}`
          const response = await page.goto(address, { waitUntil: 'load', timeout: 60_000 })
          result.url = page.url()
          result.status = response?.status() ?? null
          if (o.draft && !new URL(result.url).pathname.startsWith('/workspace-preview'))
            fail(
              `The draft of ${p} could not be opened (${result.status}): the AI connection may not be valid any more.`,
            )
          if (o.draft) opened = result.url
          await settle(page)
          result.title = await page.title()
          result.h1 = (
            (await page
              .locator('h1')
              .first()
              .textContent({ timeout: 1000 })
              .catch(() => '')) || ''
          )
            .replace(/\s+/g, ' ')
            .trim()
          const base = path.join(
            o.out,
            `${slug(p)}-${width}${motion === 'reduce' ? '-reduced' : ''}`,
          )
          await page.screenshot({ path: `${base}.png`, fullPage: true })
          await page.screenshot({ path: `${base}-first.jpg`, type: 'jpeg', quality: 70 })
          const { height, sideways } = (await page.evaluate(measureScript)) as {
            height: number
            sideways: boolean
          }
          result.shots.push({
            width,
            motion,
            file: `${base}.png`.split(path.sep).join('/'),
            firstScreen: `${base}-first.jpg`.split(path.sep).join('/'),
            height,
            scrollsSideways: sideways,
          })
        }
        await context.close()
      }
      results.push(result)
    }
  } finally {
    await browser.close()
  }
  return { out: o.out.split(path.sep).join('/'), pages: results }
}

main().then(
  (summary) => {
    console.log(JSON.stringify(summary, null, 2))
  },
  (error) => {
    console.error(
      error instanceof Refusal
        ? error.message
        : `Screenshots failed: ${error instanceof Error ? error.message.split('\n')[0] : String(error)}`,
    )
    process.exitCode = 1
  },
)
