import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Names for batches of AI changes (Changes by AI shows them), and Optimise runs on Overview
// (src/lib/ai/optimise-run.ts): what one run planned to fix, how far it got and what it did.
// Additive and idempotent.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  CREATE TABLE IF NOT EXISTS "designos_ai_batches" (
    "id" varchar PRIMARY KEY,
    "name" varchar NOT NULL,
    "created_at" timestamptz NOT NULL DEFAULT now()
  );
  CREATE TABLE IF NOT EXISTS "designos_optimise_runs" (
    "id" varchar PRIMARY KEY,
    "name" varchar NOT NULL,
    "scope" varchar NOT NULL,
    "status" varchar NOT NULL DEFAULT 'running',
    "paused" varchar,
    "started_by" integer,
    "started_by_name" varchar,
    "started_at" timestamptz NOT NULL DEFAULT now(),
    "updated_at" timestamptz NOT NULL DEFAULT now(),
    "finished_at" timestamptz,
    "lease_until" timestamptz,
    "position" integer NOT NULL DEFAULT 0,
    "max_fixes" integer NOT NULL,
    "fixed" integer NOT NULL DEFAULT 0,
    "tasks" jsonb NOT NULL DEFAULT '[]'::jsonb
  );
  CREATE INDEX IF NOT EXISTS "designos_optimise_runs_status_idx"
    ON "designos_optimise_runs" ("status", "started_at");
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  DROP TABLE IF EXISTS "designos_optimise_runs";
  DROP TABLE IF EXISTS "designos_ai_batches";
  `)
}
