// Appearance options every section has (tone, spacing, which screens show it), chosen by editors
// from lists defined in code: Design OS's below, or the site's own in src/site/appearance.ts.
// Stored values only need to be safe class names, so a site that later drops an option never
// invalidates saved pages: a value no longer listed simply has no effect. Pure.
export type AppearanceOption = { value: string; label: string }
export type AppearanceLists = { tones: AppearanceOption[]; spacing: AppearanceOption[] }
export type Appearance = { tone?: string; spacing?: string; show?: string }

// Each tone remaps the theme's colours inside the section, so text, links and buttons keep a
// pair that Theme → Colours checks for contrast (src/styles/proof.css).
export const defaultAppearance: AppearanceLists = {
  tones: [
    { value: 'default', label: 'Page background' },
    { value: 'subtle', label: 'Panel background' },
    { value: 'contrast', label: 'Inverted (text colour as background)' },
    { value: 'accent', label: 'Accent background' },
  ],
  spacing: [
    { value: 'default', label: 'Normal' },
    { value: 'compact', label: 'Compact' },
    { value: 'spacious', label: 'Spacious' },
  ],
}
// Which screens show the section: phones are up to 767px wide (phoneQuery).
export const showOptions: AppearanceOption[] = [
  { value: 'all', label: 'All screens' },
  { value: 'small', label: 'Phones only' },
  { value: 'large', label: 'Tablets and larger only' },
]
export const appearanceValue = /^[a-z][a-z0-9-]{0,31}$/

// The site's lists replace Design OS's, list by list. 'default' is always first: it is the
// absence of a choice.
export function appearanceLists(site: Partial<AppearanceLists>): AppearanceLists {
  const withDefault = (list: AppearanceOption[] | undefined, fallback: AppearanceOption[]) => {
    const chosen = (list?.length ? list : fallback).filter((o) => appearanceValue.test(o.value))
    return chosen.some((o) => o.value === 'default')
      ? [
          ...chosen.filter((o) => o.value === 'default'),
          ...chosen.filter((o) => o.value !== 'default'),
        ]
      : [fallback.find((o) => o.value === 'default')!, ...chosen]
  }
  return {
    tones: withDefault(site.tones, defaultAppearance.tones),
    spacing: withDefault(site.spacing, defaultAppearance.spacing),
  }
}

// The wrapper's classes for a section's appearance; values not in the lists are ignored.
export function appearanceClasses(appearance: Appearance | undefined, lists: AppearanceLists) {
  if (!appearance) return []
  const listed = (list: AppearanceOption[], value?: string) =>
    Boolean(value && value !== 'default' && list.some((o) => o.value === value))
  return [
    listed(lists.tones, appearance.tone) && `tone-${appearance.tone}`,
    listed(lists.spacing, appearance.spacing) && `spacing-${appearance.spacing}`,
    (appearance.show === 'small' || appearance.show === 'large') && `show-${appearance.show}`,
  ].filter(Boolean) as string[]
}
