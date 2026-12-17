import { redirect, notFound } from 'next/navigation'
import { publicFact } from '@/lib/public-facts'
import { cms, currentUser } from '@/lib/cms'
import { PageComposer } from '@/editor/PageComposer'
import { CompositionRepair } from '@/editor/CompositionRepair'
import { diagnoseComposition, readComposition } from '@/editor/registry/diagnose'
import { compositionMedia, emptyComposition, type AnySection } from '@/editor/registry/schema'
import type { EditorData } from '@/editor/registry/config'
import { postSummary } from '@/components/site/Sections'
import { publicForm } from '@/lib/form-definitions'
import { loadSiteSections } from '@/lib/site-sections'
import { defaultLocale, enabledLocales, isLocale } from '@/lib/locales'
import { canLock, canUnlock } from '@/lib/lock-rights'
import { canEdit } from '@/lib/roles'
import { sectionPrefix, type Policies } from '@/cms/protection'

export const metadata = { title: 'Page composer', robots: { index: false, follow: false } }
// The visual composer for a page or a reusable block, in one language at a time.
export default async function Editor({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ collection?: string; locale?: string }>
}) {
  const user = await currentUser()
  const id = Number((await params).id)
  const query = await searchParams
  // Signed out: sign in, then come back to this composer (not Overview).
  if (!user) {
    const here = `/editor/${Number.isSafeInteger(id) ? id : ''}${query.collection === 'blocks' ? '?collection=blocks' : ''}`
    redirect(`/admin/login?redirect=${encodeURIComponent(here)}`)
  }
  const payload = await cms()
  const collection = query.collection === 'blocks' ? 'blocks' : 'pages'
  if (!Number.isSafeInteger(id)) notFound()
  // Reviewers approve on the record's edit screen and check the page in Preview; they don't
  // compose (src/lib/roles.ts).
  if (!canEdit(user)) redirect(`/admin/collections/${collection}/${id}`)
  const settings = await payload.findGlobal({
    slug: 'site-settings',
    user,
    overrideAccess: false,
    depth: 0,
  })
  const languages = enabledLocales(settings as { languages?: unknown })
  const locale =
    isLocale(query.locale) && languages.includes(query.locale) ? query.locale : defaultLocale
  const localized = { locale, fallbackLocale: defaultLocale } as const
  const doc = (await payload
    .findByID({
      collection,
      id,
      draft: collection === 'pages',
      user,
      overrideAccess: false,
      ...localized,
    } as never)
    .catch(() => null)) as {
    title: string
    composition?: unknown
    languageEdits?: Partial<Record<string, string>> | null
    updatedAt: string
    protection?: Policies
  } | null
  if (!doc) notFound()
  const read = { user, overrideAccess: false, depth: 0, pagination: false, ...localized } as const
  const [projects, services, team, clients, facts, posts, categories, forms, blocks] =
    await Promise.all([
      payload.find({
        collection: 'case-studies',
        draft: true,
        sort: '-publishedAt',
        select: { title: true, slug: true, summary: true, featured: true },
        ...read,
      }),
      payload.find({
        collection: 'services',
        draft: true,
        sort: '_order',
        select: { title: true, slug: true, summary: true },
        ...read,
      }),
      payload.find({
        collection: 'team-members',
        sort: '_order',
        where: { active: { equals: true } },
        select: { name: true, role: true, bio: true, portrait: true },
        ...read,
      }),
      payload.find({
        collection: 'clients',
        sort: 'name',
        select: { name: true, website: true, logo: true },
        ...read,
      }),
      payload.find({
        collection: 'approved-facts',
        where: { verification: { equals: 'verified' } },
        select: { statement: true, verification: true, citable: true, publicSource: true },
        ...read,
      }),
      payload.find({ collection: 'posts', draft: true, sort: '-publishedAt', ...read }),
      payload.find({ collection: 'categories', sort: '_order', ...read }),
      payload.find({ collection: 'forms', sort: 'title', ...read }),
      payload.find({ collection: 'blocks', sort: 'title', ...read }),
    ])
  // The images this page and what it shows already use; the picker loads the rest of the library
  // on demand (src/editor/MediaPicker.tsx), so there is no cap on its size.
  const used = new Set<number>([
    ...compositionMedia(readComposition(doc.composition, collection).composition),
    ...blocks.docs.flatMap((b) =>
      compositionMedia(readComposition(b.composition, 'blocks').composition),
    ),
    ...team.docs.flatMap((p) => (typeof p.portrait?.image === 'number' ? [p.portrait.image] : [])),
    ...clients.docs.flatMap((c) => (typeof c.logo === 'number' ? [c.logo] : [])),
    ...posts.docs.flatMap((p) => {
      const image = postSummary(p as never).image
      return typeof image === 'number' ? [image] : []
    }),
  ])
  const media = used.size
    ? await payload.find({
        collection: 'media',
        where: { id: { in: [...used] } },
        // Payload builds `url` from `filename`: without it, url is null and the canvas shows no image.
        select: {
          filename: true,
          url: true,
          alt: true,
          caption: true,
          decorative: true,
          width: true,
          height: true,
          focalX: true,
          focalY: true,
        },
        ...read,
      })
    : { docs: [] }
  const data: EditorData = {
    projects: projects.docs,
    services: services.docs,
    team: team.docs.map((p) => ({
      ...p,
      portrait: typeof p.portrait?.image === 'number' ? p.portrait.image : null,
    })),
    clients: clients.docs.map((c) => ({ ...c, logo: typeof c.logo === 'number' ? c.logo : null })),
    media: media.docs,
    // Those that can be cited carry their public source, for Citation and Sources sections.
    facts: facts.docs.map((f) => ({
      id: f.id,
      statement: f.statement,
      source: publicFact(f as unknown as Record<string, unknown>)?.source ?? null,
    })),
    contact: { email: settings.email, phone: settings.phone, address: settings.address },
    posts: posts.docs.map((p) => postSummary(p as never)),
    categories: categories.docs.map((c) => ({ id: c.id, title: c.title })),
    forms: forms.docs.map((f) => ({ ...publicForm(f as never), title: f.title })),
    blocks: blocks.docs
      .filter((b) => b.id !== id || collection !== 'blocks')
      .map((b) => {
        // The sections the site shows for this block (any it can't show are left out).
        return {
          id: b.id,
          title: b.title,
          content: readComposition(b.composition, 'blocks').composition.content as AnySection[],
        }
      }),
    locale,
    // Every site section's data, from the workspace: it feeds their fields and previews.
    site: await loadSiteSections(null, {
      find: (options) => payload.find({ ...read, draft: true, ...options } as never) as never,
      findGlobal: (options) =>
        payload.findGlobal({
          ...localized,
          ...options,
          user,
          overrideAccess: false,
        } as never) as never,
      locale,
      editing: true,
    }),
  }
  // An invalid composition never opens as empty (Save would wipe the page): it is repaired first.
  const found = diagnoseComposition(doc.composition, collection)
  if (found.state === 'invalid')
    return (
      <CompositionRepair
        id={id}
        collection={collection}
        locale={locale}
        title={doc.title}
        updatedAt={doc.updatedAt}
        stored={doc.composition}
        back={`/admin/collections/${collection}/${id}${locale !== defaultLocale ? `?locale=${locale}` : ''}`}
      />
    )
  // Locked sections, and whether this person may lock and unlock them (src/editor/composer-locks).
  const policies = doc.protection || {}
  const lockable = payload.collections[collection].config.fields.some(
    (field) => 'name' in field && field.name === 'protection',
  )
  const locks = Object.fromEntries(
    Object.entries(policies)
      .filter(([key, policy]) => key.startsWith(sectionPrefix) && policy?.state === 'locked')
      .map(([key, policy]) => [key.slice(sectionPrefix.length), { by: policy.by, at: policy.at }]),
  )
  const whole = policies.composition?.state === 'locked' ? policies.composition : null
  return (
    <PageComposer
      locks={locks}
      allLocked={whole ? { by: whole.by, at: whole.at } : null}
      canLock={lockable && canLock(user)}
      canUnlock={lockable && (await canUnlock(payload, user))}
      id={id}
      collection={collection}
      locale={locale}
      languages={languages}
      languageEdits={doc.languageEdits}
      title={doc.title}
      initial={found.state === 'valid' ? found.composition : emptyComposition}
      updatedAt={doc.updatedAt}
      data={data}
      theme={await payload.findGlobal({ slug: 'theme' })}
    />
  )
}
