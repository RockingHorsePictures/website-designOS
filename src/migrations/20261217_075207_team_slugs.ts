import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Team members get a web address for their author page (/team/<slug>). Existing people get one
// made from their name (unique: a repeat gets its ID appended). The column stays nullable, so the
// previous release (which knows no slug) can still add people during a deploy; the app requires
// and fills it. The slug rules are copied here so this migration never changes if
// src/lib/slugs.ts does.
const slugify = (text: string) =>
  text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/, '')

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`ALTER TABLE "team_members" ADD COLUMN "slug" varchar;`)
  const { rows } = await db.execute(sql`SELECT id, name FROM "team_members" ORDER BY id`)
  const taken = new Set<string>()
  for (const row of rows as { id: number; name: string | null }[]) {
    let slug = slugify(row.name || '') || `person-${row.id}`
    if (taken.has(slug)) slug = `${slug}-${row.id}`
    taken.add(slug)
    await db.execute(sql`UPDATE "team_members" SET "slug" = ${slug} WHERE id = ${row.id}`)
  }
  await db.execute(
    sql`CREATE UNIQUE INDEX "team_members_slug_idx" ON "team_members" USING btree ("slug");`,
  )
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP INDEX "team_members_slug_idx";
  ALTER TABLE "team_members" DROP COLUMN "slug";`)
}
