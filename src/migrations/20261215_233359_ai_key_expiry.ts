import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TYPE "public"."enum_audit_log_action" ADD VALUE 'ai-renewed' BEFORE 'ai-editing';
  ALTER TABLE "users" ADD COLUMN "ai_key_expires_at" timestamp(3) with time zone;
  ALTER TABLE "users" ADD COLUMN "ai_key_reminded" boolean;`)
  await keepWorkingKeys(db)
}

// AI connection keys now expire after 90 days (src/lib/ai-live/expiry.ts). A key without an
// expiry counts as expired, so a key that works today gets 90 days from this update.
export async function keepWorkingKeys(db: MigrateUpArgs['db']) {
  await db.execute(sql`
  UPDATE "users" SET "ai_key_expires_at" = now() + interval '90 days', "ai_key_reminded" = false
   WHERE "role" = 'ai' AND "enable_a_p_i_key" = true AND "ai_key_expires_at" IS NULL;`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "audit_log" ALTER COLUMN "action" SET DATA TYPE text;
  DROP TYPE "public"."enum_audit_log_action";
  CREATE TYPE "public"."enum_audit_log_action" AS ENUM('sign-in', 'sign-in-refused', 'second-step', 'second-step-refused', 'two-factor-reset', 'recovery-codes', 'account-created', 'role-changed', 'password-changed', 'preview', 'publish', 'unpublish', 'approved', 'locked', 'unlocked', 'import', 'demo-removed', 'deleted', 'session-ended', 'ai-connected', 'ai-connection-refused', 'ai-disconnected', 'ai-editing', 'signed-out-everywhere');
  ALTER TABLE "audit_log" ALTER COLUMN "action" SET DATA TYPE "public"."enum_audit_log_action" USING "action"::"public"."enum_audit_log_action";
  ALTER TABLE "users" DROP COLUMN "ai_key_expires_at";
  ALTER TABLE "users" DROP COLUMN "ai_key_reminded";`)
}
