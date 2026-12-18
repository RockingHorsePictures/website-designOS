import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_navigation_primary_menu" AS ENUM('none', 'dropdown', 'mega');
  CREATE TYPE "public"."enum__navigation_v_version_primary_menu" AS ENUM('none', 'dropdown', 'mega');
  CREATE TABLE "navigation_primary_links" (
  	"_order" integer NOT NULL,
  	"_parent_id" varchar NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"url" varchar,
  	"new_tab" boolean
  );
  
  CREATE TABLE "navigation_primary_links_locales" (
  	"label" varchar,
  	"description" varchar,
  	"id" serial PRIMARY KEY NOT NULL,
  	"_locale" "_locales" NOT NULL,
  	"_parent_id" varchar NOT NULL
  );
  
  CREATE TABLE "navigation_primary_columns_links" (
  	"_order" integer NOT NULL,
  	"_parent_id" varchar NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"url" varchar,
  	"new_tab" boolean
  );
  
  CREATE TABLE "navigation_primary_columns_links_locales" (
  	"label" varchar,
  	"description" varchar,
  	"id" serial PRIMARY KEY NOT NULL,
  	"_locale" "_locales" NOT NULL,
  	"_parent_id" varchar NOT NULL
  );
  
  CREATE TABLE "navigation_primary_columns" (
  	"_order" integer NOT NULL,
  	"_parent_id" varchar NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"url" varchar
  );
  
  CREATE TABLE "navigation_primary_columns_locales" (
  	"title" varchar,
  	"id" serial PRIMARY KEY NOT NULL,
  	"_locale" "_locales" NOT NULL,
  	"_parent_id" varchar NOT NULL
  );
  
  CREATE TABLE "_navigation_v_version_primary_links" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"url" varchar,
  	"new_tab" boolean,
  	"_uuid" varchar
  );
  
  CREATE TABLE "_navigation_v_version_primary_links_locales" (
  	"label" varchar,
  	"description" varchar,
  	"id" serial PRIMARY KEY NOT NULL,
  	"_locale" "_locales" NOT NULL,
  	"_parent_id" integer NOT NULL
  );
  
  CREATE TABLE "_navigation_v_version_primary_columns_links" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"url" varchar,
  	"new_tab" boolean,
  	"_uuid" varchar
  );
  
  CREATE TABLE "_navigation_v_version_primary_columns_links_locales" (
  	"label" varchar,
  	"description" varchar,
  	"id" serial PRIMARY KEY NOT NULL,
  	"_locale" "_locales" NOT NULL,
  	"_parent_id" integer NOT NULL
  );
  
  CREATE TABLE "_navigation_v_version_primary_columns" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"url" varchar,
  	"_uuid" varchar
  );
  
  CREATE TABLE "_navigation_v_version_primary_columns_locales" (
  	"title" varchar,
  	"id" serial PRIMARY KEY NOT NULL,
  	"_locale" "_locales" NOT NULL,
  	"_parent_id" integer NOT NULL
  );
  
  ALTER TABLE "navigation_primary" ALTER COLUMN "url" DROP NOT NULL;
  ALTER TABLE "_navigation_v_version_primary" ALTER COLUMN "url" DROP NOT NULL;
  ALTER TABLE "team_members_links" ADD COLUMN "new_tab" boolean;
  ALTER TABLE "navigation_primary" ADD COLUMN "menu" "enum_navigation_primary_menu" DEFAULT 'none';
  ALTER TABLE "navigation_primary" ADD COLUMN "new_tab" boolean;
  ALTER TABLE "navigation_primary_locales" ADD COLUMN "description" varchar;
  ALTER TABLE "navigation_secondary" ADD COLUMN "new_tab" boolean;
  ALTER TABLE "navigation_footer" ADD COLUMN "new_tab" boolean;
  ALTER TABLE "_navigation_v_version_primary" ADD COLUMN "menu" "enum__navigation_v_version_primary_menu" DEFAULT 'none';
  ALTER TABLE "_navigation_v_version_primary" ADD COLUMN "new_tab" boolean;
  ALTER TABLE "_navigation_v_version_primary_locales" ADD COLUMN "description" varchar;
  ALTER TABLE "_navigation_v_version_secondary" ADD COLUMN "new_tab" boolean;
  ALTER TABLE "_navigation_v_version_footer" ADD COLUMN "new_tab" boolean;
  ALTER TABLE "site_settings_social_links" ADD COLUMN "new_tab" boolean;
  ALTER TABLE "site_settings_legal_links" ADD COLUMN "new_tab" boolean;
  ALTER TABLE "_site_settings_v_version_social_links" ADD COLUMN "new_tab" boolean;
  ALTER TABLE "_site_settings_v_version_legal_links" ADD COLUMN "new_tab" boolean;
  ALTER TABLE "navigation_primary_links" ADD CONSTRAINT "navigation_primary_links_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."navigation_primary"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "navigation_primary_links_locales" ADD CONSTRAINT "navigation_primary_links_locales_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."navigation_primary_links"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "navigation_primary_columns_links" ADD CONSTRAINT "navigation_primary_columns_links_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."navigation_primary_columns"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "navigation_primary_columns_links_locales" ADD CONSTRAINT "navigation_primary_columns_links_locales_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."navigation_primary_columns_links"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "navigation_primary_columns" ADD CONSTRAINT "navigation_primary_columns_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."navigation_primary"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "navigation_primary_columns_locales" ADD CONSTRAINT "navigation_primary_columns_locales_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."navigation_primary_columns"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_navigation_v_version_primary_links" ADD CONSTRAINT "_navigation_v_version_primary_links_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_navigation_v_version_primary"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_navigation_v_version_primary_links_locales" ADD CONSTRAINT "_navigation_v_version_primary_links_locales_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_navigation_v_version_primary_links"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_navigation_v_version_primary_columns_links" ADD CONSTRAINT "_navigation_v_version_primary_columns_links_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_navigation_v_version_primary_columns"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_navigation_v_version_primary_columns_links_locales" ADD CONSTRAINT "_navigation_v_version_primary_columns_links_locales_paren_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_navigation_v_version_primary_columns_links"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_navigation_v_version_primary_columns" ADD CONSTRAINT "_navigation_v_version_primary_columns_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_navigation_v_version_primary"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_navigation_v_version_primary_columns_locales" ADD CONSTRAINT "_navigation_v_version_primary_columns_locales_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_navigation_v_version_primary_columns"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "navigation_primary_links_order_idx" ON "navigation_primary_links" USING btree ("_order");
  CREATE INDEX "navigation_primary_links_parent_id_idx" ON "navigation_primary_links" USING btree ("_parent_id");
  CREATE UNIQUE INDEX "navigation_primary_links_locales_locale_parent_id_unique" ON "navigation_primary_links_locales" USING btree ("_locale","_parent_id");
  CREATE INDEX "navigation_primary_links_locales_parent_id_idx" ON "navigation_primary_links_locales" USING btree ("_parent_id");
  CREATE INDEX "navigation_primary_columns_links_order_idx" ON "navigation_primary_columns_links" USING btree ("_order");
  CREATE INDEX "navigation_primary_columns_links_parent_id_idx" ON "navigation_primary_columns_links" USING btree ("_parent_id");
  CREATE UNIQUE INDEX "navigation_primary_columns_links_locales_locale_parent_id_un" ON "navigation_primary_columns_links_locales" USING btree ("_locale","_parent_id");
  CREATE INDEX "navigation_primary_columns_links_locales_parent_id_idx" ON "navigation_primary_columns_links_locales" USING btree ("_parent_id");
  CREATE INDEX "navigation_primary_columns_order_idx" ON "navigation_primary_columns" USING btree ("_order");
  CREATE INDEX "navigation_primary_columns_parent_id_idx" ON "navigation_primary_columns" USING btree ("_parent_id");
  CREATE UNIQUE INDEX "navigation_primary_columns_locales_locale_parent_id_unique" ON "navigation_primary_columns_locales" USING btree ("_locale","_parent_id");
  CREATE INDEX "navigation_primary_columns_locales_parent_id_idx" ON "navigation_primary_columns_locales" USING btree ("_parent_id");
  CREATE INDEX "_navigation_v_version_primary_links_order_idx" ON "_navigation_v_version_primary_links" USING btree ("_order");
  CREATE INDEX "_navigation_v_version_primary_links_parent_id_idx" ON "_navigation_v_version_primary_links" USING btree ("_parent_id");
  CREATE UNIQUE INDEX "_navigation_v_version_primary_links_locales_locale_parent_id" ON "_navigation_v_version_primary_links_locales" USING btree ("_locale","_parent_id");
  CREATE INDEX "_navigation_v_version_primary_links_locales_parent_id_idx" ON "_navigation_v_version_primary_links_locales" USING btree ("_parent_id");
  CREATE INDEX "_navigation_v_version_primary_columns_links_order_idx" ON "_navigation_v_version_primary_columns_links" USING btree ("_order");
  CREATE INDEX "_navigation_v_version_primary_columns_links_parent_id_idx" ON "_navigation_v_version_primary_columns_links" USING btree ("_parent_id");
  CREATE UNIQUE INDEX "_navigation_v_version_primary_columns_links_locales_locale_p" ON "_navigation_v_version_primary_columns_links_locales" USING btree ("_locale","_parent_id");
  CREATE INDEX "_navigation_v_version_primary_columns_links_locales_pare_idx" ON "_navigation_v_version_primary_columns_links_locales" USING btree ("_parent_id");
  CREATE INDEX "_navigation_v_version_primary_columns_order_idx" ON "_navigation_v_version_primary_columns" USING btree ("_order");
  CREATE INDEX "_navigation_v_version_primary_columns_parent_id_idx" ON "_navigation_v_version_primary_columns" USING btree ("_parent_id");
  CREATE UNIQUE INDEX "_navigation_v_version_primary_columns_locales_locale_parent_" ON "_navigation_v_version_primary_columns_locales" USING btree ("_locale","_parent_id");
  CREATE INDEX "_navigation_v_version_primary_columns_locales_parent_id_idx" ON "_navigation_v_version_primary_columns_locales" USING btree ("_parent_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "navigation_primary_links" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "navigation_primary_links_locales" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "navigation_primary_columns_links" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "navigation_primary_columns_links_locales" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "navigation_primary_columns" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "navigation_primary_columns_locales" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_navigation_v_version_primary_links" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_navigation_v_version_primary_links_locales" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_navigation_v_version_primary_columns_links" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_navigation_v_version_primary_columns_links_locales" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_navigation_v_version_primary_columns" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_navigation_v_version_primary_columns_locales" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "navigation_primary_links" CASCADE;
  DROP TABLE "navigation_primary_links_locales" CASCADE;
  DROP TABLE "navigation_primary_columns_links" CASCADE;
  DROP TABLE "navigation_primary_columns_links_locales" CASCADE;
  DROP TABLE "navigation_primary_columns" CASCADE;
  DROP TABLE "navigation_primary_columns_locales" CASCADE;
  DROP TABLE "_navigation_v_version_primary_links" CASCADE;
  DROP TABLE "_navigation_v_version_primary_links_locales" CASCADE;
  DROP TABLE "_navigation_v_version_primary_columns_links" CASCADE;
  DROP TABLE "_navigation_v_version_primary_columns_links_locales" CASCADE;
  DROP TABLE "_navigation_v_version_primary_columns" CASCADE;
  DROP TABLE "_navigation_v_version_primary_columns_locales" CASCADE;
  ALTER TABLE "navigation_primary" ALTER COLUMN "url" SET NOT NULL;
  ALTER TABLE "_navigation_v_version_primary" ALTER COLUMN "url" SET NOT NULL;
  ALTER TABLE "team_members_links" DROP COLUMN "new_tab";
  ALTER TABLE "navigation_primary" DROP COLUMN "menu";
  ALTER TABLE "navigation_primary" DROP COLUMN "new_tab";
  ALTER TABLE "navigation_primary_locales" DROP COLUMN "description";
  ALTER TABLE "navigation_secondary" DROP COLUMN "new_tab";
  ALTER TABLE "navigation_footer" DROP COLUMN "new_tab";
  ALTER TABLE "_navigation_v_version_primary" DROP COLUMN "menu";
  ALTER TABLE "_navigation_v_version_primary" DROP COLUMN "new_tab";
  ALTER TABLE "_navigation_v_version_primary_locales" DROP COLUMN "description";
  ALTER TABLE "_navigation_v_version_secondary" DROP COLUMN "new_tab";
  ALTER TABLE "_navigation_v_version_footer" DROP COLUMN "new_tab";
  ALTER TABLE "site_settings_social_links" DROP COLUMN "new_tab";
  ALTER TABLE "site_settings_legal_links" DROP COLUMN "new_tab";
  ALTER TABLE "_site_settings_v_version_social_links" DROP COLUMN "new_tab";
  ALTER TABLE "_site_settings_v_version_legal_links" DROP COLUMN "new_tab";
  DROP TYPE "public"."enum_navigation_primary_menu";
  DROP TYPE "public"."enum__navigation_v_version_primary_menu";`)
}
