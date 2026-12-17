// Minutes to read a piece of rich text (Lexical JSON): about 220 words a minute, and 500
// characters a minute for scripts written without spaces between words (Chinese, Japanese,
// Korean). Pure: used by posts, the blog index and the feed's neighbours.
const wordsPerMinute = 220
const charactersPerMinute = 500
const unspaced = /[぀-ヿ㐀-䶿一-鿿가-힯豈-﫿]/g

export function plainTextOf(node: unknown): string {
  if (!node || typeof node !== 'object') return ''
  const { text, children, root } = node as { text?: unknown; children?: unknown; root?: unknown }
  if (root) return plainTextOf(root)
  const own = typeof text === 'string' ? text : ''
  const inner = Array.isArray(children) ? children.map(plainTextOf).join(' ') : ''
  return `${own} ${inner}`
}

export function readingMinutes(richText: unknown): number {
  const text = plainTextOf(richText)
  const characters = text.match(unspaced)?.length ?? 0
  const words =
    text.replace(unspaced, ' ').match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu)?.length ?? 0
  if (!words && !characters) return 0
  return Math.max(1, Math.round(words / wordsPerMinute + characters / charactersPerMinute))
}
