import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TYPE "public"."enum_audit_log_action" ADD VALUE 'ai-connected' BEFORE 'signed-out-everywhere';
  ALTER TYPE "public"."enum_audit_log_action" ADD VALUE 'ai-connection-refused' BEFORE 'signed-out-everywhere';
  ALTER TYPE "public"."enum_audit_log_action" ADD VALUE 'ai-disconnected' BEFORE 'signed-out-everywhere';
  ALTER TYPE "public"."enum_audit_log_action" ADD VALUE 'ai-editing' BEFORE 'signed-out-everywhere';
  ALTER TABLE "audit_log" ADD COLUMN "alert" boolean;
  CREATE INDEX "audit_log_alert_idx" ON "audit_log" USING btree ("alert");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "audit_log" ALTER COLUMN "action" SET DATA TYPE text;
  DROP TYPE "public"."enum_audit_log_action";
  CREATE TYPE "public"."enum_audit_log_action" AS ENUM('sign-in', 'sign-in-refused', 'second-step', 'second-step-refused', 'two-factor-reset', 'recovery-codes', 'account-created', 'role-changed', 'password-changed', 'preview', 'publish', 'unpublish', 'approved', 'locked', 'unlocked', 'import', 'demo-removed', 'deleted', 'session-ended', 'signed-out-everywhere');
  ALTER TABLE "audit_log" ALTER COLUMN "action" SET DATA TYPE "public"."enum_audit_log_action" USING "action"::"public"."enum_audit_log_action";
  DROP INDEX "audit_log_alert_idx";
  ALTER TABLE "audit_log" DROP COLUMN "alert";`)
}
