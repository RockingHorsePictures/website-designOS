import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// 1.0 Phase 1: AI bridge writes may carry a requestId, so a retried request is never applied
// twice. Additive and idempotent.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  ALTER TABLE "designos_ai_changes" ADD COLUMN IF NOT EXISTS "request_id" varchar;
  CREATE UNIQUE INDEX IF NOT EXISTS "designos_ai_changes_request_id_idx"
    ON "designos_ai_changes" ("actor", "request_id") WHERE "request_id" IS NOT NULL;
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  DROP INDEX IF EXISTS "designos_ai_changes_request_id_idx";
  ALTER TABLE "designos_ai_changes" DROP COLUMN IF EXISTS "request_id";
  `)
}
