// What of an Approved Fact the public may see (owner decision, 2026-12-17): only a fact a person
// has verified and marked "Can be cited on the website", with its statement and public source.
// Internal notes, source notes and links between records never leave the admin. Releases carry
// this projection (src/lib/releases.ts), so Live shows what was published.
export type PublicSource = {
  title: string
  publisher: string | null
  url: string | null
  date: string | null
}
export type PublicFact = { id: number; statement: string; source: PublicSource }

const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : null)
const webAddress = /^https:\/\/[^\s]+$/i

export function publicFact(doc: Record<string, unknown>): PublicFact | null {
  if (doc.verification !== 'verified' || doc.citable !== true) return null
  const source = (doc.publicSource ?? {}) as Record<string, unknown>
  const title = text(source.title)
  const statement = text(doc.statement)
  if (!title || !statement) return null
  const url = text(source.url)
  return {
    id: Number(doc.id),
    statement,
    source: {
      title,
      publisher: text(source.publisher),
      url: url && webAddress.test(url) ? url : null,
      date: text(source.date)?.slice(0, 10) ?? null,
    },
  }
}

type SectionLike = { type: string; props: unknown }
// The facts sections show, in reading order and once each: Citation's fact and Sources' list.
export function citedFactIds(sections: SectionLike[]): number[] {
  const ids = sections.flatMap((section) => {
    const props = section.props as { factId?: unknown; items?: { factId?: unknown }[] }
    if (section.type === 'Citation') return [props.factId]
    if (section.type === 'Sources') return (props.items ?? []).map((item) => item.factId)
    return []
  })
  return [...new Set(ids.filter((id): id is number => typeof id === 'number'))]
}

// schema.org `citation`: the works a page cites, as shown on it.
export function citationSchema(fact: PublicFact) {
  const { title, publisher, url, date } = fact.source
  return {
    '@type': 'CreativeWork',
    name: title,
    ...(publisher ? { publisher: { '@type': 'Organization', name: publisher } } : {}),
    ...(url ? { url } : {}),
    ...(date ? { datePublished: date } : {}),
  }
}
