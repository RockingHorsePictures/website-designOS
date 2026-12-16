import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Comments signed-in people leave on Preview pages (src/lib/preview-comments.ts). Additive and
// idempotent.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  CREATE TABLE IF NOT EXISTS "designos_preview_comments" (
    "id" serial PRIMARY KEY,
    "at" timestamptz NOT NULL DEFAULT now(),
    "author_id" integer,
    "author" varchar NOT NULL,
    "path" varchar NOT NULL,
    "release_id" integer,
    "quote" varchar,
    "body" text NOT NULL,
    "resolved_at" timestamptz,
    "resolved_by" varchar
  );
  CREATE INDEX IF NOT EXISTS "designos_preview_comments_path_idx"
    ON "designos_preview_comments" ("path");
  CREATE INDEX IF NOT EXISTS "designos_preview_comments_open_idx"
    ON "designos_preview_comments" ("resolved_at");
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  DROP TABLE IF EXISTS "designos_preview_comments";
  `)
}
