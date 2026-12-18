import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Security fix (1.0 Phase 1): before this release any signed-in user could give their own account
// an API key. API keys now belong only to the live AI connection; this removes any key held by
// another account. Data only, idempotent, and nothing else about the accounts changes.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  UPDATE "users"
     SET "enable_a_p_i_key" = false, "api_key" = NULL, "api_key_index" = NULL
   WHERE NOT ("role" = 'ai' AND "ai_connection" IS NOT DISTINCT FROM 'live')
     AND ("api_key_index" IS NOT NULL OR "api_key" IS NOT NULL OR "enable_a_p_i_key" IS TRUE);
  `)
}

// Removed keys are not restored: they were never meant to exist.
export async function down(_: MigrateDownArgs): Promise<void> {}
