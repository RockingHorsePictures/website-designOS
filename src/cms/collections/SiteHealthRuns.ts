import type { CollectionConfig } from 'payload'

// One row per Site health run (src/lib/health-runs.ts): the scores and alerts the Overview shows
// as history and trends. Written by the server only; nobody reads or writes these through the
// API. Kept about thirteen months.
export const SiteHealthRuns: CollectionConfig = {
  slug: 'site-health-runs',
  admin: { hidden: true },
  access: {
    read: () => false,
    create: () => false,
    update: () => false,
    delete: () => false,
  },
  fields: [
    {
      name: 'trigger',
      type: 'select',
      required: true,
      options: ['scheduled', 'manual'],
    },
    // The workspace check (src/lib/site-audit.ts).
    { name: 'score', type: 'number', required: true },
    { name: 'blockers', type: 'number', required: true },
    { name: 'warnings', type: 'number', required: true },
    { name: 'suggestions', type: 'number', required: true },
    { name: 'records', type: 'number', required: true },
    // The crawl of Live: { score, pages, broken, stopped, origin } or { skipped: reason }.
    { name: 'crawl', type: 'json' },
    // Every alert (src/lib/health-alerts.ts), and how many weren't in the previous run.
    { name: 'alerts', type: 'json', required: true },
    { name: 'newAlerts', type: 'number', required: true },
    // Search Console and Bing data from this run (src/lib/search-run.ts).
    { name: 'search', type: 'json' },
  ],
}
