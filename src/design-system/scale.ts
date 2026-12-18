// The design's measured tokens: type scale, spacing, radius, shadow, and motion durations and
// easings. Values live in code (Design OS's neutral defaults here, the site's own in
// src/site/tokens.ts); editors never type them. Each becomes a CSS custom property on :root:
// --text-md, --space-4, --radius-md, --shadow-md, --duration-normal, --ease-standard.
export const scaleDefaults = {
  text: {
    xs: '0.75rem',
    sm: '0.875rem',
    md: '1rem',
    lg: '1.25rem',
    xl: '1.5rem',
    '2xl': '2rem',
    '3xl': 'clamp(2rem, 1.5rem + 2vw, 2.75rem)',
    '4xl': 'clamp(2.5rem, 1.75rem + 3.5vw, 4rem)',
  },
  space: {
    '1': '0.25rem',
    '2': '0.5rem',
    '3': '0.75rem',
    '4': '1rem',
    '5': '1.5rem',
    '6': '2rem',
    '7': '3rem',
    '8': '4rem',
    '9': '6rem',
  },
  radius: { none: '0', sm: '2px', md: '6px', lg: '12px', full: '9999px' },
  shadow: {
    none: 'none',
    sm: '0 1px 2px rgb(0 0 0 / 0.08)',
    md: '0 4px 12px rgb(0 0 0 / 0.1)',
    lg: '0 12px 32px rgb(0 0 0 / 0.14)',
  },
  duration: { fast: '120ms', normal: '240ms', slow: '700ms' },
  ease: {
    standard: 'cubic-bezier(0.2, 0, 0, 1)',
    enter: 'cubic-bezier(0.2, 0.7, 0.2, 1)',
    exit: 'cubic-bezier(0.3, 0, 1, 1)',
  },
}
export type ScaleGroup = keyof typeof scaleDefaults
// A site may change any value, or add steps (a `5xl`, a `space-10`), group by group.
export type ScaleOverrides = { [G in ScaleGroup]?: Record<string, string> }

// Names become part of a custom property; values must be plain CSS values (no way out of the
// declaration or the stylesheet).
const stepName = /^[a-z0-9][a-z0-9-]{0,23}$/
const safeValue = /^[^;{}<>\\]{1,120}$/
export function checkScale(overrides: ScaleOverrides, where = 'src/site/tokens.ts') {
  for (const [group, steps] of Object.entries(overrides)) {
    if (!Object.hasOwn(scaleDefaults, group))
      throw new Error(
        `${where}: "${group}" is not a token group (${Object.keys(scaleDefaults).join(', ')}).`,
      )
    for (const [name, value] of Object.entries(steps ?? {})) {
      if (!stepName.test(name))
        throw new Error(`${where}: ${group} step "${name}" needs a short lower-case name.`)
      if (typeof value !== 'string' || !safeValue.test(value))
        throw new Error(`${where}: ${group}.${name} needs a plain CSS value.`)
    }
  }
}

// Design OS's values with the site's changes, group by group.
export function scaleTokens(overrides: ScaleOverrides = {}) {
  checkScale(overrides)
  return Object.fromEntries(
    (Object.keys(scaleDefaults) as ScaleGroup[]).map((group) => [
      group,
      { ...scaleDefaults[group], ...overrides[group] },
    ]),
  ) as unknown as Record<ScaleGroup, Record<string, string>>
}

// The declarations, as `--text-md:1rem;…` (no spaces, so pages can be searched for a value).
export function scaleDeclarations(overrides: ScaleOverrides = {}) {
  return Object.entries(scaleTokens(overrides))
    .flatMap(([group, steps]) =>
      Object.entries(steps).map(([name, value]) => `--${group}-${name}:${value}`),
    )
    .join(';')
}
