import { create, type Font } from 'fontkit'
import { validMetrics, type FallbackMetrics } from './font-fallback'

export { validMetrics, type FallbackMetrics }

// Average a–z and space widths of the system fonts, as next/font measures them.
const systemFonts = {
  Arial: { averageWidth: 934.5116279069767, unitsPerEm: 2048 },
  'Times New Roman': { averageWidth: 854.3953488372093, unitsPerEm: 2048 },
} as const

// Weighted towards common letters and word lengths (next/font's sample).
const sample = 'aaabcdeeeefghiijklmnnoopqrrssttuvwxyz      '

function averageWidth(font: Font) {
  const glyphs = font.glyphsForString(sample)
  if (!glyphs.flatMap((g) => g.codePoints).every((c) => font.hasGlyphForCodePoint(c))) return null
  return glyphs.reduce((sum, g) => sum + g.advanceWidth, 0) / glyphs.length
}

const percent = (value: number) => Math.round(Math.abs(value) * 10000) / 100

// Fallback figures for a font file, measured on upload (src/cms/hooks/font-metrics.ts) and for
// the built-in families (scripts/generate-fonts.ts). Null when fontkit cannot read the file.
// `serif` chooses the system font to match; without it, a font whose PANOSE says it is a serif is
// matched to Times New Roman and others to Arial.
export function fallbackMetrics(data: Buffer, serif?: boolean): FallbackMetrics | null {
  try {
    const parsed = create(data)
    const font = 'fonts' in parsed ? parsed.fonts[0] : parsed
    if (!font?.unitsPerEm) return null
    const panose = font['OS/2']?.panose
    const isSerif = serif ?? (panose?.[0] === 2 && panose[1] >= 2 && panose[1] <= 10)
    const name = isSerif ? 'Times New Roman' : 'Arial'
    const system = systemFonts[name]
    const width = averageWidth(font)
    const scale = width ? width / font.unitsPerEm / (system.averageWidth / system.unitsPerEm) : 1
    const metrics = {
      font: name,
      sizeAdjust: percent(scale),
      ascent: percent(font.ascent / (font.unitsPerEm * scale)),
      descent: percent(font.descent / (font.unitsPerEm * scale)),
      lineGap: percent(font.lineGap / (font.unitsPerEm * scale)),
    } satisfies FallbackMetrics
    return validMetrics(metrics) ? metrics : null
  } catch {
    return null
  }
}
