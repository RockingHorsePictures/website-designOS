import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// The schema snapshot including the hand-written migrations after 20261217_154628_search_data,
// dated just after that snapshot so a site's own later migrations sort after it. Payload
// diffs a site's next migration against the newest snapshot, and without this one it would add the
// backup job's name again, which fails where 20261218_100000_backup_runs already added it (found by
// the upgrade rehearsal, rehearsal/README.md). The statements only repeat that migration's, so they
// are idempotent; enum values can't be removed, so down leaves them in place.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  ALTER TYPE "public"."enum_payload_jobs_log_task_slug" ADD VALUE IF NOT EXISTS 'backupSite' BEFORE 'schedulePublish';
  ALTER TYPE "public"."enum_payload_jobs_task_slug" ADD VALUE IF NOT EXISTS 'backupSite' BEFORE 'schedulePublish';
  `)
}

export async function down(_: MigrateDownArgs): Promise<void> {}
