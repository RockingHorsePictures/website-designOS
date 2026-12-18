import type { DataFromCollectionSlug } from 'payload'
import { headers } from 'next/headers'
import { listingOrder, querySort, sortDocs, type OrderedCollection } from '@/lib/ordering'
import { isCachedRender, siteCMS, siteFacts, siteLocale, siteText } from '@/lib/site'
import { citedFactIds } from '@/lib/public-facts'
import { previewUser } from '@/lib/cms'
import {
  SectionView,
  contactAnchor,
  type MediaSummary,
  type PostSummary,
  type SectionData,
} from '@/components/sections'
import { renderTime } from '@/lib/schedule'
import {
  allSections,
  openingOf,
  shownSections,
  compositionMedia,
  type AnySection,
  type Composition,
} from '@/editor/registry/schema'
import { readComposition, type SkippedSection } from '@/editor/registry/diagnose'
import { publicForm, type PublicForm } from '@/lib/form-definitions'
import { loadSiteSections } from '@/lib/site-sections'
import type { SiteSetting } from '@/payload-types'

// Sections a page can't show are left out and reported in the server log, never shown blank.
export function logSkippedSections(where: string, skipped: SkippedSection[]) {
  console.warn(
    `[designos] ${where}: skipped ${skipped.length} section(s) that don't fit their rules: ${skipped
      .map((s) => `#${s.index + 1} ${s.type} (${s.problems.join('; ')})`)
      .join(', ')}. Open it in the composer to repair them.`,
  )
}
const idOf = (value: unknown): number | null =>
  typeof value === 'number'
    ? value
    : value && typeof value === 'object' && 'id' in value
      ? Number((value as { id: number }).id)
      : null
const mediaOf = (value: unknown): MediaSummary | null =>
  value && typeof value === 'object' && 'url' in value ? (value as MediaSummary) : null
export const dateFormatter = (locale: string) => (iso: string) => {
  try {
    return new Intl.DateTimeFormat(locale, { dateStyle: 'long' }).format(new Date(iso))
  } catch {
    return iso.slice(0, 10)
  }
}
export function postSummary(doc: Record<string, unknown>): PostSummary {
  return {
    id: Number(doc.id),
    title: String(doc.title),
    slug: String(doc.slug),
    summary: (doc.summary as string) || null,
    date: ((doc.date || doc.publishedAt || doc.createdAt) as string) || null,
    _order: (doc._order as string) || null,
    featured: Boolean(doc.featured),
    categories: ((doc.categories as unknown[]) || []).map(idOf).filter((v): v is number => !!v),
    image: idOf((doc.heroMedia as { image?: unknown } | null)?.image),
  }
}

// Resolves the records a composition references, from the selected site release (or the
// authenticated workspace), in the request language.
export async function sectionData(
  composition: Composition,
  settings: SiteSetting,
): Promise<SectionData> {
  const payload = await siteCMS()
  const user = await previewUser()
  const locale = await siteLocale()
  const read = { overrideAccess: false, user, draft: Boolean(user), limit: 200 } as const
  // Reusable blocks first: their sections count as part of this page.
  const blockIds = allSections(composition.content)
    .filter((s) => s.type === 'GlobalBlock')
    .map((s) => (s.props as { blockId: number | null }).blockId)
    .filter((v): v is number => !!v)
  const blocks: Record<number, AnySection[]> = {}
  if (blockIds.length) {
    const found = await payload.find({
      collection: 'blocks',
      where: { id: { in: blockIds } },
      depth: 0,
      ...read,
    })
    for (const doc of found.docs) {
      const { composition: block, skipped } = readComposition(doc.composition, 'blocks')
      if (skipped.length) logSkippedSections(`blocks #${doc.id}`, skipped)
      blocks[doc.id] = block.content
    }
  }
  const everything = [
    ...allSections(composition.content),
    ...allSections(Object.values(blocks).flat()),
  ]
  const types = new Set(everything.map((s) => s.type))
  const formIds = everything
    .filter((s) => s.type === 'Form')
    .map((s) => (s.props as { formId: number | null }).formId)
    .filter((v): v is number => !!v)
  // Every list arrives in the site's order (Site Settings → Listing order).
  const listed = async <C extends OrderedCollection>(collection: C, depth: number) => {
    const order = listingOrder(collection, settings)
    const found = await payload.find({
      collection,
      sort: querySort(collection, order),
      depth,
      ...read,
    } as never)
    return {
      docs: sortDocs(
        (found as unknown as { docs: DataFromCollectionSlug<C>[] }).docs,
        collection,
        order,
      ),
    }
  }
  const [projects, services, team, clients, posts, forms, site] = await Promise.all([
    types.has('SelectedProjects') ? listed('case-studies', 0) : null,
    types.has('Services') ? listed('services', 0) : null,
    types.has('Team') ? listed('team-members', 1) : null,
    types.has('Logos') ? listed('clients', 1) : null,
    types.has('Posts') ? listed('posts', 0) : null,
    formIds.length
      ? payload.find({ collection: 'forms', where: { id: { in: formIds } }, depth: 0, ...read })
      : null,
    // The site's own sections on this page, read from the same release (or workspace).
    loadSiteSections(types, {
      find: (options) => payload.find({ ...read, ...options } as never) as never,
      findGlobal: (options) =>
        payload.findGlobal({ ...options, user, overrideAccess: false } as never) as never,
      locale,
      editing: false,
    }),
  ])
  const cited = new Set(citedFactIds(everything))
  const facts = cited.size
    ? Object.fromEntries((await siteFacts()).filter((f) => cited.has(f.id)).map((f) => [f.id, f]))
    : {}
  const { text, t } = await siteText()
  const media: Record<number, MediaSummary> = {}
  const postList = (posts?.docs || []).map((p) => postSummary(p as never))
  const ids = [
    ...compositionMedia({ root: {}, content: everything }),
    ...postList.map((p) => p.image).filter((v): v is number => !!v),
  ]
  if (ids.length) {
    const found = await payload.find({
      collection: 'media',
      where: { id: { in: ids } },
      depth: 0,
      overrideAccess: false,
      user,
      limit: ids.length,
    })
    for (const doc of found.docs) media[doc.id] = doc
  }
  for (const person of team?.docs || []) {
    const m = mediaOf(person.portrait?.image)
    if (m) media[m.id] = m
  }
  for (const client of clients?.docs || []) {
    const m = mediaOf(client.logo)
    if (m) media[m.id] = m
  }
  return {
    media,
    // A signed-in workspace view may show images that are not released yet.
    privateMedia: Boolean(user),
    projects: projects?.docs || [],
    services: services?.docs || [],
    team: (team?.docs || []).map((p) => ({ ...p, portrait: idOf(p.portrait?.image) })),
    clients: (clients?.docs || []).map((c) => ({ ...c, logo: idOf(c.logo) })),
    contact: { email: settings.email, phone: settings.phone, address: settings.address },
    posts: postList,
    forms: Object.fromEntries(
      (forms?.docs || []).map((f) => [f.id, publicForm(f as never, t) as PublicForm]),
    ),
    blocks,
    facts,
    locale,
    text,
    turnstileSiteKey: process.env.TURNSTILE_SITE_KEY || null,
    // Cached Live pages have no nonce (src/lib/csp.ts).
    nonce: isCachedRender() ? null : (await headers()).get('x-nonce'),
    site,
  }
}

export async function Sections({
  composition,
  settings,
  pagePath,
  leadImage = true,
}: {
  composition: Composition
  settings: SiteSetting
  pagePath: string
  // False when the page header above the sections already has the large image.
  leadImage?: boolean
}) {
  const data = await sectionData(composition, settings)
  const hiddenHeader = composition.root.props?.pageHeader === 'hidden'
  const formatDate = dateFormatter(data.locale || 'en')
  // Sections outside their schedule are left out before anything counts positions, so the
  // first section shown is treated as the opening one (src/lib/schedule.ts).
  const now = renderTime()
  const content = shownSections(composition.content, now)
  const contact = contactAnchor(content)
  return (
    <>
      {content.map((section, index) => (
        <SectionView
          key={section.props.id}
          section={section}
          ctx={{
            data,
            pagePath,
            formatDate,
            headingLevel: hiddenHeader && index === 0 && openingOf(section) ? 1 : 2,
            aboveFold: index === 0 && leadImage,
            anchor: index === contact ? 'contact' : undefined,
            now,
          }}
        />
      ))}
    </>
  )
}
