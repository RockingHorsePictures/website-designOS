import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Nightly backups (src/lib/backup/run.ts): one row per run, for the site's signed status and the
// fleet. The backups themselves are in a separate store. Additive and idempotent; enum values
// can't be removed, so down leaves 'backupSite' in place.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  // The nightly job's name, in the order Payload lists tasks (payload.config.ts jobs.tasks).
  await db.execute(sql`
  ALTER TYPE "public"."enum_payload_jobs_log_task_slug" ADD VALUE IF NOT EXISTS 'backupSite' BEFORE 'schedulePublish';
  ALTER TYPE "public"."enum_payload_jobs_task_slug" ADD VALUE IF NOT EXISTS 'backupSite' BEFORE 'schedulePublish';
  `)
  await db.execute(sql`
  CREATE TABLE IF NOT EXISTS "designos_backup_runs" (
    "id" serial PRIMARY KEY,
    "started_at" timestamptz NOT NULL DEFAULT now(),
    "finished_at" timestamptz,
    "ok" boolean NOT NULL DEFAULT false,
    "trigger" varchar NOT NULL DEFAULT 'scheduled',
    "file" varchar,
    "bytes" bigint,
    "tables" integer,
    "rows" bigint,
    "media_copied" integer NOT NULL DEFAULT 0,
    "media_left" integer NOT NULL DEFAULT 0,
    "removed" integer NOT NULL DEFAULT 0,
    "error" varchar
  );
  CREATE INDEX IF NOT EXISTS "designos_backup_runs_started_at_idx" ON "designos_backup_runs" ("started_at");
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`DROP TABLE IF EXISTS "designos_backup_runs";`)
}
