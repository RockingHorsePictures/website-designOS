import type { CSSProperties } from 'react'
import { siteTokens } from '../site/tokens'
import { scaleDeclarations, type ScaleOverrides } from './scale'

// What a site's design sets in code (src/site/tokens.ts): its type scale, spacing, radius, shadow
// and motion (src/design-system/scale.ts), and the colours Theme → Colours starts from.
export type SiteTokens = {
  scale?: ScaleOverrides
  colors?: { light?: Partial<Record<TokenName, string>>; dark?: Partial<Record<TokenName, string>> }
}

// Neutral proof defaults; deliberately not a proposed company palette.
const coreLight = {
  canvas: '#ffffff',
  surface: '#f4f4f4',
  text: '#171717',
  muted: '#595959',
  accent: '#333333',
  highlight: '#eeeeee',
  border: '#888888',
  inverse: '#ffffff',
}
export type TokenName = keyof typeof coreLight
const coreDark: Record<TokenName, string> = {
  canvas: '#121212',
  surface: '#1e1e1e',
  text: '#ededed',
  muted: '#a8a8a8',
  accent: '#d4d4d4',
  highlight: '#2a2a2a',
  border: '#8a8a8a',
  inverse: '#121212',
}
export const validColor = (v: unknown): v is string =>
  typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)
const withSite = (core: Record<TokenName, string>, site?: Partial<Record<TokenName, string>>) => {
  for (const [name, value] of Object.entries(site ?? {}))
    if (!Object.hasOwn(core, name) || !validColor(value))
      throw new Error(`src/site/tokens.ts: colour "${name}" needs a six-digit hex value.`)
  return { ...core, ...site } as Record<TokenName, string>
}
// The colours Theme → Colours starts from, and falls back to: Design OS's, or the site's own.
export const tokenDefaults = withSite(coreLight, siteTokens.colors?.light)
export const darkTokenDefaults = withSite(coreDark, siteTokens.colors?.dark)

// Whether a site offers dark colours (Theme → Colour modes). With them, each visitor's device
// setting chooses, and a switch (ColorModeToggle) can override it for that browser.
export const colorModes = [
  { value: 'light', label: 'Light only' },
  { value: 'light-dark', label: "Light and dark (follows each visitor's device, with a switch)" },
] as const
export type ColorMode = (typeof colorModes)[number]['value']
export const offersDark = (theme: { colorModes?: unknown } | null | undefined) =>
  theme?.colorModes === 'light-dark'

type Colours = Partial<Record<TokenName, unknown>> | null | undefined
const colours = (values: Colours, fallback: Record<TokenName, string>) =>
  Object.fromEntries(
    Object.entries(fallback).map(([name, value]) => [
      name,
      validColor(values?.[name as TokenName]) ? (values![name as TokenName] as string) : value,
    ]),
  ) as Record<TokenName, string>

// The theme as inline style (the composer's preview, share images): light colours and the scale.
export function tokenStyle(values: Colours = {}): CSSProperties {
  return Object.fromEntries([
    ...Object.entries(colours(values, tokenDefaults)).map(([k, v]) => [`--color-${k}`, v]),
    ...scaleDeclarations(siteTokens.scale)
      .split(';')
      .map((declaration) => declaration.split(/:(.*)/s).slice(0, 2)),
  ]) as CSSProperties
}

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
// Built-in controls (scrollbars, form fields) match a light or dark page background.
export const schemeOf = (canvas: string) => (luminance(canvas) < 0.4 ? 'dark' : 'light')

const declarations = (set: Record<TokenName, string>) =>
  [
    ...Object.entries(set).map(([name, value]) => `--color-${name}:${value}`),
    `color-scheme:${schemeOf(set.canvas)}`,
  ].join(';')

// The public site's token stylesheet, in Design OS's first cascade layer so any site style wins:
// colours (light, and dark when the site offers it) and the scale. Dark colours apply when the
// visitor's device prefers dark, unless the switch chose light, and whenever it chose dark.
// Values are validated hex colours and code-checked scale values, so the text is safe to inline.
export function themeCSS(
  theme: (Colours & { colorModes?: unknown; dark?: Colours }) | null | undefined,
) {
  const light = declarations(colours(theme, tokenDefaults))
  let css = `:root{${light};${scaleDeclarations(siteTokens.scale)}}`
  if (offersDark(theme)) {
    const dark = declarations(colours(theme?.dark, darkTokenDefaults))
    css +=
      `@media (prefers-color-scheme:dark){:root:not([data-color-mode=light]){${dark}}}` +
      `:root[data-color-mode=dark]{${dark}}`
  }
  // The layer order is declared again here, in case this arrives before Design OS's stylesheets.
  return `@layer designos.tokens,designos.base;@layer designos.tokens{${css}}`
}

export const previewWidths = [
  { label: 'Mobile', name: 'mobile', width: 390, height: 844 },
  { label: 'Tablet', name: 'tablet', width: 768, height: 1024 },
  { label: 'Desktop', name: 'desktop', width: 1440, height: 900 },
]
