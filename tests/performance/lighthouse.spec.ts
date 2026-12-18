import { execFileSync, spawnSync } from 'node:child_process'
import { get } from 'node:https'
import { get as getPlain } from 'node:http'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { chromium, expect, test } from '@playwright/test'
import sharp from 'sharp'
import { contractFixture } from '../../src/editor/registry/fixture'
import { login } from '../e2e/auth'
import { publishWorkspace } from '../e2e/helpers'

// Performance budgets on Live, measured by Lighthouse (pinned, as in the performance-auditor agent)
// on a phone with its standard simulated slow network, on a production build. Each page is
// measured three times and the middle result counts. The theme uses two web fonts for the run,
// so that font preloading is measured too.
//
// The budgets (docs/ROADMAP_1.0.md, Phase 10; JavaScript set by the owner, 2026-12-17):
const budget = {
  lcp: 2500, // Largest Contentful Paint, ms
  cls: 0.1, // Cumulative Layout Shift
  tbt: 200, // Total Blocking Time, ms
  script: 185_000, // all JavaScript a page downloads, compressed bytes
  siteScript: 40_000, // the part beyond React and Next.js (the build's root files)
}
const lighthouse = 'lighthouse@13.9.0'
const runs = 3

// The build's framework files: React, the Next.js runtime and React's streaming runtime.
const manifest = JSON.parse(readFileSync('.next/build-manifest.json', 'utf8')) as {
  rootMainFiles: string[]
  externalBrowserRuntimeFile?: string
}
const framework = new Set(
  [...manifest.rootMainFiles, manifest.externalBrowserRuntimeFile]
    .filter(Boolean)
    .map((file) => `/_next/${file}`),
)

type Audit = { numericValue?: number; details?: { items?: Record<string, unknown>[] } }
type Measure = { lcp: number; cls: number; tbt: number; script: number; siteScript: number }
// A script's size as sent: its compressed body, not counting HTTP headers. (Lighthouse's
// transferSize adds about 350 bytes of headers a file.) Cached, as every page shares most files.
const sizes = new Map<string, Promise<number>>()
const compressedSize = (url: string) => {
  if (!sizes.has(url))
    sizes.set(
      url,
      new Promise((resolve, reject) => {
        const request = (url.startsWith('https:') ? get : getPlain)(
          url,
          { headers: { 'Accept-Encoding': 'br, gzip' } },
          (response) => {
            let total = 0
            response.on('data', (chunk: Buffer) => (total += chunk.length))
            response.on('end', () => resolve(total))
          },
        )
        request.on('error', reject)
      }),
    )
  return sizes.get(url)!
}
// Chrome's flags for Lighthouse: without Chrome's sandbox, as Playwright runs its Chromium. CI's
// Linux runners can refuse the sandbox, and Chrome then exits before Lighthouse can reach it.
const chromeFlags = ['--headless=new', '--no-sandbox']
// When Lighthouse can't start Chrome, it only says it never heard from it: start the same Chrome
// for a few seconds and show what it says.
const explainChrome = () => {
  const started = spawnSync(
    chromium.executablePath(),
    [...chromeFlags, '--remote-debugging-port=0', 'about:blank'],
    { encoding: 'utf8', timeout: 10_000 },
  )
  console.log(
    `Chrome on its own said:\n${`${started.stderr ?? ''}${started.error ?? ''}`.slice(-4000)}`,
  )
}
const middle = (values: number[]) =>
  [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]

