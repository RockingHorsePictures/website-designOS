import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_site_settings_scripts_category" AS ENUM('analytics', 'marketing', 'necessary');
  CREATE TYPE "public"."enum_site_settings_scripts_strategy" AS ENUM('afterInteractive', 'lazyOnload');
  CREATE TYPE "public"."enum__site_settings_v_version_scripts_category" AS ENUM('analytics', 'marketing', 'necessary');
  CREATE TYPE "public"."enum__site_settings_v_version_scripts_strategy" AS ENUM('afterInteractive', 'lazyOnload');
  CREATE TABLE "site_settings_script_hosts" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"origin" varchar NOT NULL
  );
  
  CREATE TABLE "site_settings_scripts" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"label" varchar NOT NULL,
  	"src" varchar NOT NULL,
  	"category" "enum_site_settings_scripts_category" DEFAULT 'marketing' NOT NULL,
  	"strategy" "enum_site_settings_scripts_strategy" DEFAULT 'afterInteractive',
  	"enabled" boolean DEFAULT true
  );
  
  CREATE TABLE "site_settings_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"pages_id" integer
  );
  
  CREATE TABLE "_site_settings_v_version_script_hosts" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"origin" varchar NOT NULL,
  	"_uuid" varchar
  );
  
  CREATE TABLE "_site_settings_v_version_scripts" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"label" varchar NOT NULL,
  	"src" varchar NOT NULL,
  	"category" "enum__site_settings_v_version_scripts_category" DEFAULT 'marketing' NOT NULL,
  	"strategy" "enum__site_settings_v_version_scripts_strategy" DEFAULT 'afterInteractive',
  	"enabled" boolean DEFAULT true,
  	"_uuid" varchar
  );
  
  CREATE TABLE "_site_settings_v_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"pages_id" integer
  );
  
  ALTER TABLE "site_settings_script_hosts" ADD CONSTRAINT "site_settings_script_hosts_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."site_settings"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "site_settings_scripts" ADD CONSTRAINT "site_settings_scripts_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."site_settings"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "site_settings_rels" ADD CONSTRAINT "site_settings_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."site_settings"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "site_settings_rels" ADD CONSTRAINT "site_settings_rels_pages_fk" FOREIGN KEY ("pages_id") REFERENCES "public"."pages"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_site_settings_v_version_script_hosts" ADD CONSTRAINT "_site_settings_v_version_script_hosts_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_site_settings_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_site_settings_v_version_scripts" ADD CONSTRAINT "_site_settings_v_version_scripts_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_site_settings_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_site_settings_v_rels" ADD CONSTRAINT "_site_settings_v_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."_site_settings_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_site_settings_v_rels" ADD CONSTRAINT "_site_settings_v_rels_pages_fk" FOREIGN KEY ("pages_id") REFERENCES "public"."pages"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "site_settings_script_hosts_order_idx" ON "site_settings_script_hosts" USING btree ("_order");
  CREATE INDEX "site_settings_script_hosts_parent_id_idx" ON "site_settings_script_hosts" USING btree ("_parent_id");
  CREATE INDEX "site_settings_scripts_order_idx" ON "site_settings_scripts" USING btree ("_order");
  CREATE INDEX "site_settings_scripts_parent_id_idx" ON "site_settings_scripts" USING btree ("_parent_id");
  CREATE INDEX "site_settings_rels_order_idx" ON "site_settings_rels" USING btree ("order");
  CREATE INDEX "site_settings_rels_parent_idx" ON "site_settings_rels" USING btree ("parent_id");
  CREATE INDEX "site_settings_rels_path_idx" ON "site_settings_rels" USING btree ("path");
  CREATE INDEX "site_settings_rels_pages_id_idx" ON "site_settings_rels" USING btree ("pages_id");
  CREATE INDEX "_site_settings_v_version_script_hosts_order_idx" ON "_site_settings_v_version_script_hosts" USING btree ("_order");
  CREATE INDEX "_site_settings_v_version_script_hosts_parent_id_idx" ON "_site_settings_v_version_script_hosts" USING btree ("_parent_id");
  CREATE INDEX "_site_settings_v_version_scripts_order_idx" ON "_site_settings_v_version_scripts" USING btree ("_order");
  CREATE INDEX "_site_settings_v_version_scripts_parent_id_idx" ON "_site_settings_v_version_scripts" USING btree ("_parent_id");
  CREATE INDEX "_site_settings_v_rels_order_idx" ON "_site_settings_v_rels" USING btree ("order");
  CREATE INDEX "_site_settings_v_rels_parent_idx" ON "_site_settings_v_rels" USING btree ("parent_id");
  CREATE INDEX "_site_settings_v_rels_path_idx" ON "_site_settings_v_rels" USING btree ("path");
  CREATE INDEX "_site_settings_v_rels_pages_id_idx" ON "_site_settings_v_rels" USING btree ("pages_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP TABLE "site_settings_script_hosts" CASCADE;
  DROP TABLE "site_settings_scripts" CASCADE;
  DROP TABLE "site_settings_rels" CASCADE;
  DROP TABLE "_site_settings_v_version_script_hosts" CASCADE;
  DROP TABLE "_site_settings_v_version_scripts" CASCADE;
  DROP TABLE "_site_settings_v_rels" CASCADE;
  DROP TYPE "public"."enum_site_settings_scripts_category";
  DROP TYPE "public"."enum_site_settings_scripts_strategy";
  DROP TYPE "public"."enum__site_settings_v_version_scripts_category";
  DROP TYPE "public"."enum__site_settings_v_version_scripts_strategy";`)
}
