import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Payload 3.90–3.96 (security release): users.reset_password_requested_at for forgot-password
// throttling, plus parent-ID indexes on localized tables. Additive and idempotent.

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "reset_password_requested_at" timestamp(3) with time zone;
  CREATE INDEX IF NOT EXISTS "pages_locales_parent_id_idx" ON "pages_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "_pages_v_locales_parent_id_idx" ON "_pages_v_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "posts_locales_parent_id_idx" ON "posts_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "_posts_v_locales_parent_id_idx" ON "_posts_v_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "categories_locales_parent_id_idx" ON "categories_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "blocks_locales_parent_id_idx" ON "blocks_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "_blocks_v_locales_parent_id_idx" ON "_blocks_v_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "case_studies_gallery_locales_parent_id_idx" ON "case_studies_gallery_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "case_studies_locales_parent_id_idx" ON "case_studies_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "_case_studies_v_version_gallery_locales_parent_id_idx" ON "_case_studies_v_version_gallery_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "_case_studies_v_locales_parent_id_idx" ON "_case_studies_v_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "services_capabilities_locales_parent_id_idx" ON "services_capabilities_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "services_locales_parent_id_idx" ON "services_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "_services_v_version_capabilities_locales_parent_id_idx" ON "_services_v_version_capabilities_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "_services_v_locales_parent_id_idx" ON "_services_v_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "team_members_links_locales_parent_id_idx" ON "team_members_links_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "team_members_locales_parent_id_idx" ON "team_members_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "media_locales_parent_id_idx" ON "media_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "forms_fields_options_locales_parent_id_idx" ON "forms_fields_options_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "forms_fields_locales_parent_id_idx" ON "forms_fields_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "forms_locales_parent_id_idx" ON "forms_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "navigation_primary_locales_parent_id_idx" ON "navigation_primary_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "navigation_secondary_locales_parent_id_idx" ON "navigation_secondary_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "navigation_footer_locales_parent_id_idx" ON "navigation_footer_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "_navigation_v_version_primary_locales_parent_id_idx" ON "_navigation_v_version_primary_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "_navigation_v_version_secondary_locales_parent_id_idx" ON "_navigation_v_version_secondary_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "_navigation_v_version_footer_locales_parent_id_idx" ON "_navigation_v_version_footer_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "site_settings_social_links_locales_parent_id_idx" ON "site_settings_social_links_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "site_settings_legal_links_locales_parent_id_idx" ON "site_settings_legal_links_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "site_settings_locales_parent_id_idx" ON "site_settings_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "_site_settings_v_version_social_links_locales_parent_id_idx" ON "_site_settings_v_version_social_links_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "_site_settings_v_version_legal_links_locales_parent_id_idx" ON "_site_settings_v_version_legal_links_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "_site_settings_v_locales_parent_id_idx" ON "_site_settings_v_locales" USING btree ("_parent_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP INDEX IF EXISTS "pages_locales_parent_id_idx";
  DROP INDEX IF EXISTS "_pages_v_locales_parent_id_idx";
  DROP INDEX IF EXISTS "posts_locales_parent_id_idx";
  DROP INDEX IF EXISTS "_posts_v_locales_parent_id_idx";
  DROP INDEX IF EXISTS "categories_locales_parent_id_idx";
  DROP INDEX IF EXISTS "blocks_locales_parent_id_idx";
  DROP INDEX IF EXISTS "_blocks_v_locales_parent_id_idx";
  DROP INDEX IF EXISTS "case_studies_gallery_locales_parent_id_idx";
  DROP INDEX IF EXISTS "case_studies_locales_parent_id_idx";
  DROP INDEX IF EXISTS "_case_studies_v_version_gallery_locales_parent_id_idx";
  DROP INDEX IF EXISTS "_case_studies_v_locales_parent_id_idx";
  DROP INDEX IF EXISTS "services_capabilities_locales_parent_id_idx";
  DROP INDEX IF EXISTS "services_locales_parent_id_idx";
  DROP INDEX IF EXISTS "_services_v_version_capabilities_locales_parent_id_idx";
  DROP INDEX IF EXISTS "_services_v_locales_parent_id_idx";
  DROP INDEX IF EXISTS "team_members_links_locales_parent_id_idx";
  DROP INDEX IF EXISTS "team_members_locales_parent_id_idx";
  DROP INDEX IF EXISTS "media_locales_parent_id_idx";
  DROP INDEX IF EXISTS "forms_fields_options_locales_parent_id_idx";
  DROP INDEX IF EXISTS "forms_fields_locales_parent_id_idx";
  DROP INDEX IF EXISTS "forms_locales_parent_id_idx";
  DROP INDEX IF EXISTS "navigation_primary_locales_parent_id_idx";
  DROP INDEX IF EXISTS "navigation_secondary_locales_parent_id_idx";
  DROP INDEX IF EXISTS "navigation_footer_locales_parent_id_idx";
  DROP INDEX IF EXISTS "_navigation_v_version_primary_locales_parent_id_idx";
  DROP INDEX IF EXISTS "_navigation_v_version_secondary_locales_parent_id_idx";
  DROP INDEX IF EXISTS "_navigation_v_version_footer_locales_parent_id_idx";
  DROP INDEX IF EXISTS "site_settings_social_links_locales_parent_id_idx";
  DROP INDEX IF EXISTS "site_settings_legal_links_locales_parent_id_idx";
  DROP INDEX IF EXISTS "site_settings_locales_parent_id_idx";
  DROP INDEX IF EXISTS "_site_settings_v_version_social_links_locales_parent_id_idx";
  DROP INDEX IF EXISTS "_site_settings_v_version_legal_links_locales_parent_id_idx";
  DROP INDEX IF EXISTS "_site_settings_v_locales_parent_id_idx";
  ALTER TABLE "users" DROP COLUMN IF EXISTS "reset_password_requested_at";`)
}
