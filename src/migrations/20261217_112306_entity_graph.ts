import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_site_settings_opening_hours_days" AS ENUM('Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday');
  CREATE TYPE "public"."enum__site_settings_v_version_opening_hours_days" AS ENUM('Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday');
  CREATE TABLE "services_area_served" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL
  );
  
  CREATE TABLE "services_area_served_locales" (
  	"name" varchar,
  	"id" serial PRIMARY KEY NOT NULL,
  	"_locale" "_locales" NOT NULL,
  	"_parent_id" varchar NOT NULL
  );
  
  CREATE TABLE "_services_v_version_area_served" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"_uuid" varchar
  );
  
  CREATE TABLE "_services_v_version_area_served_locales" (
  	"name" varchar,
  	"id" serial PRIMARY KEY NOT NULL,
  	"_locale" "_locales" NOT NULL,
  	"_parent_id" integer NOT NULL
  );
  
  CREATE TABLE "site_settings_opening_hours_days" (
  	"order" integer NOT NULL,
  	"parent_id" varchar NOT NULL,
  	"value" "enum_site_settings_opening_hours_days",
  	"id" serial PRIMARY KEY NOT NULL
  );
  
  CREATE TABLE "site_settings_opening_hours" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"opens" varchar NOT NULL,
  	"closes" varchar NOT NULL
  );
  
  CREATE TABLE "site_settings_knows_about" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL
  );
  
  CREATE TABLE "site_settings_knows_about_locales" (
  	"topic" varchar NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"_locale" "_locales" NOT NULL,
  	"_parent_id" varchar NOT NULL
  );
  
  CREATE TABLE "site_settings_area_served" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL
  );
  
  CREATE TABLE "site_settings_area_served_locales" (
  	"name" varchar NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"_locale" "_locales" NOT NULL,
  	"_parent_id" varchar NOT NULL
  );
  
  CREATE TABLE "site_settings_profiles" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"url" varchar NOT NULL
  );
  
  CREATE TABLE "_site_settings_v_version_opening_hours_days" (
  	"order" integer NOT NULL,
  	"parent_id" integer NOT NULL,
  	"value" "enum__site_settings_v_version_opening_hours_days",
  	"id" serial PRIMARY KEY NOT NULL
  );
  
  CREATE TABLE "_site_settings_v_version_opening_hours" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"opens" varchar NOT NULL,
  	"closes" varchar NOT NULL,
  	"_uuid" varchar
  );
  
  CREATE TABLE "_site_settings_v_version_knows_about" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"_uuid" varchar
  );
  
  CREATE TABLE "_site_settings_v_version_knows_about_locales" (
  	"topic" varchar NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"_locale" "_locales" NOT NULL,
  	"_parent_id" integer NOT NULL
  );
  
  CREATE TABLE "_site_settings_v_version_area_served" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"_uuid" varchar
  );
  
  CREATE TABLE "_site_settings_v_version_area_served_locales" (
  	"name" varchar NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"_locale" "_locales" NOT NULL,
  	"_parent_id" integer NOT NULL
  );
  
  CREATE TABLE "_site_settings_v_version_profiles" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"url" varchar NOT NULL,
  	"_uuid" varchar
  );
  
  ALTER TABLE "services_locales" ADD COLUMN "service_type" varchar;
  ALTER TABLE "_services_v_locales" ADD COLUMN "version_service_type" varchar;
  ALTER TABLE "site_settings" ADD COLUMN "postal_address_street_address" varchar;
  ALTER TABLE "site_settings" ADD COLUMN "postal_address_locality" varchar;
  ALTER TABLE "site_settings" ADD COLUMN "postal_address_region" varchar;
  ALTER TABLE "site_settings" ADD COLUMN "postal_address_postal_code" varchar;
  ALTER TABLE "site_settings" ADD COLUMN "postal_address_country" varchar;
  ALTER TABLE "site_settings" ADD COLUMN "geo_latitude" numeric;
  ALTER TABLE "site_settings" ADD COLUMN "geo_longitude" numeric;
  ALTER TABLE "site_settings_rels" ADD COLUMN "team_members_id" integer;
  ALTER TABLE "_site_settings_v" ADD COLUMN "version_postal_address_street_address" varchar;
  ALTER TABLE "_site_settings_v" ADD COLUMN "version_postal_address_locality" varchar;
  ALTER TABLE "_site_settings_v" ADD COLUMN "version_postal_address_region" varchar;
  ALTER TABLE "_site_settings_v" ADD COLUMN "version_postal_address_postal_code" varchar;
  ALTER TABLE "_site_settings_v" ADD COLUMN "version_postal_address_country" varchar;
  ALTER TABLE "_site_settings_v" ADD COLUMN "version_geo_latitude" numeric;
  ALTER TABLE "_site_settings_v" ADD COLUMN "version_geo_longitude" numeric;
  ALTER TABLE "_site_settings_v_rels" ADD COLUMN "team_members_id" integer;
  ALTER TABLE "services_area_served" ADD CONSTRAINT "services_area_served_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."services"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "services_area_served_locales" ADD CONSTRAINT "services_area_served_locales_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."services_area_served"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_services_v_version_area_served" ADD CONSTRAINT "_services_v_version_area_served_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_services_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_services_v_version_area_served_locales" ADD CONSTRAINT "_services_v_version_area_served_locales_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_services_v_version_area_served"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "site_settings_opening_hours_days" ADD CONSTRAINT "site_settings_opening_hours_days_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."site_settings_opening_hours"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "site_settings_opening_hours" ADD CONSTRAINT "site_settings_opening_hours_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."site_settings"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "site_settings_knows_about" ADD CONSTRAINT "site_settings_knows_about_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."site_settings"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "site_settings_knows_about_locales" ADD CONSTRAINT "site_settings_knows_about_locales_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."site_settings_knows_about"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "site_settings_area_served" ADD CONSTRAINT "site_settings_area_served_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."site_settings"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "site_settings_area_served_locales" ADD CONSTRAINT "site_settings_area_served_locales_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."site_settings_area_served"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "site_settings_profiles" ADD CONSTRAINT "site_settings_profiles_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."site_settings"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_site_settings_v_version_opening_hours_days" ADD CONSTRAINT "_site_settings_v_version_opening_hours_days_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."_site_settings_v_version_opening_hours"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_site_settings_v_version_opening_hours" ADD CONSTRAINT "_site_settings_v_version_opening_hours_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_site_settings_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_site_settings_v_version_knows_about" ADD CONSTRAINT "_site_settings_v_version_knows_about_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_site_settings_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_site_settings_v_version_knows_about_locales" ADD CONSTRAINT "_site_settings_v_version_knows_about_locales_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_site_settings_v_version_knows_about"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_site_settings_v_version_area_served" ADD CONSTRAINT "_site_settings_v_version_area_served_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_site_settings_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_site_settings_v_version_area_served_locales" ADD CONSTRAINT "_site_settings_v_version_area_served_locales_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_site_settings_v_version_area_served"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_site_settings_v_version_profiles" ADD CONSTRAINT "_site_settings_v_version_profiles_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_site_settings_v"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "services_area_served_order_idx" ON "services_area_served" USING btree ("_order");
  CREATE INDEX "services_area_served_parent_id_idx" ON "services_area_served" USING btree ("_parent_id");
  CREATE UNIQUE INDEX "services_area_served_locales_locale_parent_id_unique" ON "services_area_served_locales" USING btree ("_locale","_parent_id");
  CREATE INDEX "services_area_served_locales_parent_id_idx" ON "services_area_served_locales" USING btree ("_parent_id");
  CREATE INDEX "_services_v_version_area_served_order_idx" ON "_services_v_version_area_served" USING btree ("_order");
  CREATE INDEX "_services_v_version_area_served_parent_id_idx" ON "_services_v_version_area_served" USING btree ("_parent_id");
  CREATE UNIQUE INDEX "_services_v_version_area_served_locales_locale_parent_id_uni" ON "_services_v_version_area_served_locales" USING btree ("_locale","_parent_id");
  CREATE INDEX "_services_v_version_area_served_locales_parent_id_idx" ON "_services_v_version_area_served_locales" USING btree ("_parent_id");
  CREATE INDEX "site_settings_opening_hours_days_order_idx" ON "site_settings_opening_hours_days" USING btree ("order");
  CREATE INDEX "site_settings_opening_hours_days_parent_idx" ON "site_settings_opening_hours_days" USING btree ("parent_id");
  CREATE INDEX "site_settings_opening_hours_order_idx" ON "site_settings_opening_hours" USING btree ("_order");
  CREATE INDEX "site_settings_opening_hours_parent_id_idx" ON "site_settings_opening_hours" USING btree ("_parent_id");
  CREATE INDEX "site_settings_knows_about_order_idx" ON "site_settings_knows_about" USING btree ("_order");
  CREATE INDEX "site_settings_knows_about_parent_id_idx" ON "site_settings_knows_about" USING btree ("_parent_id");
  CREATE UNIQUE INDEX "site_settings_knows_about_locales_locale_parent_id_unique" ON "site_settings_knows_about_locales" USING btree ("_locale","_parent_id");
  CREATE INDEX "site_settings_knows_about_locales_parent_id_idx" ON "site_settings_knows_about_locales" USING btree ("_parent_id");
  CREATE INDEX "site_settings_area_served_order_idx" ON "site_settings_area_served" USING btree ("_order");
  CREATE INDEX "site_settings_area_served_parent_id_idx" ON "site_settings_area_served" USING btree ("_parent_id");
  CREATE UNIQUE INDEX "site_settings_area_served_locales_locale_parent_id_unique" ON "site_settings_area_served_locales" USING btree ("_locale","_parent_id");
  CREATE INDEX "site_settings_area_served_locales_parent_id_idx" ON "site_settings_area_served_locales" USING btree ("_parent_id");
  CREATE INDEX "site_settings_profiles_order_idx" ON "site_settings_profiles" USING btree ("_order");
  CREATE INDEX "site_settings_profiles_parent_id_idx" ON "site_settings_profiles" USING btree ("_parent_id");
  CREATE INDEX "_site_settings_v_version_opening_hours_days_order_idx" ON "_site_settings_v_version_opening_hours_days" USING btree ("order");
  CREATE INDEX "_site_settings_v_version_opening_hours_days_parent_idx" ON "_site_settings_v_version_opening_hours_days" USING btree ("parent_id");
  CREATE INDEX "_site_settings_v_version_opening_hours_order_idx" ON "_site_settings_v_version_opening_hours" USING btree ("_order");
  CREATE INDEX "_site_settings_v_version_opening_hours_parent_id_idx" ON "_site_settings_v_version_opening_hours" USING btree ("_parent_id");
  CREATE INDEX "_site_settings_v_version_knows_about_order_idx" ON "_site_settings_v_version_knows_about" USING btree ("_order");
  CREATE INDEX "_site_settings_v_version_knows_about_parent_id_idx" ON "_site_settings_v_version_knows_about" USING btree ("_parent_id");
  CREATE UNIQUE INDEX "_site_settings_v_version_knows_about_locales_locale_parent_i" ON "_site_settings_v_version_knows_about_locales" USING btree ("_locale","_parent_id");
  CREATE INDEX "_site_settings_v_version_knows_about_locales_parent_id_idx" ON "_site_settings_v_version_knows_about_locales" USING btree ("_parent_id");
  CREATE INDEX "_site_settings_v_version_area_served_order_idx" ON "_site_settings_v_version_area_served" USING btree ("_order");
  CREATE INDEX "_site_settings_v_version_area_served_parent_id_idx" ON "_site_settings_v_version_area_served" USING btree ("_parent_id");
  CREATE UNIQUE INDEX "_site_settings_v_version_area_served_locales_locale_parent_i" ON "_site_settings_v_version_area_served_locales" USING btree ("_locale","_parent_id");
  CREATE INDEX "_site_settings_v_version_area_served_locales_parent_id_idx" ON "_site_settings_v_version_area_served_locales" USING btree ("_parent_id");
  CREATE INDEX "_site_settings_v_version_profiles_order_idx" ON "_site_settings_v_version_profiles" USING btree ("_order");
  CREATE INDEX "_site_settings_v_version_profiles_parent_id_idx" ON "_site_settings_v_version_profiles" USING btree ("_parent_id");
  ALTER TABLE "site_settings_rels" ADD CONSTRAINT "site_settings_rels_team_members_fk" FOREIGN KEY ("team_members_id") REFERENCES "public"."team_members"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_site_settings_v_rels" ADD CONSTRAINT "_site_settings_v_rels_team_members_fk" FOREIGN KEY ("team_members_id") REFERENCES "public"."team_members"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "site_settings_rels_team_members_id_idx" ON "site_settings_rels" USING btree ("team_members_id");
  CREATE INDEX "_site_settings_v_rels_team_members_id_idx" ON "_site_settings_v_rels" USING btree ("team_members_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "services_area_served" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "services_area_served_locales" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_services_v_version_area_served" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_services_v_version_area_served_locales" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "site_settings_opening_hours_days" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "site_settings_opening_hours" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "site_settings_knows_about" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "site_settings_knows_about_locales" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "site_settings_area_served" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "site_settings_area_served_locales" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "site_settings_profiles" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_site_settings_v_version_opening_hours_days" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_site_settings_v_version_opening_hours" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_site_settings_v_version_knows_about" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_site_settings_v_version_knows_about_locales" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_site_settings_v_version_area_served" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_site_settings_v_version_area_served_locales" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_site_settings_v_version_profiles" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "services_area_served" CASCADE;
  DROP TABLE "services_area_served_locales" CASCADE;
  DROP TABLE "_services_v_version_area_served" CASCADE;
  DROP TABLE "_services_v_version_area_served_locales" CASCADE;
  DROP TABLE "site_settings_opening_hours_days" CASCADE;
  DROP TABLE "site_settings_opening_hours" CASCADE;
  DROP TABLE "site_settings_knows_about" CASCADE;
  DROP TABLE "site_settings_knows_about_locales" CASCADE;
  DROP TABLE "site_settings_area_served" CASCADE;
  DROP TABLE "site_settings_area_served_locales" CASCADE;
  DROP TABLE "site_settings_profiles" CASCADE;
  DROP TABLE "_site_settings_v_version_opening_hours_days" CASCADE;
  DROP TABLE "_site_settings_v_version_opening_hours" CASCADE;
  DROP TABLE "_site_settings_v_version_knows_about" CASCADE;
  DROP TABLE "_site_settings_v_version_knows_about_locales" CASCADE;
  DROP TABLE "_site_settings_v_version_area_served" CASCADE;
  DROP TABLE "_site_settings_v_version_area_served_locales" CASCADE;
  DROP TABLE "_site_settings_v_version_profiles" CASCADE;
  ALTER TABLE "site_settings_rels" DROP CONSTRAINT "site_settings_rels_team_members_fk";
  
  ALTER TABLE "_site_settings_v_rels" DROP CONSTRAINT "_site_settings_v_rels_team_members_fk";
  
  DROP INDEX "site_settings_rels_team_members_id_idx";
  DROP INDEX "_site_settings_v_rels_team_members_id_idx";
  ALTER TABLE "services_locales" DROP COLUMN "service_type";
  ALTER TABLE "_services_v_locales" DROP COLUMN "version_service_type";
  ALTER TABLE "site_settings" DROP COLUMN "postal_address_street_address";
  ALTER TABLE "site_settings" DROP COLUMN "postal_address_locality";
  ALTER TABLE "site_settings" DROP COLUMN "postal_address_region";
  ALTER TABLE "site_settings" DROP COLUMN "postal_address_postal_code";
  ALTER TABLE "site_settings" DROP COLUMN "postal_address_country";
  ALTER TABLE "site_settings" DROP COLUMN "geo_latitude";
  ALTER TABLE "site_settings" DROP COLUMN "geo_longitude";
  ALTER TABLE "site_settings_rels" DROP COLUMN "team_members_id";
  ALTER TABLE "_site_settings_v" DROP COLUMN "version_postal_address_street_address";
  ALTER TABLE "_site_settings_v" DROP COLUMN "version_postal_address_locality";
  ALTER TABLE "_site_settings_v" DROP COLUMN "version_postal_address_region";
  ALTER TABLE "_site_settings_v" DROP COLUMN "version_postal_address_postal_code";
  ALTER TABLE "_site_settings_v" DROP COLUMN "version_postal_address_country";
  ALTER TABLE "_site_settings_v" DROP COLUMN "version_geo_latitude";
  ALTER TABLE "_site_settings_v" DROP COLUMN "version_geo_longitude";
  ALTER TABLE "_site_settings_v_rels" DROP COLUMN "team_members_id";
  DROP TYPE "public"."enum_site_settings_opening_hours_days";
  DROP TYPE "public"."enum__site_settings_v_version_opening_hours_days";`)
}
