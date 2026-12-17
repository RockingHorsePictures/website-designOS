import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// First-party measurement (src/lib/measure.ts): the Site Settings switch, and the daily counts
// kept outside Payload's collections (written by /api/measure, read on Overview).
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "analytics_measure" boolean DEFAULT true;
  ALTER TABLE "_site_settings_v" ADD COLUMN IF NOT EXISTS "version_analytics_measure" boolean DEFAULT true;
  CREATE TABLE IF NOT EXISTS "designos_measurements" (
  	"day" date NOT NULL,
  	"path" varchar(200) NOT NULL,
  	"kind" varchar(16) NOT NULL,
  	"key" varchar(64) NOT NULL,
  	"count" integer NOT NULL DEFAULT 0,
  	PRIMARY KEY ("day", "path", "kind", "key")
  );`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  DROP TABLE IF EXISTS "designos_measurements";
  ALTER TABLE "site_settings" DROP COLUMN IF EXISTS "analytics_measure";
  ALTER TABLE "_site_settings_v" DROP COLUMN IF EXISTS "version_analytics_measure";`)
}
