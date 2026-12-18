// Upgrade rehearsal fixture: the site's content, made with the release's own API so it works on
// every release (content transfer arrived in v0.6.0). Two awards, and a page with every section
// whose defaults are valid plus the Awards section, in English and French, published to Live.
import nextEnv from '@next/env'

nextEnv.loadEnvConfig(process.cwd())
const { getPayload } = await import('payload')
const { default: config } = await import('../payload.config')
const registry = await import('../src/editor/registry/schema')
const { changePublication } = await import('../src/lib/releases')
const payload = await getPayload({ config })
type Section = { type: string; props: Record<string, unknown> }
try {
  const awardIds: number[] = []
  for (const [title, french, year] of [
    ['Agency of the year', 'Agence de l’année', 2025],
    ['Design award', 'Prix du design', 2026],
  ] as const) {
    const award = await payload.create({
      collection: 'awards' as never,
      data: { title, year } as never,
      overrideAccess: true,
    })
    await payload.update({
      collection: 'awards' as never,
      id: award.id,
      locale: 'fr' as never,
      data: { title: french } as never,
      overrideAccess: true,
    })
    awardIds.push(Number(award.id))
  }

  const meta = registry.sectionMeta as Record<string, { defaults: Record<string, unknown> }>
  const valid = (content: Section[]) =>
    registry.compositionSchema.safeParse({ root: { props: {} }, content }).success
  // Each section's defaults, with its heading (where it has one) in the page's language.
  const page = (language: string, awards: string) => {
    const content: Section[] = []
    const left: string[] = []
    for (const type of registry.sectionTypes as string[]) {
      const props: Record<string, unknown> =
        type === 'Awards' ? { heading: awards, awardIds } : { ...meta[type].defaults }
      if (type !== 'Awards' && typeof props.heading === 'string')
        props.heading = `${type} (${language})`
      const section = { type, props: { id: `rehearsal-${type.toLowerCase()}`, ...props } }
      if (valid([section])) content.push(section)
      else left.push(type)
    }
    return { composition: { root: { props: {} }, content }, left }
  }
  const english = page('English', 'Awards')
  const french = page('Français', 'Prix')
  if (!english.composition.content.some((s) => s.type === 'Awards'))
    throw new Error('The Awards section is not valid in this release’s registry.')
  const created = await payload.create({
    collection: 'pages',
    data: {
      title: 'Rehearsal',
      slug: 'rehearsal',
      summary: 'The upgrade rehearsal’s page: every section, and the site’s own Awards section.',
      composition: english.composition,
    } as never,
    overrideAccess: true,
  })
  await payload.update({
    collection: 'pages',
    id: created.id,
    locale: 'fr' as never,
    data: {
      title: 'Répétition',
      summary: 'La page de la répétition : chaque section, et la section Prix du site.',
      composition: french.composition,
    } as never,
    overrideAccess: true,
  })

  // Saved to Preview, then published to Live, so the update meets a release in this format.
  const people = await payload.find({
    collection: 'users',
    where: { role: { equals: 'admin' } },
    limit: 1,
    overrideAccess: true,
  })
  const admin = people.docs[0]
  if (!admin) throw new Error('Seed an administrator first.')
  const id = (value: unknown) =>
    value && typeof value === 'object' ? Number((value as { id: number }).id) : (value as number)
  const state = async () =>
    (await payload.findGlobal({ slug: 'publication' as never, depth: 0 })) as Record<
      string,
      unknown
    >
  await changePublication(
    payload,
    admin as never,
    'preview',
    id((await state()).previewRelease) ?? null,
  )
  await changePublication(payload, admin as never, 'publish', id((await state()).previewRelease))
  console.log(
    `Fixture content: awards ${awardIds.join(', ')}; page ${created.id} with ${english.composition.content.length} sections` +
      (english.left.length
        ? ` (defaults not valid alone, left out: ${english.left.join(', ')})`
        : '') +
      `; Live release ${id((await state()).liveRelease)}.`,
  )
} finally {
  await payload.destroy()
}
process.exit(0)
