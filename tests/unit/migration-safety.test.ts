import { describe, expect, it } from 'vitest'
import { declaresDestructive, destructiveStatements } from '../../src/lib/migration-safety.mjs'

const migration = (up: string, down = '') => `import { sql } from '@payloadcms/db-postgres'
export async function up({ db }) {
  await db.execute(sql\`${up}\`)
}
export async function down({ db }) {
  await db.execute(sql\`${down}\`)
}
`
const problems = (up: string) => destructiveStatements(migration(up)).map((f) => f.problem)

describe('expand-only migrations', () => {
  it('allows additions, defaults, new values, indexes and copies', () => {
    expect(
      problems(`
        CREATE TABLE "awards" ("id" serial PRIMARY KEY NOT NULL, "name" varchar NOT NULL);
        ALTER TABLE "pages" ADD COLUMN "note" varchar;
        ALTER TABLE "pages" ADD COLUMN "flag" boolean DEFAULT false NOT NULL;
        ALTER TYPE "public"."enum_pages_status" ADD VALUE 'archived';
        CREATE INDEX "pages_note_idx" ON "pages" USING btree ("note");
        DROP INDEX IF EXISTS "old_idx";
        ALTER TABLE "pages" DROP CONSTRAINT "pages_x_fk";
        ALTER TABLE "pages" ALTER COLUMN "note" DROP NOT NULL;
        UPDATE "pages" SET "note" = 'x' WHERE "note" IS NULL;`),
    ).toEqual([])
  })
  it('flags drops, renames, type changes, required columns and deleted rows', () => {
    expect(
      problems(`
        ALTER TABLE "pages" DROP COLUMN "order";
        DROP TABLE "awards" CASCADE;
        DROP TYPE "public"."enum_x";
        ALTER TABLE "pages" RENAME COLUMN "a" TO "b";
        ALTER TABLE "pages" ALTER COLUMN "n" SET DATA TYPE integer USING "n"::integer;
        ALTER TABLE "pages" ALTER COLUMN "n" TYPE text;
        ALTER TABLE "pages" ALTER COLUMN "n" SET NOT NULL;
        ALTER TABLE "pages" ADD COLUMN "required" varchar NOT NULL;
        DELETE FROM "pages" WHERE true;
        TRUNCATE "pages";`),
    ).toEqual([
      'drops a column',
      'drops a table',
      'drops a type',
      'renames something',
      'changes a column type',
      'changes a column type',
      'makes a column required',
      'adds a required column without a default',
      'deletes rows',
      'deletes rows',
    ])
  })
  it('ignores down, and reads the destructive declaration', () => {
    expect(destructiveStatements(migration('SELECT 1;', 'DROP TABLE "awards";'))).toEqual([])
    expect(declaresDestructive(`export const destructive = { reason: 'x' }`)).toBe(true)
    expect(declaresDestructive(`export const destructive = {\n  reason:\n    'x',\n}`)).toBe(true)
    expect(declaresDestructive(`export const destructive = {}`)).toBe(false)
    expect(declaresDestructive(`// destructive`)).toBe(false)
  })
})
