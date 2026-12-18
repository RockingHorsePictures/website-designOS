import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Server errors, grouped (src/lib/error-log.ts): Overview lists them and the bell announces new
// ones. Additive and idempotent.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  CREATE TABLE IF NOT EXISTS "designos_errors" (
    "id" serial PRIMARY KEY,
    "fingerprint" varchar NOT NULL UNIQUE,
    "name" varchar NOT NULL,
    "message" varchar NOT NULL,
    "route" varchar NOT NULL DEFAULT '',
    "kind" varchar NOT NULL DEFAULT 'render',
    "method" varchar NOT NULL DEFAULT 'GET',
    "path" varchar NOT NULL DEFAULT '/',
    "digest" varchar,
    "stack" varchar,
    "count" integer NOT NULL DEFAULT 1,
    "first_seen" timestamptz NOT NULL DEFAULT now(),
    "last_seen" timestamptz NOT NULL DEFAULT now(),
    "fixed_at" timestamptz,
    "reopened_at" timestamptz
  );
  CREATE INDEX IF NOT EXISTS "designos_errors_last_seen_idx" ON "designos_errors" ("last_seen");
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`DROP TABLE IF EXISTS "designos_errors";`)
}
