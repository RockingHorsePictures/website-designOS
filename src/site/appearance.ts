import type { AppearanceLists } from '../lib/appearance'

// This site's appearance options for every section: tones and spacing editors choose from in the
// composer. A list given here replaces Design OS's (src/lib/appearance.ts); style each value as
// `.tone-<value>` or `.spacing-<value>` in ./styles.css, using the theme's tokens so contrast
// holds. Removing a value later is safe: sections that used it render as the default.
export const siteAppearance: Partial<AppearanceLists> = {}
