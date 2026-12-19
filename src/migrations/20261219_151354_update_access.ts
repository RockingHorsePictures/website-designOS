import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Updates installed from Overview (src/lib/site-updates.ts): two audit log kinds, and the table
// holding the site's sealed GitHub key and the last install it started, outside the CMS so it is
// never read through Payload's API. Additive and idempotent.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TYPE "public"."enum_audit_log_action" ADD VALUE IF NOT EXISTS 'update-key';
  ALTER TYPE "public"."enum_audit_log_action" ADD VALUE IF NOT EXISTS 'update-installed';
  CREATE TABLE IF NOT EXISTS designos_update_access (
    id integer PRIMARY KEY CHECK (id = 1),
    sealed varchar NOT NULL,
    saved_by varchar(100),
    saved_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz,
    install_tag varchar(64),
    install_at timestamptz,
    install_by varchar(100)
  );`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP TABLE IF EXISTS designos_update_access;
   ALTER TABLE "audit_log" ALTER COLUMN "action" SET DATA TYPE text;
  DROP TYPE "public"."enum_audit_log_action";
  CREATE TYPE "public"."enum_audit_log_action" AS ENUM('sign-in', 'sign-in-refused', 'second-step', 'second-step-refused', 'two-factor-reset', 'recovery-codes', 'account-created', 'role-changed', 'password-changed', 'preview', 'publish', 'unpublish', 'approved', 'locked', 'unlocked', 'unlock-requested', 'import', 'demo-removed', 'deleted', 'exported', 'session-ended', 'ai-connected', 'ai-connection-refused', 'ai-disconnected', 'ai-renewed', 'ai-editing', 'signed-out-everywhere', 'find-replace');
  ALTER TABLE "audit_log" ALTER COLUMN "action" SET DATA TYPE "public"."enum_audit_log_action" USING "action"::"public"."enum_audit_log_action";`)
}
