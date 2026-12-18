# Upgrade rehearsal

Proves that a website made from an earlier Design OS release survives being updated to this commit. Only the Design OS repository has it: it needs the release tags. Updates and starter exports leave it out (`productOnly` in `scripts/update-boundary.mjs`).

```
node rehearsal/run.mjs v0.8.1 --work <new folder> --database postgresql://user:password@localhost:5432
```

`.github/workflows/upgrade-rehearsal.yml` runs every release from v0.4.0 in parallel. It runs weekly, on demand, and on pull requests that change the updater, migrations, dependencies, `payload.config.ts` or the rehearsal itself.

## What one rehearsal does

1. **Upstream:** a local clone of this repository at this commit, released as the next minor version with a `-rehearsal.0` suffix.
2. **Site:** the old release's exported starter, as the guided installer makes it, in its own repository. Its developer then adds:
   - an **Awards collection** (`src/cms/collections/Awards.ts`, listed in `payload.config.ts`);
   - an **Awards section** using `awardIds`, added to Design OS's registry, composer fields and renderer map. Before 1.0 there was no `src/site/`, so these are the customised core files.
   - **its own migration**, generated with that release's Payload.

   The edits sit next to lines that every release since v0.4.0 has exactly once, at spots no later release changed (`rehearsal/fixture.mjs`). Edits where a release also inserted lines would conflict in any three-way merge, and the update would rightly stop.

3. **Content:** migrate and seed. Then two awards, and a page in English and French. The page holds every section whose defaults are valid on their own, plus the Awards section. It is saved to Preview and published to Live with the release's own publishing code. Every record and global, in every language, is saved as JSON.
4. **Update:** this commit's updater, with `--apply`. Any conflict fails the rehearsal.
5. **Checks on the updated site:**
   - `npm ci` and the migrations run.
   - **Schema:** Design OS's tables must match its newest snapshot. If only the site's own tables differ (for example, an index a newer Payload adds), the rehearsal generates and applies that migration, as the site's developer would, and prints a notice. Then `npm run check:schema` passes, and the site builds.
   - **Content:** every record and global, in every language, is still there and unchanged (`rehearsal/compare.mjs`, tested by `node --test rehearsal/*.test.mjs`). New fields are allowed. A field a release replaced on purpose is checked by what it meant: v0.5.0 turned each list's numeric `order` into its drag-and-drop key, so the records must still list in the same order.
   - **Live:** the page published by the old release renders from its old-format release.
   - **Contract tests:** the updated site passes them, including the site's own section.

## When it fails

The failing job's artifact holds the content dumps (`before.json`, `after.json`), the update's review files (`site/.designos/`) and the contract tests' report.

- **A conflict:** an update would stop on sites edited the same way. Fix the updater's merge, or keep the changed lines in Design OS stable.
- **Content changed:** a migration lost or rewrote data. Fix the migration (migrations are expand-only).
- **Schema differs in Design OS's tables:** a migration was written by hand without its snapshot. `npm run check:schema` in CI catches this too.
