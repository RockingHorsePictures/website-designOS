import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_site_settings_enquiry_retention" AS ENUM('3', '6', '12', '24', '36', 'keep');
  CREATE TYPE "public"."enum__site_settings_v_version_enquiry_retention" AS ENUM('3', '6', '12', '24', '36', 'keep');
  ALTER TABLE "site_settings" ADD COLUMN "enquiry_retention" "enum_site_settings_enquiry_retention" DEFAULT '12';
  ALTER TABLE "site_settings" ADD COLUMN "enquiry_retention_from" timestamp(3) with time zone;
  ALTER TABLE "_site_settings_v" ADD COLUMN "version_enquiry_retention" "enum__site_settings_v_version_enquiry_retention" DEFAULT '12';
  ALTER TABLE "_site_settings_v" ADD COLUMN "version_enquiry_retention_from" timestamp(3) with time zone;`)
  await giveNotice(db)
}

// A site that existed before retention (it has settings already) switches to 12 months too, but
// nothing is removed until 30 days after this update: Overview tells administrators how many
// enquiries will go, and when (the owner's decision of 2026-12-15). New sites start at once.
export async function giveNotice(db: MigrateUpArgs['db']) {
  await db.execute(sql`
  UPDATE "site_settings" SET "enquiry_retention_from" = now() + interval '30 days'
   WHERE "enquiry_retention_from" IS NULL;`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "site_settings" DROP COLUMN "enquiry_retention";
  ALTER TABLE "site_settings" DROP COLUMN "enquiry_retention_from";
  ALTER TABLE "_site_settings_v" DROP COLUMN "version_enquiry_retention";
  ALTER TABLE "_site_settings_v" DROP COLUMN "version_enquiry_retention_from";
  DROP TYPE "public"."enum_site_settings_enquiry_retention";
  DROP TYPE "public"."enum__site_settings_v_version_enquiry_retention";`)
}
