import type { SiteCollection } from '../lib/site-registry'

// This site's own CMS collections (for example `awards`). Pure configuration: the CMS
// configuration and CLI tools load it. Set `release: true` for records the public site shows, so
// they are frozen into each site release. After adding or changing one, run
// `npm run generate:types` and `npx payload migrate:create <name>`.
export const siteCollections: SiteCollection[] = []