test('Live pages stay inside the performance budgets on a phone', async ({ page }) => {
  test.setTimeout(20 * 60_000)
  await login(page)
  const origin = new URL(page.url()).origin
  const headers = { Origin: origin }
  const theme = await (await page.request.get('/api/globals/theme?depth=0')).json()
  const typography = ['bodyFont', 'headingFont', 'bodyFontFiles', 'headingFontFiles']
  const made: string[] = []
  const create = async (collection: string, data: Record<string, unknown>) => {
    const response = await page.request.post(`/api/${collection}`, { headers, data })
    expect(response.ok(), await response.text()).toBe(true)
    const id = (await response.json()).doc.id as number
    made.unshift(`/api/${collection}/${id}`)
    return id
  }
  const uploaded = await page.request.post('/api/media', {
    headers,
    multipart: {
      file: {
        name: 'performance-fixture.jpg',
        mimeType: 'image/jpeg',
        buffer: await sharp({
          create: { width: 2400, height: 1350, channels: 3, background: '#4a6b8a' },
        })
          .jpeg()
          .toBuffer(),
      },
      _payload: JSON.stringify({ alt: 'A sample image' }),
    },
  })
  expect(uploaded.ok(), await uploaded.text()).toBe(true)
  const image = (await uploaded.json()).doc.id as number
  const work = mkdtempSync(path.join(tmpdir(), 'designos-lighthouse-'))
  const stamp = Date.now()
  try {
    const form = await create('forms', {
      title: `Performance form ${stamp}`,
      fields: [{ label: 'Email', name: 'email', type: 'email', required: true, width: 'full' }],
    })
    const block = await create('blocks', {
      title: `Performance block ${stamp}`,
      composition: { root: { props: {} }, content: [] },
    })
    const fact = await create('approved-facts', {
      statement: `A sample fact (${stamp}).`,
      category: 'other',
      sourceNote: 'Internal note',
      verification: 'verified',
      citable: true,
      publicSource: {
        title: 'A sample report',
        publisher: 'A Publisher',
        url: 'https://example.com',
      },
    })
    const fixture = `performance-fixture-${stamp}`
    await create('pages', {
      title: 'Every section',
      slug: fixture,
      summary: 'Every section, for performance budgets.',
      _status: 'published',
      composition: contractFixture({ image, form, block, fact }),
    })
    const saved = await page.request.post('/api/globals/theme', {
      headers,
      data: { bodyFont: 'inter', headingFont: 'lora', bodyFontFiles: [], headingFontFiles: [] },
    })
    expect(saved.ok(), await saved.text()).toBe(true)
    await publishWorkspace(page)

    const report: string[] = []
    const problems: string[] = []
    for (const [name, pagePath] of [
      ['home', '/'],
      ['every section', `/${fixture}`],
      ['service', '/services/demo-service-1'],
      ['post', '/blog/demo-post'],
    ]) {
      // Every font the page loads is preloaded.
      const html = await (await page.request.get(pagePath)).text()
      const preloaded = new Set(
        [...html.matchAll(/<link rel="preload"[^>]*as="font"[^>]*>/g)].map(
          (m) => m[0].match(/href="([^"]+)"/)![1],
        ),
      )
      const measures: Measure[] = []
      for (let run = 0; run < runs; run++) {
        const output = path.join(work, `${run}.json`)
        try {
          execFileSync(
            process.platform === 'win32' ? 'npx.cmd' : 'npx',
            [
              '--yes',
              lighthouse,
              `${origin}${pagePath}`,
              `--chrome-flags=${chromeFlags.join(' ')}`,
              '--only-categories=performance',
              '--output=json',
              `--output-path=${output}`,
              '--quiet',
            ],
            {
              stdio: 'inherit',
              // npx is a .cmd file on Windows, which runs only through the shell. The arguments are
              // fixed, apart from the page address made above.
              shell: process.platform === 'win32',
              timeout: 180_000,
              // Lighthouse starts Playwright's own Chromium (npx playwright install chromium).
              env: { ...process.env, CHROME_PATH: chromium.executablePath() },
            },
          )
        } catch (error) {
          explainChrome()
          throw error
        }
        const audits = JSON.parse(readFileSync(output, 'utf8')).audits as Record<string, Audit>
        const requests = (audits['network-requests'].details?.items ?? []) as {
          url: string
          resourceType?: string
          transferSize?: number
        }[]
        const scripts = requests.filter((r) => r.resourceType === 'Script')
        const sized = await Promise.all(
          scripts.map(async (r) => ({ ...r, size: await compressedSize(r.url) })),
        )
        const bytes = (list: typeof sized) => list.reduce((sum, r) => sum + r.size, 0)
        measures.push({
          lcp: audits['largest-contentful-paint'].numericValue!,
          cls: audits['cumulative-layout-shift'].numericValue!,
          tbt: audits['total-blocking-time'].numericValue!,
          script: bytes(sized),
          siteScript: bytes(sized.filter((r) => !framework.has(new URL(r.url).pathname))),
        })
        if (run === 0) {
          // The largest scripts beyond React and Next, to show where to look.
          const own = sized
            .filter((r) => !framework.has(new URL(r.url).pathname))
            .sort((a, b) => b.size - a.size)
            .slice(0, 6)
            .map((r) => `${Math.round(r.size / 100) / 10} KB ${new URL(r.url).pathname}`)
          report.push(`${name}, largest site scripts:\n  ${own.join('\n  ')}`)
          const fonts = requests
            .filter((r) => r.resourceType === 'Font' && r.url.startsWith(origin))
            .map((r) => new URL(r.url).pathname)
          if (!fonts.length)
            problems.push(`${name}: loads no web font, so preloading wasn't measured`)
          // The upright file of each font is preloaded (src/design-system/CustomFonts.tsx);
          // an italic loads when the page has italic text, as preloading it would cost every page.
          for (const font of fonts.filter((file) => !/italic/i.test(file)))
            if (!preloaded.has(font)) problems.push(`${name}: ${font} isn't preloaded`)
        }
      }
      const result = Object.fromEntries(
        (Object.keys(budget) as (keyof Measure)[]).map((key) => [
          key,
          middle(measures.map((m) => m[key])),
        ]),
      ) as Measure
      report.push(
        `${name}: LCP ${Math.round(result.lcp)} ms, CLS ${result.cls.toFixed(3)}, TBT ${Math.round(result.tbt)} ms, JS ${Math.round(result.script / 1000)} KB (${Math.round(result.siteScript / 1000)} KB beyond React and Next)`,
      )
      for (const key of Object.keys(budget) as (keyof Measure)[])
        if (result[key] > budget[key])
          problems.push(`${name}: ${key} ${result[key]} is over the budget of ${budget[key]}`)
    }
    console.log(report.join('\n'))
    expect(problems).toEqual([])
  } finally {
    rmSync(work, { recursive: true, force: true })
    await page.request.post('/api/globals/theme', {
      headers,
      data: Object.fromEntries(typography.map((key) => [key, theme[key]])),
    })
    for (const record of made) await page.request.delete(record, { headers })
    await publishWorkspace(page)
    await page.request.delete(`/api/media/${image}`, { headers })
  }
})
