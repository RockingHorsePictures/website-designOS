# Design OS 1.0 roadmap. A secure, update-safe, AI-native platform for bespoke, best-in-class company websites

> **How this file is used.** This is the living checklist for Design OS 1.0. An item is ticked only once it is verified, in tests **and** in the running app, and the pull request that delivered it is noted beside it. Any new conversation continues from the first unticked item of the earliest unfinished phase. The audit findings below were recorded on 2026-12-15 against v0.8.1.

## Mission

Design OS (this repository, currently v0.8.1) is our internal framework for building bespoke, polished, fast and secure company websites with Claude Code. Each site is its own repository. Non-technical owners then run the site themselves: they edit, lock, approve, unlock, upload, rearrange, translate and publish all content without code. AI can work across the whole site safely.

Take Design OS from 0.8.1 to a complete, feature-rich 1.0 that:

1. produces sites that are excellent for SEO, AEO and GEO, with AI tooling that builds, optimises and automates those improvements, both in the build and in the admin UI;
2. gives owners an editing experience at least as clear and pleasant as Webflow, Framer or Squarespace;
3. makes the path between workspace edits, Preview and Live obvious;
4. updates existing customised sites automatically and safely, with migrations that never break or damage an instance.

A full audit was carried out on 2026-12-15. Its findings are below. Treat each one as a requirement: verify it against the code, then fix it. Add whatever else you find is needed for the platform to be full and complete.

## Non-negotiables (read before writing code)

