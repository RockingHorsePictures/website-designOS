// Formatting edits for MarkdownField: each takes the text and selection and returns the new ones.
export type Edit = { text: string; start: number; end: number }

// Wraps the selection (or a placeholder) in inline markers, or removes them if already there.
export function wrap(e: Edit, marker: string, placeholder: string): Edit {
  const selected = e.text.slice(e.start, e.end)
  const before = e.text.slice(0, e.start)
  const after = e.text.slice(e.end)
  if (before.endsWith(marker) && after.startsWith(marker))
    return {
      text: before.slice(0, -marker.length) + selected + after.slice(marker.length),
      start: e.start - marker.length,
      end: e.end - marker.length,
    }
  // Marks must sit against the words (src/lib/markdown.ts), so spaces at the edges of the
  // selection (a double-clicked word often includes one) stay outside them.
  const lead = selected.match(/^\s*/)![0]
  const trail = selected.trim() ? selected.match(/\s*$/)![0] : ''
  const inner = selected.trim()
    ? selected.slice(lead.length, selected.length - trail.length)
    : placeholder
  const start = e.start + (selected.trim() ? lead.length : 0) + marker.length
  return {
    text: before + (selected.trim() ? lead : selected) + marker + inner + marker + trail + after,
    start,
    end: start + inner.length,
  }
}

// Turns the selected lines into a block (heading, list, quote), or back into a paragraph. Blocks
// are separated by blank lines, which the site's Markdown needs.
export function block(e: Edit, prefix: (index: number) => string, pattern: RegExp): Edit {
  const lineStart = e.text.lastIndexOf('\n', e.start - 1) + 1
  const next = e.text.indexOf('\n', Math.max(e.end, e.start))
  const lineEnd = next === -1 ? e.text.length : next
  const lines = e.text.slice(lineStart, lineEnd).split('\n')
  const on = lines.every((line) => pattern.test(line))
  const changed = lines
    .map((line, index) =>
      on ? line.replace(pattern, '') : prefix(index) + line.replace(blockPrefix, ''),
    )
    .join('\n')
  let before = e.text.slice(0, lineStart)
  let after = e.text.slice(lineEnd)
  if (!on) {
    if (before && !before.endsWith('\n\n')) before += before.endsWith('\n') ? '\n' : '\n\n'
    if (after && !after.startsWith('\n\n')) after = (after.startsWith('\n') ? '\n' : '\n\n') + after
  }
  return {
    text: before + changed + after,
    start: before.length,
    end: before.length + changed.length,
  }
}
const blockPrefix = /^(#{2,3}\s+|[-*]\s+|\d+[.)]\s+|>\s?)/
