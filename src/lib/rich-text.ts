import { contentCollections, type ContentCollection } from './urls'

// Rich text (Lexical) as stored in releases: related documents are kept by ID.
export type LexicalNode = {
  type: string
  children?: LexicalNode[]
  relationTo?: string
  value?: unknown
  fields?: {
    linkType?: string
    url?: string
    newTab?: boolean
    doc?: { relationTo?: string; value?: unknown } | null
    alt?: string
  }
}
type Target = { collection: ContentCollection; id: string }
export const idOf = (value: unknown) =>
  value && typeof value === 'object' ? (value as { id?: unknown }).id : value
export const key = (collection: string, id: unknown) => `${collection}:${String(id)}`
export const isContent = (value: unknown): value is ContentCollection =>
  contentCollections.includes(value as ContentCollection)

// The uploads and internal targets a document refers to.
export function references(root: LexicalNode) {
  const media = new Set<string>()
  const targets = new Map<string, Target>()
  const visit = (node: LexicalNode) => {
    if (node.type === 'upload' && node.relationTo === 'media' && idOf(node.value) != null)
      media.add(String(idOf(node.value)))
    const linked =
      node.type === 'link' && node.fields?.linkType === 'internal'
        ? { collection: node.fields.doc?.relationTo, id: idOf(node.fields.doc?.value) }
        : node.type === 'relationship'
          ? { collection: node.relationTo, id: idOf(node.value) }
          : null
    if (linked && isContent(linked.collection) && linked.id != null)
      targets.set(key(linked.collection, linked.id), {
        collection: linked.collection,
        id: String(linked.id),
      })
    node.children?.forEach(visit)
  }
  visit(root)
  return { media, targets }
}
