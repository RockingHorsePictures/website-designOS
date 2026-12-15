import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// 1.0 Phase 1: who may see /preview. Every site, existing ones included, becomes private: people
// signed in to the admin and anyone with a share link (src/lib/preview-access.ts). Additive.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  DO $$ BEGIN
    CREATE TYPE "public"."enum_publication_preview_access" AS ENUM('private', 'public');
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  ALTER TABLE "publication" ADD COLUMN IF NOT EXISTS "preview_access" "enum_publication_preview_access" DEFAULT 'private' NOT NULL;
  ALTER TABLE "publication" ADD COLUMN IF NOT EXISTS "preview_share_epoch" numeric DEFAULT 0 NOT NULL;`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  ALTER TABLE "publication" DROP COLUMN IF EXISTS "preview_access";
  ALTER TABLE "publication" DROP COLUMN IF EXISTS "preview_share_epoch";
  DROP TYPE IF EXISTS "public"."enum_publication_preview_access";`)
}
