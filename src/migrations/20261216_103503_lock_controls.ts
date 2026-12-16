import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Site Settings → Locks → Who can unlock, and the audit log's "Unlock requested" entries.
export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_site_settings_unlocking" AS ENUM('editors', 'admins');
  CREATE TYPE "public"."enum__site_settings_v_version_unlocking" AS ENUM('editors', 'admins');
  ALTER TYPE "public"."enum_audit_log_action" ADD VALUE 'unlock-requested' BEFORE 'import';
  ALTER TABLE "site_settings" ADD COLUMN "unlocking" "enum_site_settings_unlocking" DEFAULT 'editors';
  ALTER TABLE "_site_settings_v" ADD COLUMN "version_unlocking" "enum__site_settings_v_version_unlocking" DEFAULT 'editors';`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DELETE FROM "audit_log" WHERE "action" = 'unlock-requested';
  ALTER TABLE "audit_log" ALTER COLUMN "action" SET DATA TYPE text;
  DROP TYPE "public"."enum_audit_log_action";
  CREATE TYPE "public"."enum_audit_log_action" AS ENUM('sign-in', 'sign-in-refused', 'second-step', 'second-step-refused', 'two-factor-reset', 'recovery-codes', 'account-created', 'role-changed', 'password-changed', 'preview', 'publish', 'unpublish', 'approved', 'locked', 'unlocked', 'import', 'demo-removed', 'deleted', 'session-ended', 'ai-connected', 'ai-connection-refused', 'ai-disconnected', 'ai-renewed', 'ai-editing', 'signed-out-everywhere');
  ALTER TABLE "audit_log" ALTER COLUMN "action" SET DATA TYPE "public"."enum_audit_log_action" USING "action"::"public"."enum_audit_log_action";
  ALTER TABLE "site_settings" DROP COLUMN "unlocking";
  ALTER TABLE "_site_settings_v" DROP COLUMN "version_unlocking";
  DROP TYPE "public"."enum_site_settings_unlocking";
  DROP TYPE "public"."enum__site_settings_v_version_unlocking";`)
}
