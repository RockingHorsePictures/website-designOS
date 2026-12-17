import type { CSSProperties } from 'react'
import builtinFonts from './builtin-fonts.json'
import { validMetrics, type FallbackMetrics } from '../lib/font-fallback'

// Stable IDs are stored in the CMS. Only this trusted registry can supply CSS font stacks.
// Each bundled family is followed by its metric-matched fallback (builtin-fonts.json), which
// keeps text the same size while the webfont loads.
export const fontCatalog = {
  'system-sans': { label: 'System sans serif', family: 'system-ui, sans-serif' },
  'system-serif': { label: 'System serif', family: 'Georgia, "Times New Roman", serif' },
  'system-mono': { label: 'System monospace', family: 'ui-monospace, "Courier New", monospace' },
  inter: {
    label: 'Inter',
    family: '"Inter Variable", "Inter Variable Fallback", system-ui, sans-serif',
  },
  'source-sans-3': {
    label: 'Source Sans 3',
    family: '"Source Sans 3 Variable", "Source Sans 3 Variable Fallback", system-ui, sans-serif',
  },
  lora: { label: 'Lora', family: '"Lora Variable", "Lora Variable Fallback", Georgia, serif' },
}
type BuiltinFont = (typeof builtinFonts)[keyof typeof builtinFonts]
const builtin = (value: unknown): BuiltinFont | null =>
  typeof value === 'string' && Object.hasOwn(builtinFonts, value)
    ? builtinFonts[value as keyof typeof builtinFonts]
    : null
// The bundled files are copied to public/_fonts by scripts/copy-fonts.mjs.
const builtinFile = (font: BuiltinFont, file: string) => `/_fonts/${font.directory}/${file}`
export const fontOptions = [
  ...Object.entries(fontCatalog).map(([value, font]) => ({
    value,
    label: font.label,
  })),
  { value: 'custom', label: 'Custom uploaded font' },
]
export const weightOptions = [
  { value: '100', label: 'Thin — 100' },
  { value: '200', label: 'Extra light — 200' },
  { value: '300', label: 'Light — 300' },
  { value: '400', label: 'Regular — 400' },
  { value: '500', label: 'Medium — 500' },
  { value: '600', label: 'Semibold — 600' },
  { value: '700', label: 'Bold — 700' },
  { value: '800', label: 'Extra bold — 800' },
  { value: '900', label: 'Black — 900' },
]
export const typographyDefaults = {
  bodyFont: 'system-sans',
  headingFont: 'system-sans',
  bodyWeight: '400',
  headingWeight: '700',
  emphasisWeight: '700',
} as const
export type TypographyValues = Partial<
  Record<keyof typeof typographyDefaults | 'bodyFontFiles' | 'headingFontFiles', unknown>
>
type FontFile = {
  id: number
  filename: string
  url?: unknown
  metrics?: unknown
  weightFrom: number
  weightTo?: number | null
  style: 'normal' | 'italic'
}
export function fontFiles(value: unknown): FontFile[] {
  if (!Array.isArray(value)) return []
  return value.filter(
    (f): f is FontFile =>
      f &&
      typeof f === 'object' &&
      Number.isInteger(f.id) &&
      typeof f.filename === 'string' &&
      /\.(woff2|woff)$/i.test(f.filename) &&
      Number.isInteger(f.weightFrom) &&
      f.weightFrom >= 100 &&
      f.weightFrom <= 900 &&
      (f.weightTo == null ||
        (Number.isInteger(f.weightTo) && f.weightTo >= f.weightFrom && f.weightTo <= 900)) &&
      (f.style === 'normal' || f.style === 'italic'),
  )
}
// A font file's address: the one its release pins (src/lib/release-cache.ts), or Payload's file
// route in the workspace. Only addresses of those two shapes are used; anything else in a record
// is ignored, so CMS text never becomes raw CSS.
const pinnedFont = /^\/api\/(release-files\/\d+\/fonts|fonts\/file)\/[A-Za-z0-9%._~!$&*+,;=:@-]+$/
function fontURL(font: FontFile) {
  if (typeof font.url === 'string' && pinnedFont.test(font.url) && !font.url.includes("'"))
    return font.url
  return `/api/fonts/file/${encodeURIComponent(font.filename).replace(/'/g, '%27')}`
}

