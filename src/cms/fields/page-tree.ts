import type { Field, PayloadRequest, Where } from 'payload'
import { maxPageDepth, pagePaths, type PageRow } from '../../lib/page-paths'

// Nested pages (src/lib/page-paths.ts): a page may sit under another, and its address follows.
// Every page's slug and parent, read once per request (latest saved versions, as the workspace
// shows them; a record being saved supplies its own). Releases record paths from what they capture instead (src/lib/releases.ts).
export async function workspacePageRows(req: PayloadRequest): Promise<PageRow[]> {
  const context = req.context as { designosPageRows?: Promise<PageRow[]> }
  context.designosPageRows ??= req.payload
    .find({
      collection: 'pages',
      pagination: false,
      depth: 0,
      draft: true,
      overrideAccess: true,
      select: { slug: true, parent: true, _status: true },
      // Its own request: the flag stops these reads working out paths themselves, and must not
      // stick to the caller's request (Payload merges `context` into the request it is given).
      context: { designosPageRowsLoading: true },
    })
    .then((result) => result.docs as PageRow[])
  return context.designosPageRows
}

export const parentField: Field = {
  name: 'parent',
  label: 'Parent page',
  type: 'relationship',
  relationTo: 'pages',
  index: true,
  admin: {
    position: 'sidebar',
    // Pick an existing page; new pages start from Overview → New page.
    allowCreate: false,
    description:
      'Put this page under another: its address becomes the parent’s address followed by its own (/about/team). Moving it keeps old links working.',
  },
  // Not itself, the home page or a template.
  filterOptions: ({ id }): Where => ({
    and: [
      ...(id ? [{ id: { not_equals: id } } as Where] : []),
      { slug: { not_equals: 'home' } },
      { isTemplate: { not_equals: true } },
    ],
  }),
  // Runs on the server (Payload builds form state there), so it can read other pages.
  validate: (async (
    value: unknown,
    { req, id, data }: { req: PayloadRequest; id?: string | number; data: unknown },
  ) => {
    if (value == null || value === '') return true
    const parentID = String(typeof value === 'object' ? (value as { id: unknown }).id : value)
    if ((data as { slug?: string })?.slug === 'home')
      return 'The home page can’t sit under another page.'
    if (id !== undefined && parentID === String(id)) return 'A page can’t sit under itself.'
    // Walk up from the chosen parent: never back to this page, never too deep.
    const rows = new Map((await workspacePageRows(req)).map((r) => [String(r.id), r]))
    let at: string | null = parentID
    let depth = 1
    while (at) {
      if (id !== undefined && at === String(id))
        return 'A page can’t sit under one of its own pages.'
      const row = rows.get(at)
      if (!row) break
      if (row.slug === 'home')
        return 'Pages can’t sit under the home page; they’re already at the top.'
      at =
        row.parent == null
          ? null
          : String(typeof row.parent === 'object' ? (row.parent as { id: unknown }).id : row.parent)
      depth++
    }
    return depth <= maxPageDepth ? true : `Pages can be nested at most ${maxPageDepth} deep.`
  }) as never,
}

// The page's full path (`about/team`), worked out when read; never stored.
export const pathField: Field = {
  name: 'path',
  type: 'text',
  virtual: true,
  admin: { hidden: true },
  hooks: {
    afterRead: [
      async ({ data, req, value }) => {
        if ((req.context as { designosPageRowsLoading?: boolean }).designosPageRowsLoading)
          return value
        if (!data?.id) return value
        const rows = await workspacePageRows(req)
        const stored = rows.find((r) => String(r.id) === String(data.id))
        // This read's own slug and parent win (a draft or version being shown); a read that
        // selected neither uses the latest ones.
        const own = {
          id: data.id,
          slug: 'slug' in data ? data.slug : stored?.slug,
          parent: 'parent' in data ? data.parent : stored?.parent,
        }
        return pagePaths([...rows.filter((r) => r !== stored), own]).get(String(data.id))
      },
    ],
  },
}