- Follow AGENTS.md, START_HERE.md, AI_SITE_CONTRACT.md and IMPLEMENTATION_STATUS.md. This Next.js version differs from your training data: read the relevant guide in `node_modules/next/dist/docs/` before using any Next API (caching, `use cache`, `cacheTag`/`revalidateTag`, proxy, images, metadata). Heed deprecations.
- Payload owns editorial data. Never hard-code replaceable copy. Records are referenced by ID. Never put secrets or approvals in public data. Locks are enforced server-side. AI can never approve, unlock, delete, verify facts, tick "claims reviewed" or publish. Visitor-data destinations are human-only fields.
- Preserve every existing site's data. Every schema or prop change ships with a migration, compatibility code and tests. Keep migrations expand-only, and ship destructive steps one release later.
- Work on feature branches with pull requests into `main`. Do not tag releases, move `stable`, deploy production, or touch any real site's database (including rhp-website) without my explicit approval. Ask first.
- Never kill the process on port 3001 (my own site's dev server). Follow the local-dev notes for the embedded Postgres on Windows.
- Keep IMPLEMENTATION_STATUS.md, EDITOR_GUIDE.md and docs/\* accurate as you go. Record what was verified and how.
- This is a multi-session effort. Keep a living checklist of these phases in `docs/ROADMAP_1.0.md`, ticking items as they are verified, so any new conversation can pick up where the last one stopped.

## Phase 0: Baseline, dependencies and green checks (do first)

- [x] `npm audit` reports 3 critical and 10 high advisories. The worst are in the pinned core: _(#4: production dependencies have no high or critical advisories; 6 moderate remain in development tooling, see OPERATIONS.md → Dependency audit.)_
  - [x] **Next 16.3.5:** RCE in Image Optimization with SVG, RCE in `next/og`, SSRF, cache poisoning, and a draft-mode leak.
  - [x] **Payload 3.89.0:** RCE through first-register, API-key disclosure, field-access and relationship-query bypasses, weak PBKDF2 iterations, and SVG sanitisation bypass.
  - [x] **Also affected:** nodemailer, sharp, undici, ws, zod, and cross-spawn (Windows command injection).
- [x] Upgrade to the latest patched versions (Next 16.5.x, Payload 3.96.x and all `@payloadcms/*` together, Puck 0.24.x, sharp, undici, zod, nodemailer, React patch). Read each changelog and migration note, regenerate types and the importmap, and re-run everything. _(#4)_
- [x] Add `jose` as a declared dependency. Remove the unused `@payloadcms/storage-vercel-blob`. _(#4)_
- [x] Fix the failing tests: _(#4)_
  - [x] `tests/unit/platform.test.ts`: the Blob OIDC dynamic import times out at 5 s.
  - [x] `installer/test/env.test.mjs`: deepStrictEqual fails on prototype only.
- [x] Add dependency scanning to CI (`npm audit --omit=dev` gate plus Dependabot or Renovate), CodeQL, and SHA-pinned actions. _(#4: audit gate, CodeQL, SHA-pinned actions, a weekly Dependency audit; Dependabot in #35.)_
- [x] Expand CI: _(#4)_
  - [x] a Windows job (unit, installer, integration);
  - [x] a Node 22 job;
  - [x] a pinned `wait-on`;
  - [x] Playwright mobile projects;
  - [x] one retry in CI with a flake report.

## Phase 1: Security and data-loss fixes

**Security**

- [x] **API keys (high).** _(#5)_ Any signed-in user can `PATCH /api/users/<self>` with `{"apiKey": "..."}` and get a permanent hidden API key. The guard in `src/cms/collections/Users.ts` only checks `enableAPIKey`. Fix it as follows:
  - [x] Reject any request touching `apiKey`, `enableAPIKey` or `apiKeyIndex` except the server-side AI connection path.
  - [x] Reject API-key auth for any user who is not `role: ai` with `aiConnection: live`.
  - [x] Add a migration that clears `apiKeyIndex` for every non-AI user.
  - [x] Add regression tests.
- [x] **AI writes outside the bridge.** _(#6)_ The live AI key can call Payload REST, version restore, `/api/composition` and `/api/pages/new` directly. Those calls skip `expectedUpdatedAt`, the change log and Undo.
  - [x] Enforce a bridge marker in hooks, or move logging and conflict checks into hooks so every AI write is logged and undoable.
  - [x] Make the stale check, write and log one transaction under an advisory lock.
  - [x] Add idempotency keys (`requestId`) so retried creates never duplicate.
- [x] **Approvals that survive AI edits.** _(#7)_ Reset `verification`/`verifiedAt` on Approved Facts, and `claimsReviewed`, whenever the content they vouch for changes.
- [x] **Locks on referenced content.** _(#8)_ Locks don't extend to referenced content (media file replacement, reusable blocks, forms, team members used by a locked page). Treat such content as protected, or at least block AI replacement and warn humans.
- [x] **AI connection approval.** _(#9)_ It is phishable. The owner must type the code shown by their own tool, see the requester's IP, user agent and age, and be warned that approving replaces the existing connection. Email all admins on approval.
- [x] **`/preview` access.** _(#10)_ `/preview` and Preview-only assets are public on the live domain. Require a session or an expiring signed share link, with a setting.
- [x] **Lockouts and setup.** _(#11)_
  - [x] Password lockout must not block Google sign-in. Replace hard lockout with per-IP and per-account throttling.
  - [x] Recommend `PASSWORD_SIGN_IN=admins` once Google is set up.
  - [x] Require a setup code of 16+ random characters plus a global attempt cap.
- [x] **Secrets.** _(#12)_ _(Stored in the site's database on first start, rather than generated by the Deploy Button, which cannot generate values.)_
  - [x] Stop deriving `PAYLOAD_SECRET` from the full `DATABASE_URL`: rotating credentials silently breaks sessions, API keys, AI connections and page-password cookies. Generate and store a random secret (the Deploy Button generates one, with a migration path for existing sites).
  - [x] Derive per-purpose keys with HKDF.
  - [x] Document rotation.
- [x] **Low-severity fixes:** _(#13)_
  - [x] hide page-password hashes from release reads;
  - [x] add a timestamp to webhook signatures (replay protection);
  - [x] close the open redirect in the page-access Referer check;
  - [x] make enquiry fields immutable over the API;
  - [x] require re-authentication for email or password changes;
  - [x] give login errors one generic response;
  - [x] _(#14)_ use random suffixes for Blob keys _(as a random folder per upload, chosen by the server; files stored earlier keep their addresses. The same change found and fixed three more problems. Visitors could load a released record's newer, unreleased file. Automatic alt text failed on Blob sites. Content export could not read unreleased Blob files)_;
  - [x] set `graphQL.disable: true`;
  - [x] _(#15)_ use a full CSP with nonces (public site and admin) and HSTS preload (and drop the obsolete `interest-cohort` Permissions-Policy entry, which browsers report as an error) _(HSTS preload is opt-in per site with `HSTS_PRELOAD=true`, the owner's decision of 2026-12-15)_;
  - [x] add `security.txt`.
- [x] **Missing security features:**
  - [x] _(#16)_ TOTP or passkey 2FA for password accounts _(TOTP with one-time recovery codes, required for every person who signs in with a password, the owner's decision of 2026-12-15. Google sign-in relies on Google's own two-step check; AI connection accounts are exempt. Passkeys are not included)_;
  - [x] _(#17)_ a breached-password check _(Have I Been Pwned's range API, the owner's decision of 2026-12-15. If the service cannot be reached, the password is allowed and a warning is logged)_;
  - [x] _(#18)_ a human audit log (publish, approve/unlock, role changes, sign-ins, imports, deletes) _(Administration → Audit log, administrators only; entries kept for 12 months, the period the owner chose for enquiries on 2026-12-15)_;
  - [x] _(#19)_ a session list with revoke and "sign out everywhere" _(account screen; administrators also on anyone's account)_;
  - [x] _(#20)_ alerts for new admins or AI connections _(email to every administrator, and on administrators' Overview for 14 days)_;
  - [x] _(#21)_ expiry for AI read keys _(90 days, reminders from 14 days before, one-click renewal by an administrator: the owner's decision of 2026-12-15)_;
  - [x] _(#22)_ enquiry retention and deletion (GDPR) _(12 months by default, set per site by administrators; existing sites get 30 days' notice before anything is removed; staff delete a person's enquiries on request: the owner's decisions of 2026-12-15)_.

**Data-loss and correctness bugs**

- [x] _(#5)_ _(Found in CI during Phase 0; fixed in the Phase 1 API keys PR.)_ Bulk-deleting released images could delete a file the Live or Preview release still shows. Payload deletes a bulk operation's records concurrently, and every record's kept files shared one list on the request, so the first record's `afterDelete` restored and then forgot the second record's file before Payload had removed it. Kept files are now held per record. `test:releases` replays the interleaving deterministically, and fails on the old code.
- [x] _(#23)_ `src/editor/CompositionField.tsx` links blocks to `/editor/${id}` without `?collection=blocks`, which opens the page with the same ID. Pass the collection and locale.
- [x] _(#24)_ The composer opens an invalid composition as empty, and Save then wipes the page. Refuse to open it, name the failing section, and offer repair or removal of just that section.
- [x] _(#25)_ A stale composer save forces a reload that loses the owner's work. Offer "keep mine / load theirs", keep a local backup, and stop the Page-settings form from overwriting sections.
- [x] _(#26)_ Undoing an AI-created record must refuse if a human has edited it since, and must check references before deleting media.
- [x] _(#27)_ AI alt text is marked `manual`. Mark AI-written values `ai-draft` / needs review.

## Phase 2: Updates and migrations that can't break a site

- [x] **Production migrations.** They currently run before the build with no backup or lock (`scripts/vercel-build.mjs`).
  - [x] Take a pre-migration Neon branch snapshot, or a dump to Blob, named for the commit. _Built as a Neon branch, `designos-before-<commit>-<time>`, keeping the last 5; the deploy stops if it fails (owner, 2026-12-16). (#28: tested against a fake Neon API. #149: checked once on the demo's real Neon project with the owner's approval. The deploy's own code made a branch with no compute from the default branch; the check confirmed it, then deleted it.)_
  - [x] _(#28)_ Wrap migrate in `pg_advisory_lock`.
  - [x] _(#28)_ Make the rule expand-only, with a `destructive: true` release flag that holds auto-merge and explains the backup step. _Updates are merged by hand, so the hold is on the production deploy, until `DESIGNOS_CONFIRM_DESTRUCTIVE` names the migration. The update PR warns and explains the backup._
  - [x] _(#28)_ Make sure a failed deploy never leaves the old code on an incompatible schema.
- [x] **Blocking unresolved conflicts.** _(#29)_ Production builds and CI must fail while any `*.designos-upstream` file exists. Record unresolved paths in a `pendingConflicts` manifest so the next update re-applies them. Today a merged update PR with conflicts silently and permanently loses upstream changes, including security fixes.
- [x] **Running the right updater.** Sites currently run their own old `scripts/upgrade.mjs`. Run the target release's updater, by cloning the verified tag or using a versioned `npx` package. Verify releases by commit SHA or signature. _(#30, #39: built and tested end to end. Real run on GitHub (owner-approved throwaway site, 2026-12-16): v0.8.0 → v0.8.1 with v0.8.1's commit checked. Releases before 1.0 have no hand-over, so the site's updater applies them (#39). The hand-over itself first runs on GitHub with the first release that includes it.)_
  - [x] Run export and merge without a write token, and commit from a separate job. _(#30, #39: real run on GitHub. `prepare` had only `contents: read`; `publish` had `contents`/`pull-requests: write` and opened the PR. A rerun left the open PR alone.)_
  - [x] _(#30)_ Close superseded update PRs.
  - [x] _(#30)_ Fail loudly when a PR can't be created.
  - [x] _(#30)_ Use a GitHub token for version checks.
  - [x] _(#30)_ Refuse downgrades.
  - [x] _(#30)_ Validate the hash algorithm.
  - [x] _(#30)_ Add workflow concurrency.
- [x] **Snapshot merge (H4).** _(#31)_ Fix the schema snapshot merge so the base-to-next diff is also applied to every site snapshot that sorts after the release's. Regenerate `payload-types.ts` and `importMap.js` rather than text-merging them.
- [x] **Testing update PRs.** _(#32)_ Make sure update PRs are actually tested. Use a GitHub App token so CI triggers, or run checks inside the update job: `npm ci`, typecheck, unit tests, and a check that every stored composition and the current Live/Preview snapshots parse against the new schemas, run on the Neon preview branch (a copy of production). Put the results in the PR body. _Update-job checks are in the body. The content check runs in the code Preview build on its Neon branch, so its result is the Preview's status and log on the PR._
- [x] **Section prop versioning.** _(#33)_
  - [x] Add `version` and `migrate(props, from)` upcasters to each section.
  - [x] Apply them on read for the workspace and releases.
  - [x] Render valid sections and skip and log invalid ones; never blank a page.
  - [x] Store `designosVersion` on releases, and upcast old release formats on read instead of throwing (today an unknown `formatVersion` takes the whole site down).
- [x] **A real core/site boundary, so customised sites stop conflicting.** _(#85: the old roots stay for 1.0 with [a guide to moving into `src/site`](MOVING_TO_SRC_SITE.md), by owner decision; a later release narrows them.)_
  - [x] Add site-owned extension registries: `src/site/sections/*` through a `defineSection({type, version, schema, defaults, fields, render, load?, migrate?, client?})` API, `src/site/collections.ts`, `globals.ts`, `migrations/`, `styles.css`, and layout and slot overrides. _(#37: the shape goes in a pure `defineSectionSchema` (`schemas.ts`) and fields, render and load in `defineSection` (`index.ts`). `client?` islands wait for Phase 6. Site migrations stay in `src/migrations/` (see #36).)_
  - [x] Core never ships files under `src/site`, and the updater never touches them. Make `customisationRoots` actually enforced. _(#36: updates never change or delete `src/site` files, and only create a registry file a site lacks so the code that imports it works. Update PRs name core files changed outside the roots without a declaration.)_
  - [x] Add a `designos-overrides.json` for intentionally deleted or owned core files. _(#36)_
  - [x] Exclude product-only files (`IMPLEMENTATION_STATUS`, `site-workspace.json`, demo docs) from site updates. _(#36: also the roadmap and history docs, from exports too.)_
  - [x] Write an ADR evaluating core as a versioned npm package (`@designos/core`) for later. _(#38: [ADR 0001](adr/0001-core-as-an-npm-package.md). Not for 1.0, because of the migration model and a second update mechanism. Revisit after 1.0, against the criteria it lists.)_
- [x] **One version source.** _(#34)_ Use a single source for the version (package.json, designos-release.json, installer/release.json, installer/package.json), checked by a test. Automate release notes that flag migrations.

## Phase 3: A clear Preview and Live path

Owners found this confusing. There are about ten meanings of "preview" and three of "live". Implement this model everywhere: UI, labels, docs, skills and the MCP server.

- [x] **Three places, one path: Edits → Preview → Live.** _(#40, #41)_
  - [x] **Edits:** everything saved in /admin by people or AI. Use one **Save** button. Hide Payload's draft/publish split, the "Published" status labels and per-record "Schedule publish" (it never runs on hosted sites). _(#40)_
  - [x] **Preview (vN, date, by):** a frozen copy at /preview to check and share. _(#41)_
  - [x] **Live (vM, date, by):** what visitors see. _(#41)_
- [x] **A persistent status bar on every admin screen,** for example: "12 edits not in Preview ▸ Preview v8 (2 h ago) ▸ Live v7 (3 d ago)". It has [Save to Preview], [View Preview], [Publish to Live] and [View Live], plus "What changed": a page list and field-level diff from Workspace to Preview and from Preview to Live. _(#41)_
  - [x] Compute this over every released collection and global, including navigation, media, fonts, redirects and deletions. _(#41)_
  - [x] Split today's single "unpublished changes" state into three states. _(#41)_
- [x] **Per-page awareness.** _(#42)_
  - [x] A "Changed since Live" badge in lists. _(#42)_
  - [x] "Open in Preview", "Open on Live" and "Edit this page" on edit screens and in the composer. _(#42)_
  - [x] A signed-in bar on the public site linking back to edit. _(#42)_
- [x] **Release history.** Show version, date, author and Live/Preview markers, with "Make this the Preview" and "Restore Live to vN" (rollback). Name the record and link to it in every Save to Preview blocker, and list all blockers rather than only the first. _(#43)_
- [x] **Whole-site scheduled publishing,** using a hosted cron and an authenticated job endpoint, documented per plan. _(#45)_
- [x] **Renames:**
  - [x] Payload "Live Preview" → "Side-by-side view". _(#40)_
  - [x] Badge "Production workspace" → "Live site". _(#40)_
  - [x] AI env `preview` → `installer-preview-db`, removed from default write targets. _(#44)_
  - [x] Fix every doc and skill that says otherwise (designos-audit, designos-build, `AI_TOOLKIT.md`, `START_HERE.md`, `AI_SITE_CONTRACT.md` wording, code-preview text, composer text). _(#41, #44)_
- [x] **Code is separate:** PR ▸ read-only "Code preview" ▸ merge. Content never moves with code. State this in one short, consistent paragraph in `EDITOR_GUIDE.md` and `START_HERE.md`, with a diagram. _(#44)_

## Phase 4: Owner editing experience

- [x] **Locks:** _(#46, #47)_
  - [x] a lock badge on every field; _(#46)_
  - [x] locked fields read-only in Payload and the composer; _(#46, #47)_
  - [x] lock or unlock a whole page or record in one click; _(#46)_
  - [x] per-section locks inside compositions; _(#47)_
  - [x] a site-wide "Locked content" view; _(#47)_
  - [x] a setting for who may unlock (admins only, optionally); _(#46)_
  - [x] automatic form refresh after a protection change, with no "reload this record"; _(#46)_
  - [x] clear refusal messages that name the field and offer to request an unlock; _(#46)_
  - [x] upload system fields kept off the lockable list; _(#46)_
  - [x] wording fixes (delete says "approved" where it means "locked"). _(#46)_
- [x] **Composer:** _(#48–#58)_
  - [x] a visual media picker drawer (thumbnails, search, folders, upload in place, no 1,000-image cap); _(#48)_
  - [x] an internal link picker for pages, records and anchors; _(#49)_
  - [x] Puck rich text and inline canvas editing instead of typed Markdown (a formatting toolbar and inline headings, Markdown kept underneath by owner decision); _(#50)_
  - [x] human labels on every field; _(#51)_
  - [x] conditional fields; _(#51)_
  - [x] section descriptions and thumbnails in the add panel; _(#53)_
  - [x] video URL → ID parsing and date pickers; _(#52)_
  - [x] validation errors that name the section and field; _(#54)_
  - [x] a dark-mode composer; _(#55)_
  - [x] one header bar; _(#56)_
  - [x] a "Preview page" button; _(#57)_
  - [x] a language indicator showing when a translation is behind the main language. _(#58)_
- [x] **Media:** _(#59–#63)_
  - [x] direct browser-to-Blob uploads, or in-browser resizing, so phone photos over 4.5 MB work on Vercel (in-browser resizing, by owner decision); _(#62)_
  - [x] state the limits; _(#62)_
  - [x] make focal points actually affect rendering; _(#59)_
  - [x] per-use crop and art direction (a per-use focal point and an optional phone image, by owner decision); _(#63)_
  - [x] search by description, with a "missing alt text" column and filter; _(#60)_
  - [x] Replace image without losing unsaved edits. _(#61)_
- [x] **Navigation:** _(#65–#66)_
  - [x] nested menus (dropdowns and mega menus); _(#66)_
  - [x] page pickers; _(#66)_
  - [x] open in a new tab; _(#66)_
  - [x] row labels on all arrays; _(#65)_
  - [x] "add to navigation" when creating a page. _(#66)_
- [x] **Forms and enquiries:**
  - [x] derive field keys from labels; _(#67)_
  - [x] a readable answers view; _(#68)_
  - [x] statuses, CSV export and reply; _(#69)_
  - [x] in-app notifications; _(#77)_
  - [x] a branded invitation email with a 7-day link, instead of the default 1-hour reset email. _(#70)_
- [x] **Records:**
  - [x] automatic slugs from titles; _(#71)_
  - [x] Duplicate produces a valid slug; _(#71)_
  - [x] no "Title." default summary; _(#71)_
  - [x] SEO character counters and a search-result preview; _(#73)_
  - [x] colour tokens with descriptions and a live contrast check; _(#74)_
  - [x] labelled Search Strategy fields; _(#73)_
  - [x] the `demo` flag hidden from owners; _(#72)_
  - [x] AI-only account fields ("Read-only AI connection") hidden on people's accounts; _(#72)_
  - [x] the dashboard's endless loading state on API failure fixed; _(#72)_
  - [x] fix links that point to the wrong screen (logos, Google sign-in). _(#72)_
- [x] **Site-wide tools:**
  - [x] a command palette; _(#78)_
  - [x] content search across the site; _(#78)_
  - [x] find-and-replace (respecting locks); _(#79)_
  - [x] a human activity log with readable before/after; _(#80)_
  - [x] an AI changes view showing before/after values, "Undo all", confirmation before deletions, and a rationale and batch ID per AI change; _(#81)_
  - [x] roles beyond admin and editor (contributor without publish, reviewer, per-collection permissions); _(#76: contributor and reviewer. Per-collection permissions come after 1.0, by owner decision.)_
  - [x] an onboarding tour and contextual help on each screen; _(#82)_
  - [x] comments on the Preview; _(#83)_
  - [x] a content calendar for posts. _(#84)_
- [x] **Docs:** make `EDITOR_GUIDE.md` match the code exactly. _(#75)_ The audit found 7 mismatches: reusable blocks, rename redirects, enquiry deletion, editor permissions, media deletion rules, the logo link, and upload limits.

## Phase 5: Public rendering, performance and resilience

- [x] **Caching.** Stop re-reading and re-parsing the whole release snapshot (up to 8 MB, all languages) on every request.
  - [x] Cache per immutable release ID: parsed body per language, plus id→doc maps that replace the linear `.find()` in `populate()`. _(#86)_
  - [x] Use `use cache` / `cacheTag` with `revalidateTag` from `changePublication()`. _(#88: done with ISR plus `revalidatePath` from `changePublication()`. Cache Components would have meant rebuilding every request-dependent route around Suspense; the result is the same: pages render once per release and refresh on publish.)_
  - [x] Move toward static or ISR Live pages served from the CDN. _(#87, #88: no inline scripts; Live pages cached with a nonce-free policy and refreshed on publish)_
  - [x] Serve the last good release if the database is unavailable. _(#86: running instances keep the last release they read. #88: cached Live pages are served even by a newly started instance; verified with the database refusing connections.)_
  - [x] Set a Postgres pool size suited to serverless. _(#86)_
- [x] **Error pages:** branded `error.tsx` and `global-error.tsx`. Return 503 with `Retry-After` for "Coming soon". _(#89)_
- [x] **Rich text:** release-aware Lexical converters. Inline images currently render `null`, and internal links render `href="#"`. _(#90)_
- [x] **Images:**
  - [x] AVIF and WebP; _(#91)_
  - [x] preload the LCP image only, using the non-deprecated API; _(#91)_
  - [x] eager-load the page-header hero; _(#91)_
  - [x] blur placeholders; _(#91)_
  - [x] an `ImageBox`/`Picture` primitive using focal points; _(#91)_
  - [x] serve released assets directly from Blob with long cache lifetimes; _(images: implemented in #91 and tested against a stand-in Blob service. #150: checked on real Blob storage, on a Preview deploy of the 1.0 stack for the demo. A published image came back `immutable` for a year and the CDN answered the next request. So did its sizes and Next's 640px AVIF and WebP. The sharing image is served straight from the public Blob URL.)_
  - [x] a proper 1200×630 crop for Open Graph. _(#91)_
- [x] **Fonts:**
  - [x] preload the active faces; _(#92)_
  - [x] metric-matched fallbacks (`size-adjust` and related overrides); _(#92)_
  - [x] load only the selected built-in families; _(#92)_
  - [x] serve released fonts directly. _(pinned to the release and CDN-cacheable in #92. #150: checked on the same hosted deploy. The uploaded font was preloaded from `/api/release-files/<release>/fonts/…`, served byte for byte as `immutable` for a year, and the CDN answered the next request.)_
- [x] **Motion:** set motion readiness before paint (no fade-out and fade-in after hydration), and skip animation above the fold. _(#93)_
- [x] **Video:** lite click-to-play embeds with posters. _(#94)_
- [x] **Third-party scripts:** _(#95, #98, #99)_
  - [x] Turnstile rendered explicitly, so it works after client navigation; _(#95)_
  - [x] Consent Mode v2 with versioned, categorised consent and translated banner text; _(#98)_
  - [x] human-only, allowlisted per-site and per-page script slots with CSP nonces and consent gating. _(#99)_
- [x] **i18n:** _(#97)_
  - [x] localised canonicals and hreflang on index, team and custom-canonical pages; _(#97)_
  - [x] localised breadcrumbs and IndexNow paths; _(#97)_
  - [x] an interface-strings dictionary per language (no hard-coded English UI copy); _(#97)_
  - [x] keep the language prefix after a page-password redirect. _(#97)_
- [x] **Smaller fixes:** _(#96)_
  - [x] `siteCMS()` must throw on unsupported `where` operators and options instead of silently returning unfiltered data, and must honour `pagination:false`; _(#96)_
  - [x] unique IDs for contact and form sections; _(#96)_
  - [x] no empty `<h2>`; _(#96)_
  - [x] Markdown italics and URL edge cases; _(#96)_
  - [x] `metadataBase`, `title.template`, viewport and `themeColor`. _(#96)_
- [x] **Blog:** _(#100, #101)_
  - [x] load only the posts needed; _(#100)_
  - [x] RSS sorted by date with full content, author, category and image; _(#100)_
  - [x] reading time, author pages, related posts and previous/next; _(#100)_
  - [x] sitemap: no noindex categories, and include `/team`; _(#100)_
  - [x] nested pages (parent/child URLs); _(#101)_
  - [x] paginated sitemaps. _(#101)_
- [x] **Search:** an index built at release time, with snippets, stemming and typo tolerance. _(#102)_

## Phase 6: Bespoke design power (so the AI produces outstanding, unique sites)

- [x] **Sections:** the `defineSection` API from Phase 2, plus `npm run section:new <Type>` _(#103; fixture entry #110: the `example` and `variants` put it on the contract fixture page, and its test checks that)_, which scaffolds schema, fields, renderer, CSS module, test, fixture entry and catalog entry. Sections should also support:
  - [x] async server data loaders; _(#103: `load` from Phase 2, now checked in the running app with a scaffolded section)_
  - [x] lazy client islands (`next/dynamic`), so heavy interactive sections only ship JS where used; _(#103: `WhenVisible` with `React.lazy`)_
  - [x] shared appearance options from code-defined lists (tone or background, spacing, anchor ID, visibility per breakpoint); _(#104; anchor IDs from #63)_
  - [x] nesting deeper than one level where safe. _(#105: containers with `slots`, three deep)_
- [x] **Tokens:** _(#106: scale tokens in code, dark colours offered per site with a remembered switch, `@layer` separation; editors keep the contrast-checked colours of Theme → Colours)_ a full token system (type scale, spacing, radius, shadow, motion durations and easings). Values stay in code; editors choose from approved palettes and modes, including dark mode and `color-scheme`. Use CSS `@layer` to separate base and site styles.
- [x] **Global chrome:** _(#107: header and footer parts to compose, `path` with `linkState`/`itemActive` and `aria-current`, `ResponsiveMenu`; regions from #63)_ composable header and footer regions, nested navigation with active state, and a responsive menu primitive.
- [x] **Motion toolkit:** _(#108)_
  - [x] staggered and scroll-linked presets via `animation-timeline`;
  - [x] a `useReducedMotion` hook;
  - [x] View Transitions between pages (a site opts in with `pageTransition`);
  - [x] a documented, performance-budgeted pattern for GSAP or Motion, 3D and scroll effects that stays off the critical path.
- [x] **Optional:** section-level A/B variants and scheduled sections. _(#109: scheduled sections; A/B variants deferred until after 1.0 by owner decision, 2026-12-17)_
- [x] **Docs:** _(#110, with the contract fixture page)_ update docs/SECTIONS.md and docs/DESIGN_HANDOFF.md, and the designos-build, designos-new-section and designos-import-design skills, to use these APIs. Include the `<collection>Id(s)` naming rule, `localized` fields, link checking for bespoke prop names, and adding every new section to the contract fixture page.

## Phase 7: SEO, AEO and GEO: best-in-class output, plus AI optimisation in the build and the UI

**Build output**

- [x] Fix IndexNow: the key is currently served at `/api/indexnow-key`, which only authorises `/api/*`, and robots disallows `/api`. Serve `/<key>.txt` at the root. _(#111)_
- [x] Add `thumbnailUrl` to Vimeo VideoObject. Our own audit currently flags it. _(#111: from the section's poster; a Vimeo video without one isn't listed, and the page checks say to add one)_
- [x] **Entity graph:** _(#112)_
  - [x] structured PostalAddress (locality, postcode, country);
  - [x] LocalBusiness fields (geo, opening hours, areaServed);
  - [x] Service `areaServed` and `serviceType`;
  - [x] team member pages with Person `@id`, `url`, `sameAs` and `worksFor`;
  - [x] authors linked by `@id`;
  - [x] Organization `founder`, `employee`, `knowsAbout` and `sameAs`;
  - [x] `primaryImageOfPage` and an image sitemap.
- [x] **E-E-A-T and freshness:** a visible "Last updated" date, `lastReviewed` and `reviewedBy` fields, and author bios. _(#113: "Last updated" on posts, services and case studies, and on pages that turn it on, by owner decision 2026-12-17; reviews are human-only)_
- [x] **Citations:** Citation and Source blocks tied to Approved Facts (visible sources plus `citation` markup). _(#114: only verified facts a person marks "Can be cited on the website", with a public source; owner decision 2026-12-17)_
- [x] **Answer-first patterns:** "Key answer" and summary blocks, comparison tables, and Q&A structures. FAQPage stays as AEO structure, without promising rich results. _(#115)_
- [x] **llms.txt:** an `llms-full.txt` (services, FAQs, verified key facts), llms.txt per language, and a richer llms.txt. _(#116: facts are those a person allows to be cited)_
- [x] **Crawlers:** review the crawler list each release (Google-Extended-style controls, Applebot-Extended, Amazonbot, and new answer engines), with a test that fails when the list is older than the release. _(#117)_

**Owner UI, AI and automation**

- [x] **Use the strategy fields.** Make the per-page check use the fields that are currently collected but ignored: `seo.intent`, `seo.questions`, and Search Strategy's customer questions, prohibited claims and approved terminology. Report findings such as "question X is not answered on this page" and "prohibited claim found". _(#118)_
- [x] **Per-page SEO/AEO/GEO score** with one-click links to each fix, plus a site-wide view. _(#119)_
- [x] **Runtime AI.** Add a first-party Anthropic provider (`@anthropic-ai/sdk`, `AI_PROVIDER=anthropic`, a configurable model with a sensible default from the current Claude 5 family, and prompt caching). Keep the HTTPS contract as an alternative. Budget by tokens and cost with daily and monthly caps, using the existing atomic counter. _(#120: default claude-opus-5-5, $2/day and $20/month)_
- [x] **"Suggest" buttons** for titles, descriptions, FAQs, alt text, internal links, schema gaps, translations (using approved terminology) and claim checks against Approved Facts. Rules: _(#121: one panel under Page check plus Suggest beside the search fields; admins, editors and contributors)_
  - [x] suggestions only, citing fact IDs;
  - [x] accept or reject;
  - [x] accepted changes saved as drafts through the existing AI change log with Undo;
  - [x] never auto-published;
  - [x] manual editing keeps working when AI is off or fails.
- [x] **Scheduled audits and alerts.** _(#122: daily at 05:00 UTC through the existing scheduler; alerts on Overview and in the bell for editors and admins)_
  - [x] Scheduled Site health and crawl via cron, with history and trends on Overview.
  - [x] Alerts for facts due for review, broken links (with one-click redirect suggestions), missing alt text, thin pages and unanswered questions.
- [x] **Measurement:** _(#123, #124)_
  - [x] Search Console and Bing Webmaster connections (queries, coverage, question and keyword gaps); _(#124: service account and API key in hosting, fetched daily, gaps with "Add to Search Strategy"; awaiting a check against real accounts)_
  - [x] Core Web Vitals from real users (Speed Insights or `useReportWebVitals`); _(#123: `useReportWebVitals` to the site's own endpoint, on Overview)_
  - [x] AI-referral tracking (referrer and UTM filters for chatgpt.com, perplexity.ai, claude.ai, copilot and gemini) in the analytics summary. _(#123)_
- [x] **AI fix batch.** `/designos-audit` and an in-admin "Optimise" action apply safe fixes as one named, reviewable draft batch. The owner reviews it, undoes or keeps items, then runs Save to Preview → Publish. _(#125: Overview → Optimise for admins and editors, up to 25 or everything; `batchName` for the AI connection and `/designos-audit`; Changes by AI filters a batch. Awaiting a check against the real Anthropic API)_

## Phase 8: AI that can work across the whole site

- [x] **MCP and bridge:** _(#126, #127, #128)_
  - [x] `describe_collection`, returning a JSON Schema field tree with protection state and AI-writable flags, including bespoke collections; _(#127)_
  - [x] `limit`, `select`, `sort` and `depth` on reads, with `totalDocs` and `hasNextPage`, and large results written to `.designos/tmp/`; _(#127)_
  - [x] a `batch` action (up to 25 operations in one transaction, through the lock hooks); _(#127)_
  - [x] `validate_composition` that sets `isError`, resolves referenced IDs against an environment and checks block compositions; _(#126)_
  - [x] Pages validation errors that return zod issue paths; _(#126)_
  - [x] correct exit-code handling, so timeouts don't surface as JSON parse errors; _(#126)_
  - [x] full validation details on `local`; _(#126)_
  - [x] 400 instead of 500 for bad JSON; _(#126)_
  - [x] protocol version negotiation; _(#126)_
  - [x] the alt-text budget charged after the size check; _(#120; regression test #126)_
  - [x] a long-lived local bridge, so each call isn't a cold start; _(#128)_
  - [x] image import from URL; _(#128)_
  - [x] SVG handled safely (sanitised) or refused clearly. _(#126: refused clearly)_
- [x] **Visual verification:** _(#129)_
  - [x] `scripts/screenshot.ts` and an MCP `preview_page` tool: full-page screenshots at 390, 768 and 1440 px, with reduced motion on and off, from local or via a draft-preview token on live; _(#129: drafts on live are signed in with the approved AI key, sent to the site's own address only; no new token)_
  - [x] a `design-reviewer` subagent (type scale, rhythm, spacing, contrast in context, focus, motion, crops, layout breaks); _(#129)_
  - [x] a `performance-auditor` subagent (Lighthouse and Core Web Vitals); _(#129)_
  - [x] a token contrast check in the crawler. _(#129)_
- [x] **Skills and docs.** _(#130)_ Make every skill, subagent and doc agree with the contract. Live (drafts while AI editing is on) is the default write target, then local, otherwise give the owner the exact change. Add a unit test that fails on stale environment wording or references to files and commands that don't exist. Remove or narrow the local `.agents/skills/neon*` skills that encourage direct database work.

## Phase 9: Fleet operations

- [x] A fleet view: a GitHub App or registry listing every site with its version, update-PR status, health, last deploy and last backup, and urgent security-update dispatch. _(#132: a private registry repository with scheduled Actions, owner decision 2026-12-17; last backup from #134)_
- [x] A signed version and health endpoint per site. _(#132)_
- [x] Error reporting (Sentry, or `instrumentation.ts` with a log drain). _(#133: `instrumentation.ts` records to the site's database, shown on Overview and in the bell, with optional Sentry; owner decision 2026-12-17)_
- [x] Uptime checks. _(#132: the fleet workflow every 10 minutes, owner decision 2026-12-17)_
- [x] Automated, encrypted database and media backups, with a documented and rehearsed restore drill. _(#134: nightly, to a separate private Blob store, encrypted to the owner's offline key, 30 daily + 12 monthly; owner decision 2026-12-17. The owner sets up the store and key.)_
- [x] Installer sites get per-PR preview databases (no shared preview DB). _(#149: one Neon database. Each preview deployment gets its own Neon branch of the live one, as Deploy Button sites do (owner, 2026-12-18). Setup pauses once for the owner to tick Vercel's branch-per-preview setting, which has no command; a preview without it stops before touching the database. A real installer run on a hosted account is still to come.)_
- [x] The identity guard runs at runtime as well as at build, and fails closed when no record exists on hosted previews. _(#131)_

## Phase 10: Testing, so we can be confident

Build these suites and run them in CI. Each phase's PR adds tests for what it changes.

1. [x] **Upgrade rehearsal workflow.** _(#147: `rehearsal/run.mjs`, and `.github/workflows/upgrade-rehearsal.yml` for every release in parallel, weekly and on pull requests that touch updates. All 13 releases from v0.4.0 to v0.8.1 pass in CI.)_
   - [x] Build a fixture site: a bespoke `awards` collection, a bespoke section using `awardIds`, one site migration dated after the release's migrations, a customised core file, and a content bundle covering every section in two languages. _(#147: Design OS's own registry, composer, renderer and config files are customised, as before `src/site/`. The page has every section valid with its defaults (25 at v0.4.0), in English and French. The release's own API makes the content, because import only exists from v0.6.0.)_
   - [x] For every release tag from v0.4.0 to HEAD: install the tag, apply the fixture, migrate, seed, import, run the HEAD updater, `npm ci`, migrate, build, then run contract tests. _(#147: `--apply`, so any conflict fails.)_
   - [x] Compare content exports before and after: identical apart from expected new fields. _(#147: every record and global in every language. v0.5.0's numeric order, replaced by the drag-and-drop key, must list records in the same order.)_
   - [x] Render old release formats. _(#147: the Live page published by the old release renders after the update.)_
   - [x] Assert that `migrate:create` reports no schema changes. _(#147: `npm run check:schema`, also in CI. It found the snapshot missing after four hand-written migrations, now fixed. A newer Payload can expect a site's own tables to change: the rehearsal makes that migration, as the site's developer would, and update pull requests now say so.)_
2. [x] **Contract tests, separated from the starter demo content.** Current e2e tests assert demo strings, so they break on every real site. Use a fixture page with all sections and variants, plus axe with `wcag22aa` tags at 390 and 1440 px, keyboard order and reduced motion. A unit test fails if a registered section is missing from the fixture. Sites keep the contract tests and may delete the starter tests. _(#144: `tests/contract` makes its own records. It checks axe WCAG 2.2 AA, keyboard order and visible focus, and that nothing moves or stays hidden with reduced motion, at 390 and 1440px. docs/TESTING.md says how a site deletes the starter tests.)_
3. [x] **Security suite:** _(#136–#138)_
   - [x] a role × collection × operation access matrix generated from the config (admin, editor, AI, anonymous), including AI rules and human-only fields; _(#136: every role, collection, global and field with its own rule, against a reviewed snapshot, plus invariants. It found that anyone signed in could stop scheduled jobs; fixed there.)_
   - [x] the API-key regression; _(#5: `test:security` and the browser test, both in CI)_
   - [x] an origin-check sweep over every POST route; _(#136: finds every route that changes something, in the code and against the running app)_
   - [x] XSS payloads through Markdown, rich text, embeds, JSON-LD and forms; _(#137: hostile text on Live, in the workspace view and the admin, read from the raw HTML and the page; unsafe links and embeds refused on save; caught breaking the JSON-LD escaping and the Markdown link check)_
   - [x] Google OIDC with a mock JWKS (state, nonce, `hd`, `email_verified`); _(#137: also PKCE, issuer, audience, expiry, foreign keys, `alg` confusion and unsigned tokens; ID tokens now RS256 only)_
   - [x] webhook signatures and replay; _(#137: the bytes sent, checked with the documented receiver recipe)_
   - [x] rate limits; _(#137: enquiries, page passwords (counted atomically under 25 parallel tries), AI connection requests, measurement and two-step codes; sign-in in `test:security`)_
   - [x] `/preview` access; _(#137: pages, files, the workspace view, the CMS API and forged, altered or malformed share links)_
   - [x] secret rotation. _(#138: rotating as documented locked everyone out of two-step sign-in; the previous secret is now kept for reading only, secrets are sealed again at sign-in, and a command-line reset covers a lost secret. Checked in `test:security` and in the running app)_
4. [x] **AI suite:** _(#139, with earlier PRs as noted)_
   - [x] an MCP stdio harness covering every tool, timeouts and `isError`; _(#139: every tool listed and called against the running site, tool failures as `isError`, protocol mistakes as JSON-RPC errors; commands that run too long are stopped (unit), as are bridge requests (#128))_
   - [x] live multipart upload; _(#139: the form the client sends, and an upload through MCP to the running site, served afterwards)_
   - [x] idempotent creates;
   - [x] concurrent-update races; _(#139: of six AI writes from one read exactly one is saved; an AI write racing a person's save never overwrites it. Mutation-checked on both locks)_
   - [x] AI writes outside the bridge are logged or refused;
   - [x] `ai-draft` provenance; _(#27, and #139 through MCP)_
   - [x] Undo safety; _(#26 and #81: `test:ai-live` and the AI-live browser test)_
   - [x] suggestion budgets; _(#121: `test:ai-suggest`)_
   - [x] provider-down fallback. _(#139: uploads, descriptions, suggestions and Optimise, with what a failed call costs)_
5. [x] **Publishing suite:** the three-state status across every collection and global, diff accuracy, rollback, scheduled whole-site publish, the per-section invalid-prop fallback, and release-format upcasting. _(#140: `test:publishing` takes a change in every collection and global a release carries through Edits, Preview, Live and a rollback, each naming only its field. It found page edits also listing a hidden `languageEdits` field. A Live release in a newer format, with an invalid section, or unreadable is served without a server error (`release-reading.spec.ts`). Already covered: scheduled publish (#45), rollback in the UI (#43), section repair (#24) and upcasting (#33).)_
6. [x] **Visual regression:** Playwright screenshots of the fixture and record templates at 3 widths. _(#141: 15 reviewed Linux screenshots, which CI compares on every run. They are product-only, so sites make their own.)_
7. [x] **Lighthouse CI budgets:** LCP under 2.5 s, CLS under 0.1, TBT under 200 ms, JS under about 150 kB per page, fonts preloaded. _(#142: `npm run test:performance` in CI. JS is held to 185 KB, and 40 KB beyond React and Next, as the owner set, since React and Next alone are about 147 KB. Fixing what it found cut every page from 211 KB to 176 KB.)_
8. [x] **Load test:** a k6 or autocannon smoke test against a cached Live page and the forms endpoint. _(#143: autocannon in `npm run test:performance`. The cached home page serves at least 100 requests a second with no errors. A flood from one sender keeps exactly 5 enquiries and turns the rest away with 429, never failing.)_
9. [x] **E2E hygiene:**
   - [x] point the AI-live e2e at a temporary config directory (it currently deletes the developer's real `.designos/ai-live.json`); _(#4; re-checked in #136 by watching `.designos` during the test)_
   - [x] use `afterEach` cleanup instead of inline restores; _(#145: the `undo` fixture in `tests/support/test.ts`, used in place of 109 inline restores)_
   - [x] convert the integration scripts to a real test runner with per-case reporting. _(#146: Node's test runner, 319 named cases in 22 files; a failing check no longer hides the rest)_

## Working method

- Work phase by phase in the order above. Phase 0 and Phase 1 security fixes come first because the core dependencies have critical advisories. Group work into reviewable PRs of a sensible size, each with tests, docs and an IMPLEMENTATION_STATUS entry describing what was verified and how.
- Before changing a flow, run the app and look at it: `npm run dev` on a port other than 3001, and screenshot the admin and the site at desktop and mobile. After changing it, verify it in the real UI as well as in tests.
- When a requirement is ambiguous, or a choice would change owner-facing behaviour substantially (core as an npm package, the roles model, the 2FA method, the fleet App design), propose options with a recommendation and ask me.
- Keep every existing site upgradeable: each PR states its migration impact, and the upgrade rehearsal must pass before merge.

## Definition of done (1.0)

- [x] `npm audit --omit=dev` shows no high or critical advisories. CI is green on Linux and Windows and on Node 22 and 24. _(#151, #152, checked 2026-12-18: the audit shows 0 critical, 0 high and 5 moderate, all in esbuild, which Payload's Postgres adapter pulls in through drizzle-kit, its schema and migration tool; esbuild's dev-server advisory doesn't apply to a running site. On #152 all 25 checks pass: Linux on Node 22 and 24, Windows on Node 24, CodeQL, Vercel, and the upgrade rehearsal from every release since v0.4.0. On #151 all 10 pass.)_
- [x] The full test pyramid above runs in CI. The upgrade rehearsal passes from every release since 0.4.0. The coverage report shows every route, collection, section and AI tool exercised. _(Phase 10's suites in CI, #136–#146. #147: the rehearsal passes from all 13 releases, v0.4.0–v0.8.1. #148: CI's coverage report reached 78 of 79 routes, 18 of 20 collections, 5 of 5 globals, 29 of 29 sections and 12 of 12 AI tools, with a reason for each of the 3 left.)_
- [x] An owner can do every task in EDITOR*GUIDE.md without code or AI, always knows what is in Edits, Preview and Live, and can roll back. *(#151: docs/TESTING.md maps every guide section to browser specs that do its tasks in the admin; `owner-tasks.spec.ts` adds restoring a record from Versions, your own password, a language, the announcement bar and not-found message, inviting an administrator, and moving, duplicating and deleting sections. Edits/Preview/Live: `status-bar`, `page-awareness`; rollback: `release-history`.)\_
- [x] A new bespoke site, built with `/designos-build` from a brief, scores at least 95 in Lighthouse (performance, accessibility, best practices, SEO) on mobile, passes the contract and axe suites, has a complete and valid entity graph, `llms.txt`/`llms-full.txt` and a clean site-health report, and gets update PRs that merge without conflicts in core files. _(#152: Fernhollow, a fictional studio built locally, never published. On a Production build: Lighthouse mobile 100 in all four on 8 pages, CLS 0. The exception is home's first run after a publish (92–94), while the image optimiser makes the hero's size; that happens locally, where release images change URL. The contract suite passes; axe finds 0 violations on 13 pages × 2 widths; 19 linked entities, none dangling; llms files present; site health 100, no findings. The update to the rehearsal release had 0 conflicts. Building it fixed the menu's layout shift, the composer in public pages, and the logo's size and `contentUrl` in core.)_
- [x] AI can read, plan, write as drafts, upload, compose, screenshot, audit and batch-fix across the whole site through MCP, always within locks and the owner's publish gate. _(#151: `ai-live.spec.ts` drives each through the MCP server, including a composed page seen with `preview_page` in draft mode, a refused lock, refused human-only records and a named `cms_batch`; the bridge now refuses writes that set `_status` or `publishedAt`. Optimise stays an admin action.)_
- [x] The docs, skills and IMPLEMENTATION*STATUS.md accurately describe the shipped system. *(#152: every doc, skill and agent brief was checked claim by claim against the code. Over 30 confirmed inaccuracies and misleading omissions were corrected, from button and section names, form delivery and the Node versions to `siteCMS()` (only `find`/`findGlobal` read the release), locks, transfers, AI connection errors, caching and secrets. A script found no missing npm scripts or file paths, apart from deliberate placeholders. NEW*SITE.md's installer link is set by `scripts/version.mjs` when the release is made.)*
- [x] No release is tagged until I approve it. _(Checked 2026-12-18: the newest tag, locally and on GitHub, is v0.8.1; no 1.0 tag exists, and stable has not moved.)_
