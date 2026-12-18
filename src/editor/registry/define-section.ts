import type { Field } from '@puckeditor/core'
import type { ReactNode } from 'react'
import type { z } from 'zod'
import type { SectionContext } from '../../components/sections'
import type { EditorData } from './config'
import type { SiteSectionSchema } from './define'

// A site's own section, part 2 of 2: composer fields, renderer and (optionally) a data loader.
// Spread its schema (part 1) in, so the two always agree:
//
//   // src/site/sections/Awards/index.tsx
//   export const Awards = defineSection({
//     ...awardsSchema,
//     fields: (data) => ({
//       heading: { type: 'text', label: 'Heading' },
//       awardIds: pickRecords('Awards', data.site.Awards),   // your own field helper
//     }),
//     load: async ({ find }) => (await find({ collection: 'awards', sort: '_order' })).docs,
//     render: ({ props, data, ctx }) => <section className="section awards">…</section>,
//   })
//
// The renderer runs in the composer (browser) and on the public site (server), so it may not
// import server-only code. The loader reads through `find`: the published release on the public
// site, the workspace in the composer, always with the reader's own access.
export type SiteFind = (options: {
  collection: string
  where?: Record<string, unknown>
  sort?: string
  limit?: number
  depth?: number
}) => Promise<{ docs: Record<string, unknown>[] }>
export type SiteLoadContext = {
  find: SiteFind
  findGlobal: (options: { slug: string; depth?: number }) => Promise<Record<string, unknown>>
  locale: string
  // True in the composer, where the loaded data also feeds this section's fields.
  editing: boolean
}
// What `fields` receives: the composer's records, plus each site section's loaded data by type.
export type SiteEditorData = EditorData & { site: Record<string, unknown> }
export type SiteSectionParts<P, D> = {
  fields: (data: SiteEditorData) => { [K in keyof P]?: Field<P[K]> }
  render: (args: { props: P; data: D; ctx: SectionContext }) => ReactNode
  // Must return JSON-safe data: the composer sends it to the browser.
  load?: (context: SiteLoadContext) => Promise<D>
}
export type SiteSection = SiteSectionSchema & SiteSectionParts<never, never>

export function defineSection<T extends string, S extends z.ZodRawShape, D = undefined>(
  definition: SiteSectionSchema<T, S> & SiteSectionParts<z.infer<z.ZodObject<S>>, D>,
): SiteSection {
  return definition as unknown as SiteSection
}
