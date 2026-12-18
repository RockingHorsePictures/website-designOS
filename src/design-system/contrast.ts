import { tokenDefaults, validColor, type TokenName } from './tokens'

// What each colour is for, shown in Theme → Colours.
export const tokenInfo: Record<TokenName, { label: string; description: string }> = {
  canvas: { label: 'Background', description: 'The page background.' },
  surface: { label: 'Panels', description: 'Cards, boxes and alternate sections.' },
  text: { label: 'Text', description: 'Body text and headings.' },
  muted: { label: 'Secondary text', description: 'Captions, dates and small print.' },
  accent: { label: 'Accent', description: 'Links, buttons and the keyboard focus outline.' },
  highlight: { label: 'Highlight', description: 'Subtle tints: tags, selected items.' },
  border: { label: 'Lines', description: 'Borders of form fields and cards, dividers.' },
  inverse: {
    label: 'Text on accent',
    description: 'Text on buttons and other accent-coloured areas.',
  },
}

// WCAG 2.2 relative luminance and contrast ratio (1 to 21).
function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
export function contrastRatio(a: string, b: string) {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (light + 0.05) / (dark + 0.05)
}

// The pairs the site's sections use: text needs 4.5:1 (WCAG AA), form-field borders 3:1.
export const contrastPairs: { fg: TokenName; bg: TokenName; use: string; min: number }[] = [
  { fg: 'text', bg: 'canvas', use: 'Text on the background', min: 4.5 },
  { fg: 'text', bg: 'surface', use: 'Text on panels', min: 4.5 },
  { fg: 'muted', bg: 'canvas', use: 'Secondary text on the background', min: 4.5 },
  { fg: 'muted', bg: 'surface', use: 'Secondary text on panels', min: 4.5 },
  { fg: 'accent', bg: 'canvas', use: 'Links on the background', min: 4.5 },
  { fg: 'accent', bg: 'surface', use: 'Links on panels', min: 4.5 },
  { fg: 'inverse', bg: 'accent', use: 'Button text', min: 4.5 },
  { fg: 'text', bg: 'highlight', use: 'Text on highlights', min: 4.5 },
  { fg: 'border', bg: 'canvas', use: 'Form field borders', min: 3 },
  { fg: 'border', bg: 'surface', use: 'Form field borders on panels', min: 3 },
]

export function contrastChecks(
  values: Partial<Record<TokenName, unknown>>,
  fallback: Record<TokenName, string> = tokenDefaults,
) {
  const colour = (name: TokenName) => {
    const value = values[name]
    return validColor(value) ? value : fallback[name]
  }
  return contrastPairs.map((pair) => {
    const fg = colour(pair.fg)
    const bg = colour(pair.bg)
    const ratio = Math.floor(contrastRatio(fg, bg) * 10) / 10
    return { ...pair, foreground: fg, background: bg, ratio, pass: ratio >= pair.min }
  })
}
