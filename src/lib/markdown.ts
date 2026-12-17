// A deliberately small, safe text format for editor-written copy:
//   blank line = new paragraph · "## " subheading · "- " or "1. " list · "> " quote
//   **bold** · *italic* · [label](/path or https://…) (inline rules: parseInline)
// It renders React elements only (never raw HTML), and unsafe link targets render as plain text.
export type Block =
  | { kind: 'p' | 'h' | 'h2' | 'quote'; text: string }
  | { kind: 'ul' | 'ol'; items: string[] }

export function parseBlocks(source: string): Block[] {
  const blocks: Block[] = []
  for (const chunk of source.replace(/\r\n?/g, '\n').split(/\n{2,}/)) {
    const lines = chunk.split('\n').filter((l) => l.trim())
    if (!lines.length) continue
    if (lines.every((l) => /^\s*[-*]\s+/.test(l)))
      blocks.push({ kind: 'ul', items: lines.map((l) => l.replace(/^\s*[-*]\s+/, '')) })
    else if (lines.every((l) => /^\s*\d+[.)]\s+/.test(l)))
      blocks.push({ kind: 'ol', items: lines.map((l) => l.replace(/^\s*\d+[.)]\s+/, '')) })
    else if (lines.length === 1 && /^###\s+/.test(lines[0]))
      blocks.push({ kind: 'h2', text: lines[0].replace(/^###\s+/, '') })
    else if (lines.length === 1 && /^##?\s+/.test(lines[0]))
      blocks.push({ kind: 'h', text: lines[0].replace(/^##?\s+/, '') })
    else if (lines.every((l) => /^>\s?/.test(l)))
      blocks.push({ kind: 'quote', text: lines.map((l) => l.replace(/^>\s?/, '')).join('\n') })
    else blocks.push({ kind: 'p', text: lines.join('\n') })
  }
  return blocks
}

// Inline formatting, as one list of pieces that the renderer (Inline in
// src/components/sections/Markdown.tsx), plain text and link audits all share.
//   **bold** and *italic* or _italic_: the marks must hug the text (`2 * 3 * 4` is not italic),
//   and underscores inside a word or address (snake_case, /a_b_c) are not italic.
//   [label](address): the address may contain balanced brackets (…/Foo_(bar)) and be followed
//   by a quoted title, which is ignored. The label may itself be formatted.
//   A backslash keeps the next mark as it is (\*not italic\*). A line break inside a
//   paragraph is kept.
export type InlinePiece =
  | { kind: 'text'; text: string }
  | { kind: 'strong' | 'em'; children: InlinePiece[] }
  | { kind: 'link'; href: string; children: InlinePiece[] }
  | { kind: 'break' }

const destination = String.raw`((?:[^()\s]|\([^()\s]*\))+)`
const inlinePattern = new RegExp(
  [
    String.raw`\\([\\*_\[\]()#>+\-.!` + '`' + String.raw`])`,
    String.raw`\[([^\]]+)\]\(` + destination + String.raw`(?:\s+"[^"]*")?\)`,
    String.raw`\*\*(?!\s)(.+?)(?<!\s)\*\*`,
    String.raw`\*(?![\s*])(.+?)(?<![\s\\])\*`,
    String.raw`(?<![\p{L}\p{N}_])_(?![\s_])(.+?)(?<![\s\\])_(?![\p{L}\p{N}_])`,
    String.raw`\n`,
  ].join('|'),
  'gu',
)

export function parseInline(text: string, depth = 0): InlinePiece[] {
  if (depth > 4) return [{ kind: 'text', text }]
  const pieces: InlinePiece[] = []
  const add = (piece: InlinePiece) => {
    const last = pieces[pieces.length - 1]
    if (piece.kind === 'text' && last?.kind === 'text') last.text += piece.text
    else if (piece.kind !== 'text' || piece.text) pieces.push(piece)
  }
  let at = 0
  for (const m of text.matchAll(inlinePattern)) {
    add({ kind: 'text', text: text.slice(at, m.index) })
    const [, escaped, label, href, strong, star, underscore] = m
    if (escaped !== undefined) add({ kind: 'text', text: escaped })
    else if (label !== undefined)
      add({ kind: 'link', href, children: parseInline(label, depth + 1) })
    else if (strong !== undefined) add({ kind: 'strong', children: parseInline(strong, depth + 1) })
    else if (star !== undefined || underscore !== undefined)
      add({ kind: 'em', children: parseInline(star ?? underscore, depth + 1) })
    else add({ kind: 'break' })
    at = m.index + m[0].length
  }
  add({ kind: 'text', text: text.slice(at) })
  return pieces
}

const textOf = (pieces: InlinePiece[]): string =>
  pieces
    .map((piece) =>
      piece.kind === 'text' ? piece.text : piece.kind === 'break' ? '\n' : textOf(piece.children),
    )
    .join('')

// Plain text for metadata, structured data, llms.txt and audits.
export function plainText(source: string) {
  return parseBlocks(source || '')
    .map((b) => ('items' in b ? b.items : [b.text]).map((t) => textOf(parseInline(t))).join('; '))
    .join('\n\n')
    .trim()
}

// Every link written in the text, with its label as plain text.
export function markdownLinks(source: string): { label: string; href: string }[] {
  const links: { label: string; href: string }[] = []
  const visit = (pieces: InlinePiece[]) => {
    for (const piece of pieces) {
      if (piece.kind === 'link') links.push({ label: textOf(piece.children), href: piece.href })
      if ('children' in piece) visit(piece.children)
    }
  }
  for (const block of parseBlocks(source || ''))
    for (const text of 'items' in block ? block.items : [block.text]) visit(parseInline(text))
  return links
}
