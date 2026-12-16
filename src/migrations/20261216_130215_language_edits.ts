import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// When each language's content was last changed (src/cms/fields/language-edits.ts), for the
// composer's "behind the main language" marker. New nullable columns only.
export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "pages" ADD COLUMN "language_edits" jsonb;
  ALTER TABLE "_pages_v" ADD COLUMN "version_language_edits" jsonb;
  ALTER TABLE "blocks" ADD COLUMN "language_edits" jsonb;
  ALTER TABLE "_blocks_v" ADD COLUMN "version_language_edits" jsonb;`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "pages" DROP COLUMN "language_edits";
  ALTER TABLE "_pages_v" DROP COLUMN "version_language_edits";
  ALTER TABLE "blocks" DROP COLUMN "language_edits";
  ALTER TABLE "_blocks_v" DROP COLUMN "version_language_edits";`)
}
