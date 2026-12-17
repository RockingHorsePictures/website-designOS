import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "approved_facts" ADD COLUMN "citable" boolean DEFAULT false;
  ALTER TABLE "approved_facts" ADD COLUMN "public_source_title" varchar;
  ALTER TABLE "approved_facts" ADD COLUMN "public_source_publisher" varchar;
  ALTER TABLE "approved_facts" ADD COLUMN "public_source_date" timestamp(3) with time zone;
  ALTER TABLE "approved_facts" ADD COLUMN "public_source_url" varchar;`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "approved_facts" DROP COLUMN "citable";
  ALTER TABLE "approved_facts" DROP COLUMN "public_source_title";
  ALTER TABLE "approved_facts" DROP COLUMN "public_source_publisher";
  ALTER TABLE "approved_facts" DROP COLUMN "public_source_date";
  ALTER TABLE "approved_facts" DROP COLUMN "public_source_url";`)
}
