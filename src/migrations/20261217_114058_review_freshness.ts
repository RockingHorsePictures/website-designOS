import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "pages" ADD COLUMN "last_reviewed" timestamp(3) with time zone;
  ALTER TABLE "pages" ADD COLUMN "reviewed_by_id" integer;
  ALTER TABLE "pages" ADD COLUMN "show_last_updated" boolean DEFAULT false;
  ALTER TABLE "_pages_v" ADD COLUMN "version_last_reviewed" timestamp(3) with time zone;
  ALTER TABLE "_pages_v" ADD COLUMN "version_reviewed_by_id" integer;
  ALTER TABLE "_pages_v" ADD COLUMN "version_show_last_updated" boolean DEFAULT false;
  ALTER TABLE "posts" ADD COLUMN "last_reviewed" timestamp(3) with time zone;
  ALTER TABLE "posts" ADD COLUMN "reviewed_by_id" integer;
  ALTER TABLE "_posts_v" ADD COLUMN "version_last_reviewed" timestamp(3) with time zone;
  ALTER TABLE "_posts_v" ADD COLUMN "version_reviewed_by_id" integer;
  ALTER TABLE "case_studies" ADD COLUMN "last_reviewed" timestamp(3) with time zone;
  ALTER TABLE "case_studies" ADD COLUMN "reviewed_by_id" integer;
  ALTER TABLE "_case_studies_v" ADD COLUMN "version_last_reviewed" timestamp(3) with time zone;
  ALTER TABLE "_case_studies_v" ADD COLUMN "version_reviewed_by_id" integer;
  ALTER TABLE "services" ADD COLUMN "last_reviewed" timestamp(3) with time zone;
  ALTER TABLE "services" ADD COLUMN "reviewed_by_id" integer;
  ALTER TABLE "_services_v" ADD COLUMN "version_last_reviewed" timestamp(3) with time zone;
  ALTER TABLE "_services_v" ADD COLUMN "version_reviewed_by_id" integer;
  ALTER TABLE "pages" ADD CONSTRAINT "pages_reviewed_by_id_team_members_id_fk" FOREIGN KEY ("reviewed_by_id") REFERENCES "public"."team_members"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_pages_v" ADD CONSTRAINT "_pages_v_version_reviewed_by_id_team_members_id_fk" FOREIGN KEY ("version_reviewed_by_id") REFERENCES "public"."team_members"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "posts" ADD CONSTRAINT "posts_reviewed_by_id_team_members_id_fk" FOREIGN KEY ("reviewed_by_id") REFERENCES "public"."team_members"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_posts_v" ADD CONSTRAINT "_posts_v_version_reviewed_by_id_team_members_id_fk" FOREIGN KEY ("version_reviewed_by_id") REFERENCES "public"."team_members"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "case_studies" ADD CONSTRAINT "case_studies_reviewed_by_id_team_members_id_fk" FOREIGN KEY ("reviewed_by_id") REFERENCES "public"."team_members"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_case_studies_v" ADD CONSTRAINT "_case_studies_v_version_reviewed_by_id_team_members_id_fk" FOREIGN KEY ("version_reviewed_by_id") REFERENCES "public"."team_members"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "services" ADD CONSTRAINT "services_reviewed_by_id_team_members_id_fk" FOREIGN KEY ("reviewed_by_id") REFERENCES "public"."team_members"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_services_v" ADD CONSTRAINT "_services_v_version_reviewed_by_id_team_members_id_fk" FOREIGN KEY ("version_reviewed_by_id") REFERENCES "public"."team_members"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "pages_reviewed_by_idx" ON "pages" USING btree ("reviewed_by_id");
  CREATE INDEX "_pages_v_version_version_reviewed_by_idx" ON "_pages_v" USING btree ("version_reviewed_by_id");
  CREATE INDEX "posts_reviewed_by_idx" ON "posts" USING btree ("reviewed_by_id");
  CREATE INDEX "_posts_v_version_version_reviewed_by_idx" ON "_posts_v" USING btree ("version_reviewed_by_id");
  CREATE INDEX "case_studies_reviewed_by_idx" ON "case_studies" USING btree ("reviewed_by_id");
  CREATE INDEX "_case_studies_v_version_version_reviewed_by_idx" ON "_case_studies_v" USING btree ("version_reviewed_by_id");
  CREATE INDEX "services_reviewed_by_idx" ON "services" USING btree ("reviewed_by_id");
  CREATE INDEX "_services_v_version_version_reviewed_by_idx" ON "_services_v" USING btree ("version_reviewed_by_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "pages" DROP CONSTRAINT "pages_reviewed_by_id_team_members_id_fk";
  
  ALTER TABLE "_pages_v" DROP CONSTRAINT "_pages_v_version_reviewed_by_id_team_members_id_fk";
  
  ALTER TABLE "posts" DROP CONSTRAINT "posts_reviewed_by_id_team_members_id_fk";
  
  ALTER TABLE "_posts_v" DROP CONSTRAINT "_posts_v_version_reviewed_by_id_team_members_id_fk";
  
  ALTER TABLE "case_studies" DROP CONSTRAINT "case_studies_reviewed_by_id_team_members_id_fk";
  
  ALTER TABLE "_case_studies_v" DROP CONSTRAINT "_case_studies_v_version_reviewed_by_id_team_members_id_fk";
  
  ALTER TABLE "services" DROP CONSTRAINT "services_reviewed_by_id_team_members_id_fk";
  
  ALTER TABLE "_services_v" DROP CONSTRAINT "_services_v_version_reviewed_by_id_team_members_id_fk";
  
  DROP INDEX "pages_reviewed_by_idx";
  DROP INDEX "_pages_v_version_version_reviewed_by_idx";
  DROP INDEX "posts_reviewed_by_idx";
  DROP INDEX "_posts_v_version_version_reviewed_by_idx";
  DROP INDEX "case_studies_reviewed_by_idx";
  DROP INDEX "_case_studies_v_version_version_reviewed_by_idx";
  DROP INDEX "services_reviewed_by_idx";
  DROP INDEX "_services_v_version_version_reviewed_by_idx";
  ALTER TABLE "pages" DROP COLUMN "last_reviewed";
  ALTER TABLE "pages" DROP COLUMN "reviewed_by_id";
  ALTER TABLE "pages" DROP COLUMN "show_last_updated";
  ALTER TABLE "_pages_v" DROP COLUMN "version_last_reviewed";
  ALTER TABLE "_pages_v" DROP COLUMN "version_reviewed_by_id";
  ALTER TABLE "_pages_v" DROP COLUMN "version_show_last_updated";
  ALTER TABLE "posts" DROP COLUMN "last_reviewed";
  ALTER TABLE "posts" DROP COLUMN "reviewed_by_id";
  ALTER TABLE "_posts_v" DROP COLUMN "version_last_reviewed";
  ALTER TABLE "_posts_v" DROP COLUMN "version_reviewed_by_id";
  ALTER TABLE "case_studies" DROP COLUMN "last_reviewed";
  ALTER TABLE "case_studies" DROP COLUMN "reviewed_by_id";
  ALTER TABLE "_case_studies_v" DROP COLUMN "version_last_reviewed";
  ALTER TABLE "_case_studies_v" DROP COLUMN "version_reviewed_by_id";
  ALTER TABLE "services" DROP COLUMN "last_reviewed";
  ALTER TABLE "services" DROP COLUMN "reviewed_by_id";
  ALTER TABLE "_services_v" DROP COLUMN "version_last_reviewed";
  ALTER TABLE "_services_v" DROP COLUMN "version_reviewed_by_id";`)
}
