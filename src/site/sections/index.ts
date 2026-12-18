import type { SiteSection } from '../../editor/registry/define-section'

// This site's own sections, part 2: composer fields, renderer and data loader (defineSection), in
// the same order as ./schemas.ts. Renderers run in the composer (browser) and on the public site,
// so they may not import server-only code; loaders read records through the `find` they are given.
export const siteSections: SiteSection[] = []
