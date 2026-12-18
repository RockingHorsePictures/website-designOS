# ADR 0001: Design OS core as a versioned npm package (`@designos/core`)

- **Status:** Proposed. For a decision after 1.0, with the owner.
- **Date:** 2026-12-16
- **Roadmap:** Phase 2, "A real core/site boundary".

## Context

Today each website is a full copy of the Design OS repository:

- A site starts from the Deploy Button or the installer.
- Updates arrive as pull requests. The target release's updater (`scripts/upgrade.mjs`) merges each core file three ways against the site's baseline.
- The updater keeps conflicts side by side, merges schema snapshots (H4), and regenerates the types and import map.
- It also refuses to deploy while conflicts are unresolved.

This works, and 1.0 has hardened it:

- **`src/site/`** holds a site's own sections, collections, globals, layout and styles. Updates never touch it (#36, #37).
- **`designos-overrides.json`** declares the core files a site owns or deleted.
- **Customisation roots** are enforced, and update PRs name undeclared changes.

What remains is real merge machinery, and a site can still change any core file.

The alternative is to publish core as a package. A site would then be a thin app:

- its `src/site/` code;
- route files that re-export core's routes;
- a Payload config that calls `designosConfig({ site })`.

It would take updates as a dependency bump.

## What a package would need

1. **Routes.** Next.js finds routes on disk, so every route needs a file in the site. Core would ship the handlers and page components, and a generator would write and check one-line re-export files. A new route in a core release still means new files in every site, so a small file-level updater stays.
2. **Payload config.** Collections, globals, hooks and access rules would come from a function in the package. Admin components would use package paths in the import map (`@designos/core/...#Component`). Payload supports both.
3. **Migrations. This is the hard part.** The Postgres adapter reads one `migrationDir`, and `migrate:create` diffs against the newest snapshot in it. There are two ways to handle core's migrations:
   - **Core ships its migrations.** The site's index would have to interleave core and site migrations in order. Every site snapshot would also have to include core's schema. That is the H4 problem again, and in a less visible place.
   - **Sites generate migrations for core's schema changes.** Each site runs `migrate:create` after a bump. But then data-copying steps, the expand-only checks and the destructive-migration hold (rule 16) can no longer be written and reviewed once in core. Each site would produce its own, untested, version.
4. **Build.** The package would either ship compiled JavaScript, or be listed in `transpilePackages`. Payload's `generate:types` and `generate:importmap` would still run in each site.
5. **Files that aren't code still travel.** Examples are `.claude/` skills and agents, `AI_SITE_CONTRACT.md`, docs, CI workflows and `designos-release.json`. Sites and AI tools read these from the repository, so they still need a file-level update.
6. **A stable public API.** Today a site can import anything. A package needs a semver-governed surface:
   - the `defineSection` / `defineSectionSchema` registries;
   - `SectionContext`, `SiteChromeProps`, the theme tokens and `siteCMS()`.
   - Anything outside that surface may break in a minor release.
7. **Publishing.** The repository is public, so a public npm package needs no tokens in site builds. Releases would carry npm provenance (signed builds tied to the commit), which replaces today's check that a release commit is on main.

## Gains and costs

**Gains:**

- Updates become `npm i @designos/core@x.y.z`, which Dependabot can raise.
- There is no three-way merge of core code and no conflict copies.
- Site repositories are smaller.
- The boundary is enforced by the module system rather than by an update report.

**Costs:**

- A site can no longer patch core in place. Its options become waiting for a release, `patch-package` or a fork.
- AI tools building a bespoke site see core only in `node_modules`, and cannot fix it there.
- The migration model gets worse (point 3). Data safety is the property 1.0 is built around.
- A file updater is still needed for routes and for the files that aren't code (points 1 and 5). That means two update mechanisms instead of one.
- A semver API surface has to be designed, documented and policed.

## Decision

**Not for 1.0.** Keep the repository-per-site model with the `src/site` boundary. The migration model and the second update mechanism cost more than the merges they remove, now that site code has a home that updates never touch.

**Keep the option open.** These steps help either way:

- New site extension points go through `src/site` registries, never through instructions to edit core files.
- **Shrink `customisationRoots`.** Bespoke sections, layout and styles now belong in `src/site` (#37). Most roots exist only because that was not possible before:
  - `src/components/sections`
  - `src/components/site`
  - `src/editor/registry`
  - `src/app/(frontend)/layout.tsx`

  Narrowing them is an owner decision, because existing sites have customised those files. Each site would first move its changes into `src/site`.

- Treat the registry types (`define.ts`, `define-section.ts`, `site-registry.ts`) as the public API now: change them compatibly and note any change in release notes.

**Revisit after 1.0** when any of these holds:

- Update PRs across real sites keep conflicting in core files, even after roots have been narrowed.
- Payload supports migrations from plugins or from several directories.
- There are enough sites that reviewing each update PR by hand costs more than the API discipline a package needs.
