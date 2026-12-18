import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// 1.0 Phase 1: an AI connection request records where it came from (IP address and browser or
// tool), so the administrator approving it can check it is their own. Additive and idempotent.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  ALTER TABLE "designos_ai_connect" ADD COLUMN IF NOT EXISTS "ip" varchar;
  ALTER TABLE "designos_ai_connect" ADD COLUMN IF NOT EXISTS "user_agent" varchar;
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  ALTER TABLE "designos_ai_connect" DROP COLUMN IF EXISTS "user_agent";
  ALTER TABLE "designos_ai_connect" DROP COLUMN IF EXISTS "ip";
  `)
}
