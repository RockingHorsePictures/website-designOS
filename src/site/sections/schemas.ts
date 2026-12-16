import type { SiteSectionSchema } from '../../editor/registry/define'

// This site's own sections, part 1: their stored shapes (defineSectionSchema). Keep this file and
// what it imports pure (no React, CSS or server code): the CMS configuration and CLI tools load it.
// Each section listed here is also listed, in the same order, in ./index.ts. Design OS updates
// never change files under src/site. See docs/SECTIONS.md, "A site's own sections".
export const siteSectionSchemas: SiteSectionSchema[] = []
