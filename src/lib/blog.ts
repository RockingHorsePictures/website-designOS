// Pure choices behind the blog's post pages (src/components/site/Blog.tsx): which posts sit
// either side of one, and which to suggest after it. Used by the site and the tests.
type Dated = { id: number; date?: string | null; publishedAt?: string | null; createdAt: string }
type Filed = Dated & { categories?: (number | { id: number } | null)[] | null }

export const postDate = (p: Dated) => p.date || p.publishedAt || p.createdAt
const idOf = (value: unknown) =>
  value && typeof value === 'object' ? (value as { id: unknown }).id : value
// Newest first; the higher ID first on the same date, so the order never wobbles.
export const byNewest = (a: Dated, b: Dated) =>
  postDate(b) > postDate(a) ? 1 : postDate(b) < postDate(a) ? -1 : b.id - a.id

// The posts either side of one in the blog's listing order, named by date: `newer` is the
// neighbour published later, wherever the listing puts it (it may be in custom or title order).
export function neighbours<T extends Dated>(posts: T[], id: number) {
  const at = posts.findIndex((p) => p.id === id)
  if (at < 0) return { newer: null, older: null }
  const before = posts[at - 1] ?? null
  const after = posts[at + 1] ?? null
  const flipped =
    (before && postDate(before) < postDate(posts[at])) ||
    (after && postDate(after) > postDate(posts[at]))
  return flipped ? { newer: after, older: before } : { newer: before, older: after }
}

// Up to `count` other posts sharing a category with this one, newest first.
export function sameCategory<T extends Filed>(posts: T[], post: Filed, count = 3) {
  const categories = new Set((post.categories ?? []).map(idOf))
  if (!categories.size) return []
  return posts
    .filter((p) => p.id !== post.id && p.categories?.some((c) => categories.has(idOf(c))))
    .sort(byNewest)
    .slice(0, count)
}
