import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "theme" ALTER COLUMN "border" SET DEFAULT '#888888';
  ALTER TABLE "_theme_v" ALTER COLUMN "version_border" SET DEFAULT '#888888';`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "theme" ALTER COLUMN "border" SET DEFAULT '#b5b5b5';
  ALTER TABLE "_theme_v" ALTER COLUMN "version_border" SET DEFAULT '#b5b5b5';`)
}
