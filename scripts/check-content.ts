// Checks that stored content still fits this code's section schemas: every page and reusable
// block composition (latest drafts, in every enabled language) and the current Live and Preview
// releases. Read-only. Code-preview builds run it on their copy of the live database, so an update
// pull request whose code would not read a site's content fails its Preview; CI runs it on seeded
// content.
import nextEnv from '@next/env'

nextEnv.loadEnvConfig(process.cwd())
const { getPayload } = await import('payload')
const { default: config } = await import('../payload.config')
const { diagnoseComposition } = await import('../src/editor/registry/diagnose')
const { enabledLocales } = await import('../src/lib/locales')
const { releaseID } = await import('../src/lib/releases')
const { readReleaseSnapshot } = await import('../src/lib/release-format')

type Doc = { id: number | string; title?: unknown; name?: unknown; composition?: unknown }
const payload = await getPayload({ config })
const problems: string[] = []
let checked = 0
const name = (doc: Doc) => String(doc.title || doc.name || `#${doc.id}`)
const check = (where: string, collection: 'pages' | 'blocks', doc: Doc) => {
  checked++
  const result = diagnoseComposition(doc.composition, collection)
  if (result.state !== 'invalid') return
  const details = [
    ...result.structure,
    ...result.sections.map(
      (s) =>
        `section ${s.index + 1} (${s.label}${s.heading ? ` “${s.heading}”` : ''}): ${s.problems.join(' ')}`,
    ),
  ]
  problems.push(
    `${where} ${collection === 'pages' ? 'page' : 'block'} “${name(doc)}” (#${doc.id}): ${details.join('; ')}`,
  )
}
try {
  const settings = await payload.findGlobal({ slug: 'site-settings', depth: 0 })
  for (const locale of enabledLocales(settings)) {
    const seen = new Set<string>()
    for (const collection of ['pages', 'blocks'] as const) {
      const { docs } = await payload.find({
        collection,
        draft: true,
        locale: locale as never,
        fallbackLocale: false as never,
        pagination: false,
        depth: 0,
      })
      for (const doc of docs as unknown as Doc[]) {
        // Untranslated documents have no composition of their own in this language.
        if (doc.composition === null || doc.composition === undefined) continue
        const key = `${collection}:${doc.id}:${JSON.stringify(doc.composition)}`
        if (seen.has(key)) continue
        seen.add(key)
        check(`Workspace (${locale})`, collection, doc)
      }
    }
  }
  const state = await payload.findGlobal({ slug: 'publication', depth: 0 })
  for (const [label, value] of [
    ['Live', state.liveRelease],
    ['Preview', state.previewRelease],
  ] as const) {
    const id = releaseID(value)
    if (!id) continue
    const release = await payload.findByID({ collection: 'site-releases', id, depth: 0 })
    const notes: string[] = []
    const readable = readReleaseSnapshot(release, { log: (note) => notes.push(note) })
    if (!readable) {
      problems.push(
        `${label} release #${id} (format ${release.formatVersion}) can't be read by this code.`,
      )
      continue
    }
    for (const note of notes) console.log(note)
    const snapshot = readable as unknown as {
      collections?: Record<string, Doc[]>
      translations?: Record<string, { collections?: Record<string, Doc[]> }>
    }
    const bodies = [
      ['', snapshot],
      ...Object.entries(snapshot.translations || {}).map(([l, b]) => [` (${l})`, b] as const),
    ] as const
    for (const [suffix, body] of bodies)
      for (const collection of ['pages', 'blocks'] as const)
        for (const doc of body?.collections?.[collection] || [])
          check(`${label} release${suffix}`, collection, doc)
  }
} finally {
  await payload.destroy?.()
}
if (problems.length) {
  console.error(
    `\n${problems.length} problem(s) with stored content: this code would not show it as saved.\n${problems.map((p) => `  - ${p}`).join('\n')}\nIf this is an update, don't merge it yet: ask Claude Code to "make the update read this site's content" (a section version upcaster), or repair the sections in the composer first.\n`,
  )
  process.exit(1)
}
console.log(`Content check: ${checked} stored compositions fit this code's sections.`)
process.exit(0)
