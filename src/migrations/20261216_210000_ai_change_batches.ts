import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// 1.0 Phase 4: each AI change records why it was made and the batch (one task) it belongs to, for
// the Changes by AI view (src/lib/ai-live/changes.ts). Additive and idempotent.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  ALTER TABLE "designos_ai_changes" ADD COLUMN IF NOT EXISTS "rationale" varchar;
  ALTER TABLE "designos_ai_changes" ADD COLUMN IF NOT EXISTS "batch_id" varchar;
  CREATE INDEX IF NOT EXISTS "designos_ai_changes_batch_idx" ON "designos_ai_changes" ("batch_id");
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  DROP INDEX IF EXISTS "designos_ai_changes_batch_idx";
  ALTER TABLE "designos_ai_changes" DROP COLUMN IF EXISTS "batch_id";
  ALTER TABLE "designos_ai_changes" DROP COLUMN IF EXISTS "rationale";
  `)
}
