import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Two tables the code creates on first use: the site's own secret (src/lib/site-secret.ts) and the
// content import's record of what it made (src/lib/content-transfer/server.ts). Creating them here
// too means every migrated database has them, so a backup restored into a new one keeps their
// rows. The same definitions as the code's; additive and idempotent.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  CREATE TABLE IF NOT EXISTS designos_secrets (
    name varchar PRIMARY KEY,
    value varchar NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE TABLE IF NOT EXISTS designos_import_map (
    source text NOT NULL, collection text NOT NULL, source_id text NOT NULL, target_id text NOT NULL,
    imported_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (source, collection, source_id));
  `)
}

// Expand-only: these hold the site's secret and import history, so nothing is removed.
export async function down(_: MigrateDownArgs): Promise<void> {}
