import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_theme_color_modes" AS ENUM('light', 'light-dark');
  CREATE TYPE "public"."enum__theme_v_version_color_modes" AS ENUM('light', 'light-dark');
  ALTER TABLE "theme" ADD COLUMN "color_modes" "enum_theme_color_modes" DEFAULT 'light' NOT NULL;
  ALTER TABLE "theme" ADD COLUMN "dark_canvas" varchar DEFAULT '#121212';
  ALTER TABLE "theme" ADD COLUMN "dark_surface" varchar DEFAULT '#1e1e1e';
  ALTER TABLE "theme" ADD COLUMN "dark_text" varchar DEFAULT '#ededed';
  ALTER TABLE "theme" ADD COLUMN "dark_muted" varchar DEFAULT '#a8a8a8';
  ALTER TABLE "theme" ADD COLUMN "dark_accent" varchar DEFAULT '#d4d4d4';
  ALTER TABLE "theme" ADD COLUMN "dark_highlight" varchar DEFAULT '#2a2a2a';
  ALTER TABLE "theme" ADD COLUMN "dark_border" varchar DEFAULT '#8a8a8a';
  ALTER TABLE "theme" ADD COLUMN "dark_inverse" varchar DEFAULT '#121212';
  ALTER TABLE "_theme_v" ADD COLUMN "version_color_modes" "enum__theme_v_version_color_modes" DEFAULT 'light' NOT NULL;
  ALTER TABLE "_theme_v" ADD COLUMN "version_dark_canvas" varchar DEFAULT '#121212';
  ALTER TABLE "_theme_v" ADD COLUMN "version_dark_surface" varchar DEFAULT '#1e1e1e';
  ALTER TABLE "_theme_v" ADD COLUMN "version_dark_text" varchar DEFAULT '#ededed';
  ALTER TABLE "_theme_v" ADD COLUMN "version_dark_muted" varchar DEFAULT '#a8a8a8';
  ALTER TABLE "_theme_v" ADD COLUMN "version_dark_accent" varchar DEFAULT '#d4d4d4';
  ALTER TABLE "_theme_v" ADD COLUMN "version_dark_highlight" varchar DEFAULT '#2a2a2a';
  ALTER TABLE "_theme_v" ADD COLUMN "version_dark_border" varchar DEFAULT '#8a8a8a';
  ALTER TABLE "_theme_v" ADD COLUMN "version_dark_inverse" varchar DEFAULT '#121212';`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "theme" DROP COLUMN "color_modes";
  ALTER TABLE "theme" DROP COLUMN "dark_canvas";
  ALTER TABLE "theme" DROP COLUMN "dark_surface";
  ALTER TABLE "theme" DROP COLUMN "dark_text";
  ALTER TABLE "theme" DROP COLUMN "dark_muted";
  ALTER TABLE "theme" DROP COLUMN "dark_accent";
  ALTER TABLE "theme" DROP COLUMN "dark_highlight";
  ALTER TABLE "theme" DROP COLUMN "dark_border";
  ALTER TABLE "theme" DROP COLUMN "dark_inverse";
  ALTER TABLE "_theme_v" DROP COLUMN "version_color_modes";
  ALTER TABLE "_theme_v" DROP COLUMN "version_dark_canvas";
  ALTER TABLE "_theme_v" DROP COLUMN "version_dark_surface";
  ALTER TABLE "_theme_v" DROP COLUMN "version_dark_text";
  ALTER TABLE "_theme_v" DROP COLUMN "version_dark_muted";
  ALTER TABLE "_theme_v" DROP COLUMN "version_dark_accent";
  ALTER TABLE "_theme_v" DROP COLUMN "version_dark_highlight";
  ALTER TABLE "_theme_v" DROP COLUMN "version_dark_border";
  ALTER TABLE "_theme_v" DROP COLUMN "version_dark_inverse";
  DROP TYPE "public"."enum_theme_color_modes";
  DROP TYPE "public"."enum__theme_v_version_color_modes";`)
}
