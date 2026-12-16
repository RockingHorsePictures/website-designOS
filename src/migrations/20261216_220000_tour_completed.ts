import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// The first sign-in tour (src/editor/Help.tsx) starts for people who have never signed in. Anyone
// already here has signed in before, so it is marked done for them; Help replays it.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "tour_completed_at" timestamp(3) with time zone;
   UPDATE "users" SET "tour_completed_at" = now() WHERE "tour_completed_at" IS NULL;`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "users" DROP COLUMN IF EXISTS "tour_completed_at";`)
}