const fallbackFace = (family: string, m: FallbackMetrics) =>
  `@font-face{font-family:"${family} Fallback";src:local("${m.font}");size-adjust:${m.sizeAdjust}%;ascent-override:${m.ascent}%;descent-override:${m.descent}%;line-gap-override:${m.lineGap}%;}`

// The roles that use a bundled family, each family once.
function builtinFamilies(values: TypographyValues) {
  return [...new Set([builtin(values.bodyFont), builtin(values.headingFont)])].filter(
    (font): font is BuiltinFont => Boolean(font),
  )
}

// @font-face rules for the families the theme uses, and only those: the bundled families chosen
// for body or headings, and uploaded files, each with a metric-matched fallback.
export function fontCSS(values: TypographyValues): string {
  const bundled = builtinFamilies(values).flatMap((font) => [
    ...font.faces.map(
      (face) =>
        `@font-face{font-family:"${font.family}";font-style:${face.style};font-display:swap;font-weight:${face.weight};src:url("${builtinFile(font, face.file)}") format("woff2");unicode-range:${face.unicodeRange};}`,
    ),
    fallbackFace(font.family, font.fallback as FallbackMetrics),
  ])
  const uploaded = (['body', 'heading'] as const).flatMap((role) => {
    if (values[`${role}Font`] !== 'custom') return []
    const files = fontFiles(values[`${role}FontFiles`])
    const metrics = (files.find((f) => f.style === 'normal') ?? files[0])?.metrics
    return [
      ...files.map(
        (font) =>
          `@font-face{font-family:"DesignOS-${role}";src:url("${fontURL(font)}");font-weight:${font.weightFrom} ${font.weightTo ?? font.weightFrom};font-style:${font.style};font-display:swap;}`,
      ),
      ...(validMetrics(metrics) ? [fallbackFace(`DesignOS-${role}`, metrics)] : []),
    ]
  })
  return [...bundled, ...uploaded].join('\n')
}

// The files to preload: for each role, the upright face that text will use first (the Latin
// file of a bundled family, or the uploaded file covering the role's weight).
export function fontPreloads(values: TypographyValues): { href: string; type: string }[] {
  const weight = (value: unknown, fallback: string) => Number(value) || Number(fallback)
  const hrefs = (['body', 'heading'] as const).map((role) => {
    const font = values[`${role}Font`]
    const bundled = builtin(font)
    if (bundled) return builtinFile(bundled, bundled.preload)
    if (font !== 'custom') return null
    const files = fontFiles(values[`${role}FontFiles`]).filter((f) => f.style === 'normal')
    const wanted = weight(values[`${role}Weight`], typographyDefaults[`${role}Weight`])
    const file =
      files.find((f) => f.weightFrom <= wanted && wanted <= (f.weightTo ?? f.weightFrom)) ??
      files[0]
    return file ? fontURL(file) : null
  })
  return [...new Set(hrefs)]
    .filter((href): href is string => Boolean(href))
    .map((href) => ({ href, type: /\.woff$/i.test(href) ? 'font/woff' : 'font/woff2' }))
}
export function typographyStyle(values: TypographyValues = {}): CSSProperties {
  const family = (value: unknown, fallback: keyof typeof fontCatalog) =>
    typeof value === 'string' && Object.hasOwn(fontCatalog, value)
      ? fontCatalog[value as keyof typeof fontCatalog].family
      : fontCatalog[fallback].family
  const weight = (value: unknown, fallback: string) =>
    weightOptions.some((w) => w.value === value) ? value : fallback
  return {
    '--font-body':
      values.bodyFont === 'custom' && fontFiles(values.bodyFontFiles).length
        ? '"DesignOS-body", "DesignOS-body Fallback", system-ui, sans-serif'
        : family(values.bodyFont, typographyDefaults.bodyFont),
    '--font-heading':
      values.headingFont === 'custom' && fontFiles(values.headingFontFiles).length
        ? '"DesignOS-heading", "DesignOS-heading Fallback", system-ui, sans-serif'
        : family(values.headingFont, typographyDefaults.headingFont),
    '--weight-body': weight(values.bodyWeight, typographyDefaults.bodyWeight),
    '--weight-heading': weight(values.headingWeight, typographyDefaults.headingWeight),
    '--weight-emphasis': weight(values.emphasisWeight, typographyDefaults.emphasisWeight),
  } as CSSProperties
}
