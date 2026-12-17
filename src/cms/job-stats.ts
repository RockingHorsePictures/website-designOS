import type { SanitizedConfig } from 'payload'

// Payload adds the job scheduler's state (the `payload-jobs-stats` global: when each scheduled task
// last ran) while it builds the config, readable and changeable by anyone who can use the admin.
// Moving a last run far ahead would quietly stop scheduled publishing, backups, health checks and
// retention, and any signed-in person (an AI connection included) could do it over the API. The
// scheduler reads and writes it through the database adapter, which ignores access, so through
// the API administrators may read it and nobody may change it.
export const jobStatsSlug = 'payload-jobs-stats'
export function lockJobStats(config: SanitizedConfig): SanitizedConfig {
  const stats = config.globals.find((global) => global.slug === jobStatsSlug)
  if (stats)
    stats.access = {
      ...stats.access,
      read: ({ req }) => req.user?.role === 'admin',
      readVersions: () => false,
      update: () => false,
    }
  return config
}
