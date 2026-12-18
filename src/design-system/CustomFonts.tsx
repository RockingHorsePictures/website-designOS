import { preload } from 'react-dom'
import { fontCSS, fontPreloads, type TypographyValues } from './typography'

// The theme's fonts: @font-face rules for the families it uses, and a preload for the first file
// each role needs (src/design-system/typography.ts).
export function CustomFonts({ theme }: { theme: TypographyValues }) {
  for (const font of fontPreloads(theme))
    preload(font.href, { as: 'font', type: font.type, crossOrigin: 'anonymous' })
  const css = fontCSS(theme)
  return css ? <style>{css}</style> : null
}
