// How to size a local system font so text set in it while a webfont loads takes the same room
// as the webfont, so the page does not shift when the webfont arrives (the technique and figures
// next/font uses: https://developer.chrome.com/blog/font-fallbacks/). Stored with each uploaded
// font and generated for the built-in families (scripts/generate-fonts.ts).
export type FallbackMetrics = {
  font: 'Arial' | 'Times New Roman'
  // Percentages for size-adjust, ascent-override, descent-override and line-gap-override.
  sizeAdjust: number
  ascent: number
  descent: number
  lineGap: number
}

// Whether stored metrics are safe to write into CSS: the font name from the list and percentages
// in a sensible range. Records and release snapshots are checked again when pages use them.
export function validMetrics(value: unknown): value is FallbackMetrics {
  if (!value || typeof value !== 'object') return false
  const m = value as Record<string, unknown>
  const inRange = (n: unknown, max: number) =>
    typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= max
  return (
    (m.font === 'Arial' || m.font === 'Times New Roman') &&
    inRange(m.sizeAdjust, 400) &&
    m.sizeAdjust !== 0 &&
    inRange(m.ascent, 400) &&
    inRange(m.descent, 400) &&
    inRange(m.lineGap, 400)
  )
}
