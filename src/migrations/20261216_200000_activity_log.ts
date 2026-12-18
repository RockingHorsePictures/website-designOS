import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// 1.0 Phase 4: the activity log (src/lib/activity.ts) — every change a person makes to content and
// settings, with readable before and after values. Additive and idempotent.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  CREATE TABLE IF NOT EXISTS "designos_activity" (
    "id" serial PRIMARY KEY,
    "at" timestamptz NOT NULL DEFAULT now(),
    "actor" varchar NOT NULL,
    "actor_role" varchar,
    "action" varchar NOT NULL,
    "collection" varchar,
    "global" varchar,
    "doc_id" varchar,
    "title" varchar,
    "locale" varchar,
    "changes" jsonb NOT NULL DEFAULT '[]'
  );
  CREATE INDEX IF NOT EXISTS "designos_activity_at_idx" ON "designos_activity" ("at");
  CREATE INDEX IF NOT EXISTS "designos_activity_record_idx"
    ON "designos_activity" ("collection", "doc_id");
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  DROP TABLE IF EXISTS "designos_activity";
  `)
}
