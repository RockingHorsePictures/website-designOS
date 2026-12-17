import { contrastChecks } from '../../design-system/contrast'
import { darkTokenDefaults, tokenDefaults, type TokenName } from '../../design-system/tokens'

export type PageTheme = {
  light?: Partial<Record<TokenName, string>>
  dark?: Partial<Record<TokenName, string>>
}

// The theme colours a page declares as --color-* custom properties (src/design-system/tokens.ts,
// themeCSS): on :root for light, and for dark under prefers-color-scheme: dark or
// [data-color-mode=dark]. Null when the page declares none (it is not a Design OS page).
export function pageTheme(css: string): PageTheme | null {
  const theme: PageTheme = {}
  const rule = /([^{};]*)\{([^{}]*--color-[^{}]*)\}/g
  for (const match of css.matchAll(rule)) {
    const [, selector, body] = match
    if (!/:root/.test(selector)) continue
    const colours: Partial<Record<TokenName, string>> = {}
    for (const [, name, value] of body.matchAll(/--color-([a-z]+)\s*:\s*(#[0-9a-fA-F]{6})\b/g))
      colours[name as TokenName] = value.toLowerCase()
    if (!Object.keys(colours).length) continue
    // The at-rules this rule sits in: the text since the last closed block.
    const enclosing = css.slice(0, match.index).split('}').pop() || ''
    const mode =
      /\[data-color-mode=["']?dark/.test(selector) ||
      /prefers-color-scheme\s*:\s*dark/.test(enclosing)
        ? 'dark'
        : 'light'
    theme[mode] = { ...theme[mode], ...colours }
  }
  return theme.light || theme.dark ? theme : null
}

// The colour pairs the site's sections use that fall short of WCAG AA, in each colour mode.
export function themeContrastProblems(theme: PageTheme) {
  return (['light', 'dark'] as const).flatMap((mode) =>
    theme[mode]
      ? contrastChecks(theme[mode]!, mode === 'light' ? tokenDefaults : darkTokenDefaults)
          .filter((check) => !check.pass)
          .map(
            (check) =>
              `Theme colours${mode === 'dark' ? ' (dark mode)' : ''}: ${check.use} has contrast ${check.ratio.toFixed(1)}:1 (${check.foreground} on ${check.background}), below the ${check.min}:1 WCAG AA needs.`,
          )
      : [],
  )
}
