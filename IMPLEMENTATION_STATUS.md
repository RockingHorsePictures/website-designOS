## 0.2.1 — AI connections and installer recovery

The installer now provisions a code-preview AI contributor and a read-only Production AI account. The local bridge authenticates each account, uses normal CMS access and lock hooks, binds private connection files to the site database, and provides check/context/request commands. The admin can export authenticated, credential-free current content and approvals for browser chats. Updated handoffs distinguish local runtime access from browser/cloud context.

Installer failures pause with a named step, reason, recovery instructions and Resume control. GitHub repository access is checked before databases are created; only the selected repository needs permission. Checkpoints survive restarting the installer; browser refresh preserves its session and non-secret details.

Verified locally: additive migration, typecheck, lint, 13 unit tests, 9 installer tests (including restart/resume without duplicate repository creation and CLI false-success detection), AI read-only/locks/publication regression tests, full AI bridge provisioning/check/context/read/write-denial smoke tests, production build, admin accessibility/context download and publishing browser tests, and installer recovery browser test. Full GitHub CI passed for fbc1cd8. The demo Preview deployment dpl_BgWeDxiR9cbueYCSEuVH2QdXQURT is Ready and serves the updated admin at the stable preview alias. RHP received a separate maintenance branch and review PR; its previously missing GitHub/Vercel connection was repaired and independently verified.

# Implementation status

## Scope and current phase

V5 supersedes V4. Phases 1, 2, 2B and 3 are complete within the foundation scope. Version 0.2 extends that foundation through the explicit user requests below. Versions 0.3 and 0.4 add the section library, AI toolkit and platform features. Every public template is neutral verification scaffolding, not a company website design proposal. The visual website design phase for any company begins only on a new explicit instruction.

## Version 0.4 (unreleased, branch `feature/v0.4-platform`, stacked on 0.3) — platform

Requested by the owner on 2026-09-30:

- an overhauled, animated admin experience;
- simple installation and updates (Deploy Button; database migrated on deploy; updates as pull requests);
- a review of the contact form and its integrations;
- a security review;
- Google sign-in with a password fallback;
- a Webflow/Framer-class feature set (blog and search, layout power, forms and integrations, multi-language, plus anything else AI can build and control);
- simplified documentation;
- a final audit.

**Added**

- **Languages**: field localization for 26 supported codes; languages switched on per site; `/<code>/` routes; `hreflang`; per-language releases; composer language switching.
- **Blog**: Posts and Categories, index, category pages, RSS, BlogPosting data and a Posts section.
- **Site search**: `/search`.
- **Forms**: a form builder, a Form section, signed webhooks, per-form notifications and redirects, optional Turnstile, and atomic rate limits.
- **New sections**: Columns (nesting), Reusable blocks, Steps, Pricing and Embed (allowlisted providers).
- **Page options and site chrome**: motion presets; page templates; password-protected pages; announcement bar; analytics (Vercel, Plausible, Fathom, Umami, or GA4 behind cookie consent); verification codes and an editable 404 in Site Settings; generated share images.
- **Sign-in and setup**: Google sign-in for invited users (native Payload sessions); `PASSWORD_SIGN_IN`; `/setup` behind `DESIGNOS_SETUP_CODE`, with anonymous first-user registration blocked.
- **Admin**: the Overview dashboard (status, stats, checklist, recent edits, quick actions, New page and Invite dialogs, update banner), a refreshed admin theme with motion (reduced-motion safe), a redesigned sign-in page and a standalone composer.
- **Hosting**: the Deploy Button (Neon + Blob), hosted environment defaults, migrate-on-deploy (the product repository opts in), and the weekly updates Action opening pull requests.
- **Docs**: reorganised into `docs/`, with the new `docs/DEPLOY.md`.

**Security fixes from review**

- Anonymous visitors could list every media file, including internal notes and unreleased uploads. Now only released files are readable, and internal fields are staff-only.
- The contact form's no-JavaScript redirect was an open redirect.
- The session cookie lacked `Secure`. It is now set outside local development.
- No CSP, HSTS or Permissions-Policy. Baseline headers are now sent.
- The form rate limit could be raced and spoofed. It is now atomic and uses platform client-IP headers.
- Login and password reset had no IP throttle. They now do.
- Raw errors were returned from the approval and publication APIs. They are now sanitised.
- AI accounts could edit their own login details, and could set analytics, verification or form delivery fields. All of these are now blocked.
- The starter exporter omitted the 0.3 AI toolkit files. Its allowlist is fixed.

**Migrations**

- `20260930_000010_blog_forms_blocks_access` is additive (including `designos_rate_limits`).
- `20260930_000113_localization` moves translatable columns into `*_locales` tables. It is hand-edited to copy every value first. It was verified on the local database: 129 values in pages, case studies, services, team, media, site settings and navigation matched their pre-migration release copies, with 0 mismatches.
- Deploying it drops old columns, so the previous deployment can error briefly during the switch. Release at a quiet time and confirm Neon backups.

**Final audit fixes**

- Reads in the signed-in workspace preview now always run as the signed-in person. Before, categories, reusable blocks and forms could come back empty when draft mode was off.
- Routes that don't load the Payload config (Google sign-in, page passwords, rate limits) now apply the hosted environment defaults first. Before, derived secrets could differ.
- The Google redirect address now follows the address the person is signing in on (for example a preview URL), not only the configured site address.
- Forms:
  - Forms submit the address the visitor is actually on, so redirects stay in the same language and preview.
  - After-send redirects get the same prefixes.
  - Without JavaScript, errors are shown on return.
  - Workspace previews use the unpublished form.
  - A failed webhook status update no longer fails the submission.
- Editors see password-protected pages in the workspace preview without entering the password.
- The list of released file IDs is cached per publication state. Before, every image request re-queried every release.
- `llms.txt` links, the RSS link and the 404 search form keep the current language and preview.
- Updates:
  - Deploy Button sites (which have no installation file) are compared against the full release tree, not the starter export.
  - Automated update pull requests no longer try to change `.github/workflows` files, which GitHub Actions tokens can't do. They're listed in the pull request for a person to copy.
  - The version is now 0.4.0.
- A reported issue about protected pages being readable through the REST API was checked and is not a bug: anonymous `/api/pages` returns 403.

**Release prerequisites**

- Each release moves the `stable` branch to its tag; the README's Deploy Button clones `stable`.
- The localization migration drops columns. Existing sites should take a Neon backup before deploying 0.4.

## Version 0.3 (unreleased, branch `feature/v0.3-toolkit`) — section library, forms and AI toolkit

Requested by the owner on 2026-09-29: audit and fix the app, make it a complete framework for bespoke AI-built sites that owners can self-manage, add AI auditing (SEO, AEO, GEO, schema, content, structure), orient tooling to Claude (Claude Code, Desktop, Cowork) while staying tool-neutral, and make Claude Design an optional stage. The owner approved a neutral base section library on the condition that it must not steer design; the contract now states "bespoke first".

**Fixes (from a code audit, each verified against the code):**

- Version restore always failed after later edits, because the old approval record was compared; restores now keep current approvals and locks (collections and globals). Regression tests cover restore under a lock.
- AI contributor accounts could verify Approved Facts, approve reference URLs, tick "claims reviewed" and delete records. These are now human-only; AI edits reset a person's approval stamp to default.
- Renaming a published page back to its old slug failed with a redirect loop; stale redirects are removed and chains collapsed.
- IndexNow fired on workspace/draft saves (the local API never sets `req.query.draft`); it now notifies the changed or removed paths when a release goes Live.
- `preview`/`workspace-preview` were accepted as page slugs but unreachable; they are reserved.
- The release asset-retention check loaded every snapshot on each media edit; it is now one JSONB containment query.
- The installer corrupted `.env` values containing `"` (`JSON.stringify` is not reversed by `parseEnv`); quoting now round-trips, and unstorable passwords are refused up front.
- Preview deployments inherited the Production `NEXT_PUBLIC_SERVER_URL`; they now fall back to their own Vercel address.
- First-party media URLs (absolute, via serverURL) crashed `next/image` for local/non-Blob storage; they are served same-origin.
- The alt-text endpoint spent AI budget before validating the request; bootstrap admin creation could race on cold starts; the upgrade planner missed CRLF normalisation for `LICENSE`.

**Added:** 17-section base library with composer fields, pickers for media/records/facts, Markdown-subset text, and `pageHeader: hidden`; Contact sections with an Enquiries collection (spam trap, rate limit, no-JS fallback, optional SMTP notifications, which also enable password reset); Site Settings address/language/organisation type; separate answer-engine crawler toggle; `/llms.txt`; richer JSON-LD (organisation details, three-level breadcrumbs, CreativeWork, FAQPage and VideoObject from visible sections, CollectionPage/ItemList, AboutPage/Person); `html lang`; index/team metadata; section-aware quality checks; admin **Site health**; crawler audit (`npm run audit`); section catalog/validator; MCP server; Claude Code skills and subagents; `local` bridge profile, `ai:health` and image upload; docs/AI_TOOLKIT.md and docs/SECTIONS.md.

**Migration:** `20260929_204851_sections_forms_answer_engines` is additive (new table and columns with defaults). Existing compositions validate unchanged; a unit test pins 0.2 compositions.

**Verified locally (2026-09-29, Windows, embedded PostgreSQL 18):** migration on the existing local database; typecheck, lint, production build; 36 unit tests; 11 installer tests; integration, release and AI-access suites (including new restore, rename, fact-verification, delete and approval-stamp regressions); 10 Playwright scenarios against the production build, including axe on the section library, the composer and Site health; contact form (stored, honeypot, validation, origin rejection, rate limit, no-JS 303); MCP initialize/list/call over stdio; crawler audit against the local site.

**Not yet verified:** GitHub CI and a hosted Preview deployment of this branch (pending push), SMTP delivery with a real provider, Claude Desktop/Cowork registration of the MCP server on a clean machine, and a Claude Design handoff end to end (its bundle format is not publicly specified, so the import skill inspects whatever arrives). No release has been cut; the installer still points to v0.2.1.

**Upgrade note:** sites that already customised `src/editor/registry/*` or `src/components/sections/*` will see upgrade conflicts for review (by design). Keep their section types and props, and merge the new registry structure.

## Version 0.2 — publishing, approvals and independent installations

- One editorial workspace at `/admin`. Save to Preview captures an immutable whole-site snapshot; Publish to Live promotes the reviewed snapshot; Unpublish clears only the Live pointer. Forms and code deployments do not copy or replace Live content. `/preview` is the saved content preview in the same CMS; Vercel branch deployments are separate code-testing environments with separate resources.
- Theme, company settings, navigation and editable collections expose field approval states: default, approved and locked. Human approval controls own state changes. Server hooks reject changes to locked fields, including version restores. AI contributor accounts can edit unlocked fields but cannot unlock or publish. Referenced brand files and retained release files cannot be replaced or deleted through normal CMS operations.
- Admin colours use blue with white/grey in light mode and black/dark grey in dark mode. Native document publication labels now explain that they save to the workspace.
- The browser installer creates an independent private site repository, Vercel project, isolated Production/Preview databases and upload stores, administrator and starting page. Production initially shows Coming soon. Setup is resumable and refuses to overwrite existing unrelated folders or resources. Bootstrap passwords are used locally, never added to deployed environment variables, and removed from local setup files after completion.
- The public product uses the MIT license. Each generated website records hashes of its starting files. The upgrade command reviews upstream changes and stops on conflicts; applying a plan creates a separate branch without deployment, database changes or content replacement.
- Local verification: all migrations applied to a fresh disposable PostgreSQL database; seed and release/lock integration passed; 13 unit tests, seven installer tests and eight browser scenarios passed. Installer tests cover origin/token restrictions, shared-resource rejection before migration, setup completion, blocked deployments, GitHub-app account steps and upgrade conflicts. The production build, lint and type checks passed.
- Installer verification: an isolated private repository and Vercel project were provisioned through the real workflow, with two Neon databases and two Blob stores. Migrations, administrator initialization, Production and code Preview deployments, GitHub connection, bootstrap cleanup, checkpoint resume and the site's completion record succeeded. Browser verification passed on the installed Production site: administrator login, saved Preview, Live publication and unpublication. The smoke test caught a commit-author mismatch; the installer now uses the connected GitHub identity and reports blocked deployments explicitly. Setup screens also passed desktop/mobile and light/dark accessibility checks.
- Hosted app verification: revision 9508307 passed both GitHub CI runs and the hosted admin, font/logo and publishing/lock browser scenarios. Preview database migration passed after a private data snapshot. Temporary editors were removed and existing approval states restored. The demo is left unpublished with a saved content Preview at https://designos-preview-rockinghorse.vercel.app/preview; its admin remains at /admin. Deployment dpl_D8QpdTVdkHPAyiEjYC2ceuE8UsAt contains the verified app changes.
- Public source: RockingHorsePictures/website-designOS is public and a GitHub template. Its default branch was foundation/design-os until 0.4.0, when development moved to `main`. The existing Vercel project's production branch remains main, so publishing the template does not deploy the app into its unconfigured Production environment. All publishable Git history passed a secret scan before changing visibility.
- Current constraints: snapshots support release format 1 and up to 8 MB of content. Assets are conservatively retained by all stored releases; there is no release-pruning UI. Whole-site scheduled publication, email delivery/password reset, managed backups and custom domains remain launch configuration work. Code/database administrators must follow the AI contract; CMS locks cannot sandbox direct infrastructure access.

## Working foundation

- Requested admin presentation refresh: branded login and overview, task shortcuts, compact AI handoff, environment badges, grouped content/assets navigation, modern form/table styling, responsive light/dark presentation and visual colour pickers. These are admin-only changes; the public website remains neutral and no database schema change is required. Type checking, lint, production build and all seven local browser scenarios passed, including light/dark accessibility and mobile overflow checks. Both GitHub CI runs passed for application revision 7e4c03d. Hosted admin and font/logo scenarios passed on the same Preview release using a temporary editor, removed afterward. The asset check now allows bounded remote delivery delay while requiring HTTP 200 and an exact SHA-256 checksum; original settings are restored and test uploads removed.

- One Next.js/Payload application with PostgreSQL, migrations, idempotent demo seed, authenticated admin and administrator/editor roles.
- Structured Pages, Case Studies, Services, Team Members, Clients, Media and Approved Facts; navigation, company settings, semantic theme tokens and Search Profile globals.
- Drafts, versions, publishing/unpublishing, authenticated saved-draft preview, three responsive preview widths, and a constrained Puck composer with Intro, Selected Projects and CTA proof sections. Structured entity records remain in Payload; Puck stores references.
- Advisory quality panel with blockers, warnings and recommendations; evidence review, metadata and structured-data inspection. Invalid composition/URLs block publication. Full semantic claim analysis and exhaustive site crawling are deferred.
- Metadata defaults/overrides, canonical handling, robots/sitemap policies, redirects, structured data, verification hooks and optional best-effort IndexNow. AI provider contracts and opt-in alt-text suggestion infrastructure; runtime AI is disabled until a compatible provider is configured.
- GitHub CI, Vercel preview integration, dedicated Neon preview database and persistent Blob preview media, environment guards and operational documentation.

## Original foundation verification — 2026-09-13

- Fresh local migration and seed passed; Neon preview migration and seed passed.
- TypeScript production build and lint passed. Eleven unit tests passed.
- Integration tests passed for anonymous draft isolation, role escalation denial, unpublishing and scheduled publish/unpublish execution.
- All four browser scenarios passed locally and on the protected hosted Preview: responsive public/navigation/accessibility checks; real admin draft/preview/publish/redirect flow; anonymous API restrictions and noindex; Puck editing and draft/public separation.
- GitHub private repository created and connected to Vercel; both branch and draft-PR CI runs passed, including fresh PostgreSQL migration/seed, integration tests, production build and Linux browser tests. Draft PR: https://github.com/RockingHorsePictures/website-designOS/pull/1.
- Hosted Preview is READY: https://designos-preview-rockinghorse.vercel.app. Editor: /admin. Sign in to Vercel first, then use the CMS credentials in the ignored local file .local/preview-access.txt. Temporary bootstrap environment variables were removed after provisioning.
- Hosted authenticated upload passed. Media record 4 and the exact 274-byte PNG checksum survived replacement of deployment dpl_EgGi1n7DafMtbWfG8YFfV9QLjifi with dpl_6ffGVZbQhKes6ms4eczPF3qEdJHV. Both are Preview builds of application commit 34fb029 on foundation/design-os. Public page, editor and media persistence use real PostgreSQL and Blob storage.
- The hosted job endpoint successfully published and unpublished a persisted test page through authenticated invocation. Automatic clock-driven execution is a launch prerequisite below.
- Vercel's initial-deployment constraint was resolved using the user's explicitly approved, credential-free static bootstrap. Its public alias was removed and verified 404; its hashed URL remains protected. Subsequent branch builds correctly target Preview. Main and existing company production systems remain unchanged. See docs/history/HOSTED_SETUP_REVIEW.md for the audit trail.
- Added and dry-run verified .vercelignore: local databases, credentials, caches and test artifacts are excluded from uploads. Git ignores alone were insufficient for this CLI.

## Architectural decisions affecting later design

- Next.js 16.3.5, Payload packages 3.89.0, React 19.3.0 and Puck 0.23.0, exact versions pinned.
- Payload is the only content source. Shared React section renderers serve the composer and public pages. Registry schemas constrain stored layouts and stable section IDs.
- Semantic colours, approved heading/body fonts and heading/body/emphasis weights are editor-controlled. Font sizes, spacing, motion, grids and responsive behaviour stay in code. The font controls were added by explicit follow-up request; no final website design has begun.
- Dynamic public rendering makes published changes visible without a deployment. Standard Payload live preview refreshes saved drafts; it does not stream unsaved normal-form keystrokes. Puck previews unsaved section changes directly.
- Globals save to the workspace with version history. Version 0.2 captures them together with content in whole-site Preview/Live releases.
- Separate Preview/Production database, storage and signing credentials are required. Current app resources are Preview only; real Production resources and the company application are not deployed. Only the approved static bootstrap occupies Vercel's initial Production slot.

## Known launch prerequisites / deferred scope

- The current Vercel Hobby preview has no automatic scheduled-job worker. The durable job framework is verified locally and through the hosted endpoint; configure an authenticated production scheduler before relying on timed publishing. Vercel Cron only executes in Production and minute intervals require a suitable plan.
- Configure production email delivery/password reset, backups/PITR and independent media recovery; operations documents provide the recovery procedure, not a claim those services are configured.
- Runtime AI, IndexNow and search-engine account integrations require their optional credentials. The full Search Assistant and content intelligence belong to later phases.
- Remaining moderate dependency advisories are in transitive migration tooling; see docs/OPERATIONS.md.

## How a future design agent begins

The subsequent requested foundation extension adds a Font files upload library (WOFF2/WOFF, static or variable faces), custom body/heading font selection and standard weights 100–900, main/inverse logos and a browser icon in Site Settings, and an admin dashboard AI handoff. START_HERE.md and docs/NEW_SITE.md explain where to work and how to export a clean starter for another company. The contract is now linked from AGENTS.md so a new task can discover it without this conversation. No website visual design has begun.

All six local browser flows pass, including font upload and persisted bytes, rejection of a disguised non-font, the Theme sample, public page, composer, main logo and icon. Thirteen unit checks, typecheck, lint, integration checks and the production build pass. The same upload/logo/handoff flow passes on the hosted Preview; original settings are restored and test uploads removed afterward. Both GitHub CI runs for application revision e46d626 passed. The AI handoff panel and download work without browser errors. Both additive migrations preserve existing values and are applied to local and Preview databases.

The clean starter contains 104 files with no source-site credentials, uploaded assets, repository connection or hosting links. It independently passed dependency installation, all four migrations, demo seeding into a separate local database, and a production build. It begins with one fresh demo administrator and no font/logo records. These checks establish repeatability of the foundation; each future site's hosting and credentials still need their own setup and verification.

The requested typography extension adds a live Theme sample, independently selectable heading/body fonts and heading/body/emphasis weights, with real self-hosted font files. Twelve unit checks, the production build, lint and all five local browser flows pass. The additive migration preserves existing theme values and versions with the original system-font defaults. See docs/DESIGN_HANDOFF.md for the next design task's baseline, inputs and starting prompt.

Obtain explicit instruction to begin the visual design phase, then read this status, V5, docs/ARCHITECTURE.md and AI_SITE_CONTRACT.md. Run the existing tests and inspect the real editor before modifying templates. Obtain approved company references and visual direction. Extend shared sections and schemas together; preserve draft isolation, structured records and existing content migrations. Keep demo content clearly identified until approved content replaces it.

## 0.2.1 release verification

Published v0.2.1 at c4718a2219b5c760bf4f6af45977e1b18e7e065d. The public installer asset was launched successfully using npm 12 with the documented allow-remote flag. Full CI passed on the final code commit 0345801 (the tag adds handoff documentation only). Hosted demo admin, context export, branding and publication browser checks passed; temporary editor removed. Git history credential scan found no leaks.

RHP maintenance PR: https://github.com/RockingHorsePictures/rhp-website/pull/1. Its existing design folder now contains the update and working private code-preview AI connection; pre-existing discovery changes are intact. Its GitHub/Vercel link was repaired and verified via the project API. Production rollout/account provisioning is pending the explicit approval requested in this conversation; no RHP Production migration, account creation or deployment has been performed. Private database snapshots were saved before repair.

## 1.0.1 release record — 2026-12-20

Released with the owner's approval on 2026-12-20 ("make whatever required fixes to the installer and let's release it"). It holds the installer fixes of #160, below. The admin-only Update button (#161) is not in this release: it waits for its own approval.

- **Version:** 1.0.1 in every copy (`npm run version:check`).
- **Crawler lists:** reviewed against the vendors' pages for 1.0.1. All nine pages answered at the same addresses. No token was added, renamed or retired. The tokens left out at 1.0.0 are still left out: OAI-AdsBot, Google-CloudVertexBot and Claude-Agent. Two noted for a later release: Anthropic honors a machine-readable "no AI training" signal from 2026-10-30, and Google means to support `user-agent: __usage_ai-training` in early 2027.
- **Database:** no migrations since 1.0.0 (`npm run release:notes`).
- **Hosted installer run:** done for the first time. Two fresh installs on the owner's Vercel and GitHub accounts went from start to finish with no pause: `designos-check-1220b` and `designos-check-1220c`, about 11 minutes each. A third, `designos-check-1220`, was paused and resumed through each fix. Each finished with:
  - deployments from GitHub on;
  - the Neon link copying the database for Preview only, with Require Active Resource on;
  - separate upload stores;
  - the test branch and test preview removed;
  - the admin login answering.

  Their Vercel projects and Neon databases were deleted afterwards, and their GitHub repositories archived. Vercel lets only a person delete upload stores, so the six `designos-check-1220*` Blob stores are left for the owner.

- **Checks:** CI is green on #160: Linux on Node 22 and 24, Windows on Node 24, CodeQL and Vercel.

## 1.0.1 — Installer: a full install runs start to finish

Found on the owner's first real 1.0 installer run, on macOS (2026-12-19).

- **The site's first push failed with HTTP 400.** The new site is about 1.8 MB, and Git sends anything over its 1 MB HTTP buffer in chunks. GitHub rejected those from macOS (`RPC failed; HTTP 400`), so setup paused at "Push your website foundation" on every retry. Both of the installer's pushes now raise the buffer for that one command (`git -c http.postBuffer=157286400 push`); it's the change that made the owner's push succeed by hand.
- **The pause said only "The service did not complete this step."** A push that GitHub refuses is now explained:
  - a sign-in without the `workflow` permission, with a link to make a token that has it;
  - push protection;
  - a refused upload;
  - no write access or SSO.
- **The real message is in the terminal.** The wizard still never shows raw provider output. The terminal running the installer now prints the failed step's last lines, with tokens, authorisation headers, credentials in URLs and `*_TOKEN`/`*_SECRET`/`*_PASSWORD`/`*_KEY` values removed.
- The dependency step's recovery text gave the old "Node.js 22 or newer"; it now gives the supported versions.
- **The code-preview database step paused, then failed.** Each code preview should get its own Neon copy of the live database. The installer paused for the owner to switch that on, then deployed a test preview from the computer. That preview was given the live database, and its safety check stopped it. Tested on a throwaway project (2026-12-20):
  - Vercel keeps the setting on the database link as `deployments: { required: true, actions: [{ slug: 'Neon', environments: ['preview'] }] }`. The storage API the Vercel CLI uses for database links accepts it (`PATCH /v1/storage/stores/{store}/connections/{connection}`) and reads it back.
  - With it on, two previews deployed from the computer, one carrying Git branch details, still got the live database. A preview Vercel built from a GitHub push got its own copy.
  - So setup now switches the setting on itself and reads it back. If Vercel refuses, it pauses with the steps, including **Require Active Resource Before Deploy**, which the old steps left out; the branch options stay greyed out without it. Resume checks the setting again, and Production ticked as well is not accepted.
  - The test preview is now a short-lived `designos-setup-check-<id>` branch pushed to GitHub. Once the preview is ready, setup deletes the branch and removes the deployment, which removes its database copy. A failed one keeps its deployment for the build log, and a retry uses a new branch.
  - The step was renamed "Turn on a database copy for each code preview" and moved next to database creation. An install paused under the old step name checks the setting on Resume.
- **A full install run on a hosted account** (throwaway site `designos-check-1220`, 2026-12-20) found three more problems, each fixed and re-run until setup finished:
  - **Projects had deployments from GitHub switched off.** `vercel project add` now makes projects with `gitProviderOptions.createDeployments: 'disabled'`, so no pull request, update pull requests included, ever got a preview. A new step, "Build a code preview for every GitHub branch", switches it on through the project API and reads it back. It pauses with a link to the project's Git settings if Vercel refuses. Sites already made by the installer get it when they resume or reinstall; others are listed in the 1.0.1 notes.
  - **Vercel skips a commit it has already deployed.** The live site was deployed from the commit the test branch pointed at, so no preview came. The branch now holds one empty commit (`git commit-tree`). Neither `main` nor the site folder changes.
  - **A just-created Neon database refused the first migration.** It worked 30 seconds later. Preparing the live database now tries again twice, 20 seconds apart. Each migration is its own transaction and recorded once done, and site setup stops once its administrator exists, so this is safe.
  - The terminal printout of a failed step showed only SQL from the failed query. It now leaves out stack-trace lines and shortens long ones, so the error itself shows.
- Verified: `installer/test/installer.test.mjs`, 18 tests passing. New runs cover both settings switched on automatically, Vercel refusing either (including Production ticked too), a failed test preview retried, and a database that refuses its first migration. The fake Vercel builds a pushed branch only while deployments from GitHub are on and only for a commit it hasn't deployed, as the real one does. Its workflow runs fail when the push setting is removed, and a new test covers each push failure and the redaction.

## 1.0.0 release record — 2026-12-18

Released with the owner's approval on 2026-12-18. Every item in docs/ROADMAP_1.0.md is ticked, its Definition of done included. The 149 pull requests of the 1.0 stack (#4–#152) were merged into `main` in order, one merge commit each. The entries headed "1.0.0" below are those pull requests.

- **Version:** 1.0.0 in every copy (`npm run version:check`).
- **Crawler lists:** reviewed against the vendors' pages for 1.0.0. No token was renamed or retired. Three AI-related tokens were left out:
  - Google-CloudVertexBot only crawls when a site's owner sets it up;
  - OAI-AdsBot checks ad landing pages, so it is neither an answer engine nor a training crawler;
  - Claude-Agent marks a browser that acts for a person. It is a `User-Agent` marker, not a robots.txt token.

  OpenAI's and Anthropic's pages moved, and `crawlerReview.sources` points at their new addresses.

- **Database:** 47 migrations since 0.8.1, all adding to the database (`npm run release:notes`), none destructive.
- **Checks:** before the tag, CI is green on the release pull request: Linux on Node 22 and 24, Windows on Node 24, CodeQL, and the upgrade rehearsal from every release since v0.4.0. `npm audit --omit=dev` shows 0 critical and 0 high.
- **Not done in this release:** a real installer run on a hosted account. It needs the owner's credentials.

## 1.0.0 — 1.0 Definition of done: a bespoke site from a brief, checked

- **The site.** Fernhollow Garden Studio, a fictional company (owner decision, 2026-12-18), built locally with `/designos-build` from a brief, and never published anywhere. It has:
  - its own tokens, header and footer;
  - three sections of its own: a garden opening, the four seasons, and projects;
  - illustrations, a logo and a site icon;
  - six pages, three services, three case studies and two team members.
  - All content went through the AI connection as drafts. The human-only steps (verifying facts, the factual review, deleting demo records, Save to Preview and Publish) were done as the fictional owner, through the admin API.
- **Checked on a Production build** (`SITE_ENV=production`) of the published site:
  - Lighthouse 13.9 on mobile (8 pages): 100 for performance, accessibility, best practices and SEO, with layout shift 0.
    - One exception: the first run on home after a publish scored 92–94. Next's image optimiser makes the hero's 750 px size on that first request (116 ms on the server, against 11 ms once cached), and Lighthouse's simulated phone network makes that 1.8 s of LCP.
    - Measured LCP on that run was 243 ms.
    - The optimiser's cache is keyed by URL. Locally, images go through `/api/release-files/<release>/…`, so the cache starts cold after every publish. On a hosted site's Live, images are Blob URLs that stay the same across releases (`releaseFiles`), so only an image's first visit pays this.
  - The contract suite passes (on a copy of the site's database, since it makes its own records).
  - axe (WCAG 2.2 AA) finds no violations on 13 pages at 390 and 1440 px, the 404 page included.
  - The JSON-LD graph has 19 linked entities and no dangling `@id`. The organisation carries its logo, address, founders and services.
  - `llms.txt`, `llms-full.txt`, the sitemap and robots answer 200, with no noindex header.
  - Site health scores 100, with no findings. The crawl audit finds no blockers or warnings.
  - Updating the site from the 1.0 stack to the rehearsal release changed 22 core files with no conflicts, and left `src/site` untouched.
- **Fixed in core, found by building it:**
  - **A layout shift on every phone visit.** `ResponsiveMenu` was drawn open and only folded once React hydrated, so the page jumped up (CLS 0.15 on every page). It is now folded from the first paint wherever scripts run (CSS `scripting: enabled`), and still shows every link without JavaScript. `chrome.spec.ts` now checks the folded menu with the page's scripts held back.
  - **The composer in every visitor's download.** A site section's `index.tsx` holds its composer fields beside its renderer. The field helpers imported the media, link, date and Markdown widgets, so the whole composer, with Zod's JIT `Function()` that the CSP blocks, was a 209 KB chunk on every public page.
    - Measured: 480 KB of JavaScript, and the "best practices" score capped at 92.
    - The widgets now come through `#field-widgets` (package.json `imports`). It resolves to empty stand-ins under `react-server`, and to the real widgets in the composer.
    - Pages now load 182 KB; best practices scores 100.
    - `field-widgets.test.ts` keeps the stand-ins in step with the widgets. `package-merge.test.ts` checks an update adds the new `imports` entry to a site's package.json.
  - **The logo shifted the header.** `SiteLogo` sized the image `auto` until it loaded. It now gets its final size within 240 × 64 up front (`logoSize`, `site-logo.test.ts`).
  - **The logo's structured data lacked `contentUrl`,** which the audit requires of an `ImageObject`. It now has `url` (Google's) and `contentUrl`.
  - Also on this branch: site sections can open a page (`opening`: their heading becomes the h1, as Hero's does), and a scaffolded section's test typechecks.
- **Fixed: development servers.**
  - **Nobody could finish signing in under `next dev`** (webpack or Turbopack). The second step answered "Sign in again." The Production build was unaffected.
    - Cause: `requireSecondFactor` kept Payload's own session check in a module-level map. In development a route can hold its own copy of that module, or a fresh one after a hot reload, while Payload's instance is shared and stays wrapped. That copy's map was empty, so the second step used the wrapped check, which refuses an unfinished session.
    - Fix: the check is kept on the strategy itself. `two-factor-reload.test.ts` loads the module twice against one Payload instance; it fails without the fix.
    - Verified: sign-in, the second step and `/api/publication` work on both dev servers.
  - **`npm run dev` failed to compile `instrumentation.ts`** ("Can't resolve 'stream'", from busboy through `src/lib/error-report.ts`). The import followed an early return, so webpack still bundled it for Edge. It now sits inside the runtime check, as Next's instrumentation guide shows. The dev server compiles and serves pages.
- **Note:** response headers in next.config, including the noindex header, are fixed when the site is built. A local Production check needs `SITE_ENV=production` at build time.

## 1.0.0 — 1.0 Definition of done: the owner's tasks and the AI's workflow, checked

- **Owner tasks without code or AI.** Every section of EDITOR_GUIDE.md now maps to browser tests that do the task in the admin (docs/TESTING.md → The owner's tasks). The new `tests/e2e/owner-tasks.spec.ts` covers what was only reached through the API before:
  - restoring an earlier version of one record from **Versions** (**Restore as draft** → **Confirm**); the workspace gets it and Live keeps the published wording;
  - changing your own password on the account page;
  - in Site Settings, adding a language (the admin's language selector appears, and `/fr` serves French), the announcement bar and the page-not-found message, all checked on the published site;
  - inviting an administrator;
  - moving, duplicating and deleting sections in the composer.
- Edits, Preview and Live (`status-bar`, `page-awareness`) and rolling back (`release-history`, `publishing`, and Versions above) were already covered.
- Run 2× on a fresh database, 10/10. Some tests still set an ordinary form field through the API that the form itself uses (a page's parent or password, a section's schedule); TESTING.md names them.
- **Seen while testing.** Payload's account form refuses the first **Save** with "Please correct invalid fields." (no field highlighted) when it comes the instant **Confirm Password** is typed. A second Save, or a moment's pause, works. This is Payload's own form; the test leaves the field first, as a person does.
- **AI through MCP.** `tests/e2e/ai-live.spec.ts` now does the whole workflow through the MCP server:
  - read, plan (`designos_context`, `list_sections`, `validate_composition`) and upload;
  - compose a page from sections as a workspace draft, and see it with `preview_page` in draft mode while Live still 404s;
  - audit (`audit_site`, `site_health`), then write fixes as one named `cms_batch` that **Changes by AI** shows under that name;
  - a field a person locked is refused, and enquiries, releases, the audit log and accounts are out of reach ("not available to the AI connection").
  - Optimise stays an admin action by design.
- **Fixed: AI writes could mark a record published.** A bridge write with `_status: 'published'` saved the AI's change as the record's current version, as a person's Save does. It was not on Live: Live comes only from releases that people publish, and visitors get 403 from the content API. But it broke the contract's "writes are drafts", and `describe_collection` already told the AI these fields weren't writable. `src/lib/ai-live/request.ts` now refuses writes that set `_status` or `publishedAt`, with a message the AI can act on.
  - `test:ai-live` checks it (22/22). Removing the check makes "AI never publishes" fail.
  - The browser test checks the refusal over MCP.
- The browser test also cleans up properly now: it unlocks the page's title before deleting it, since locked content can't be deleted. Before, the locked page was left behind and blocked later tests' Save to Preview.

## 1.0.0 — 1.0 Phase 5: released images and fonts, checked on real Blob storage

- **Where:** a Vercel Preview deploy of the 1.0 stack, in the demo's project with its real Blob store. The deploy ran on a throwaway Neon branch of the demo database (owner decision, 2026-12-18). The demo database has not had the 1.0 migrations, and the product repository only migrates it when asked.
  - Only the copy was migrated; its content check passed (5 stored compositions fit).
  - The demo database itself was never changed. A preview built on it still answered 500 afterwards, as before.
- **What was done:** a temporary administrator was made on the copy, during that deploy's own build, where the site secret is. It signed in with its two-step code. It uploaded a 1600×900 image and a woff2 font, made them the default sharing image and the body font, and published.
- **Fonts:** the Live page preloaded `/api/release-files/<release>/fonts/<file>`. The file came back byte for byte as `font/woff2`, `public, max-age=31536000, immutable`, and the CDN answered the second request (`x-vercel-cache: HIT`).
- **Images:**
  - The published image came back with the same `immutable` lifetime, with the second request a CDN `HIT`.
  - Each stored size (card, large, social) was served.
  - Next's optimiser returned 640px AVIF and WebP, cached by the CDN for a year.
  - The page's `og:image` is the 1200×630 crop, straight from the public Blob URL (`max-age=31536000`).
- **Also seen on hosted:**
  - The sign-in rate limit answered 429 after ten tries from one address.
  - A session cookie only counts on requests that say where they come from (`Origin`). Browsers always do, and browser sign-in worked end to end, including the two-step code.
- **Afterwards:** the three throwaway deployments, the five test files in the demo's Blob store and the Neon branch were all deleted. The project's access-bypass secret already existed and was not changed.

## 1.0.0 — 1.0 Phase 9: a database for each code preview on installer sites

- **Before:** the guided installer gave every code preview (all pull requests, update pull requests included) one shared preview database. Previews could see each other's changes, and update pull requests were checked against test content rather than the site's own.
- **Now:** the installer makes one Neon database, for the live site and code previews, as Deploy Button sites have (owner decision, 2026-12-18).
  - Each preview deployment gets its own Neon branch of the live database. Vercel makes the branch once the owner ticks **Create Database Branch For Deployment → Preview**; Vercel offers no command for that setting.
  - Setup pauses once, after the first live deployment, with the steps and a link to the project's Storage page, then resumes.
  - If the setting is still off, the code preview stops before touching the database (the existing live-database guard), and the wizard's recovery text explains the fix.
  - Only the live database is migrated and set up. Previews start from a copy, and their build migrates and checks it.
  - Preview gets `DESIGNOS_PREVIEW_DATA=branch` and no `DATABASE_ENV` of its own.
  - This computer's `.env.preview.local` names no database. Until a preview deploys, Vercel lists the live one for Preview, so its `DATABASE_*`, `POSTGRES_*`, `PG*` and `NEON_*` values are left out. The old `installer-preview-db` AI profile therefore can't reach the live database.
  - Blob stores and signing secrets stay separate per environment, and setup still refuses a shared upload store or secret.
- **Docs:** `docs/NEW_SITE.md` (what the installer creates, the pause, how a pre-1.0 installer site switches); `docs/AI_CONNECTION.md`.
- **Verified:** installer tests 33/33, against the fake Vercel CLI. The tests cover:
  - one database, connected to Production and Preview;
  - the pause and its link;
  - no code preview before it;
  - one migration, of the live database;
  - the preview setting;
  - no database in the local preview settings;
  - a shared upload store refused.

  Mutation checks fail them: keeping the live address in the preview settings (4 failures), and skipping the pause (3). A real installer run on a hosted account is still to come, with the owner's approval.

## 1.0.0 — 1.0 Phase 2: the pre-migration backup, checked on a real Neon project

The production deploy's backup (`neonBackup` in `scripts/production-migrations.mjs`, #28) was run once against the Design OS demo's Neon project (owner-approved, 2026-12-18), with the owner's API key read from `.env.local` and never printed. It made `designos-before-realchk-<time>` from the default branch: a branch with no compute endpoint. The check confirmed it, then deleted it; the project was back to its one branch. Older-backup pruning was set not to remove anything during the check.

## 1.0.0 — 1.0 Phase 10: test coverage report

- **What:** CI now checks that the tests reach everything there is: every route, collection and global, section and AI tool (the Definition of done's coverage report). How it works is in `docs/TESTING.md` § Coverage.
- **Recording:** while `DESIGNOS_COVERAGE_FILE` names a file, the running app and the AI bridge note what each test reaches:
  - the route after the proxy's rewrites (`src/proxy.ts`);
  - each Payload operation, from a plugin added last (`src/cms/test-coverage.ts`);
  - each section rendered;
  - each MCP tool called.

  Recording is off on Vercel and during builds. CI turns it off for migrate and seed.

- **Comparing:** `npm run test:coverage` compares the record with:
  - the build's route manifest;
  - the Payload config;
  - the section registry;
  - `scripts/mcp.mjs`.

  It writes `test-results/coverage.md` and the CI job summary. Anything unreached fails, unless `tests/coverage-exceptions.json` gives the reason no test can reach it. An exception for something reached, or gone, fails too.

- **What the first run found:** every section and AI tool was reached. Ten things were not:
  - **New tests:** `tests/e2e/route-edges.spec.ts` covers the sitemap's numbered pages, the generated sharing image (`/og`, a 1200×630 PNG), and both Sign in with Google routes while Google isn't set up. The blog test now opens a person's page and a category's page in the saved Preview.
  - **Exceptions, with reasons:** Next's built-in `/_global-error`; `ai-usage` and `session-details`, which are written with SQL, never through Payload, and have their own tests.
  - **Left out of the inventory:** Payload's own `payload-jobs-stats` global, as Payload's own collections already were.
- **Verified:**
  - Unit tests: 21, covering the record, the off switches, the plugin's hooks, and the address-to-route matcher (15 addresses). Reversing the matcher's ranking fails 5 of them.
  - CI (run 50255564150, Linux, Node 24): the report reached everything, apart from the 3 exceptions. Routes 78 of 79, collections 18 of 20, globals 5 of 5, sections 29 of 29, AI tools 12 of 12.
  - A full local run of every suite with recording on (designos_ci_p203), then the report. On this Windows machine, 32 browser tests failed for reasons unrelated to this change: two-step codes refused under load, and Playwright's own temporary files missing. The new and changed specs pass. The report: routes 78 of 79 (1 excepted), collections 18 of 20 (2 excepted), globals 5 of 5, sections 29 of 29, AI tools 12 of 12.

## 1.0.0 — 1.0 Phase 10: upgrade rehearsal

- **What it is:** `rehearsal/run.mjs <tag>` proves that a website made from an earlier release survives an update to the current commit. `.github/workflows/upgrade-rehearsal.yml` runs every release from v0.4.0 in parallel: weekly, on demand, and on pull requests that change the updater, migrations, dependencies, `payload.config.ts` or the rehearsal. Only the Design OS repository has it; updates and starter exports leave it out.
- **One rehearsal:**
  - Makes a site from the release's exported starter, in its own repository.
  - Adds what its developer would have then: an Awards collection; a section using `awardIds`, added to Design OS's own registry, composer fields and renderer (there was no `src/site/` before 1.0); the generated types; and its own migration, made with that release's Payload.
  - Content: migrate and seed, then two awards and a page in English and French. The page has every section whose defaults are valid alone (all 25 at v0.4.0, Awards included). It is published to Live with the release's own publishing code. The roadmap said "import", but content import only exists from v0.6.0, so the release's own API makes it.
  - Updates with the current updater (`--apply`, so any conflict fails), then: `npm ci`, migrate, the schema check, build, every record and global in every language compared with before, the Live page published by the old release rendered, and the contract tests.
- **Found and fixed:**
  - **No schema snapshot after the four hand-written migrations since `search_data`.** The next migration any site generated would add the backup job's name again and fail. `20261217_160000_backup_job_snapshot` records the snapshot, dated just after the previous one so a site's own later snapshots sort after it. `npm run check:schema` (in CI after migrate) now fails when the code and the newest snapshot disagree.
  - **A newer Payload can expect more of a site's own tables.** Payload 3.96 indexes a localized collection's translations; Design OS's tables got it in `20261215_155413_payload_3_96`, a site's own don't. An update pull request that upgrades Payload on a site with its own migrations now asks for `npm run check:schema` after merging (docs/DEPLOY.md). The rehearsal makes that migration as the developer would, and fails if Design OS's own tables differ.
  - **Ordering from v0.4.0:** v0.5.0 replaced each list's numeric `order` with a drag-and-drop key. The comparison accepts that only when every record has the new key and the records list in the same order. They do; a swapped pair fails the check.
  - Older releases seeded the test account before two-step sign-in existed; the rehearsal runs the current seed after the content comparison, which only adds what the account lacks.
- **Fixture placement:** each edit sits next to a line every release has once, at a spot no later release changed. v0.6.0 added an import straight after the Blocks import, so an Awards import there conflicts in any three-way merge, and the update rightly stopped.
- **Docs:** rehearsal/README.md; docs/TESTING.md "Upgrade rehearsal"; README and docs/OPERATIONS.md (`check:schema`, snapshots for hand-written migrations); docs/DEPLOY.md (Payload upgrades).
- **Verified:**
  - In CI (run 50206159643), all 13 releases from v0.4.0 to v0.8.1 pass end to end, contract tests included. Locally: v0.4.0, v0.5.0, v0.6.0 and v0.8.1.
  - `check:schema` passes on a fresh database, and fails (naming `backupSite`) without the new snapshot, leaving no files behind.
  - The comparison's own tests (`node --test rehearsal/*.test.mjs`, run first in the workflow): new fields allowed; changed, shortened or missing values reported; the order replacement accepted only in the same order.
  - Updater tests (33), including a new one: the Payload note appears when Payload changes on a site with its own migrations, and not otherwise; with the note switched off, the test fails.
  - Unit tests (605), tsc and lint.

## 1.0.0 — 1.0 Phase 10: integration tests on Node's test runner

- **What changed:** the 22 integration scripts (`scripts/test-*.ts`, `scripts/integration.ts`) used to stop at their first failed assertion, so CI showed one error and hid the rest. They now run on Node's test runner, with `--import tsx --test --test-force-exit --test-timeout=300000 --test-reporter=spec`.
- **Cases:** 319 named cases. Each is named for what it proves, and each is reported on its own.
  - Cases in a file run in order and share state in variables at the top of the file.
  - Cleanup moved to `after()` hooks, so it also runs when a case fails. Before, some cleanup ran only when the whole script passed.
- **Per-case time limit:** 5 minutes, so a stuck case fails rather than hanging (for example, a migration lock never released).
- **New script:** `npm run test:access:update` rewrites the access snapshot. Under the runner, `npm run test:access -- --update` no longer reached the script.
- **Docs:** docs/TESTING.md, "Integration tests".
- **Verified:**
  - Every step CI runs, in CI's order, on a fresh database: 319 cases, none failing, plus the installer's tests.
  - Each file has as many assertions and cleanup calls as before, or more.
  - In every file, a deliberately broken assertion in a middle case failed only that case. The later cases still reported, and the run exited 1.
  - Access snapshot: a changed snapshot failed `test:access`, and `test:access:update` restored it.
  - Unit tests (605), tsc and lint all pass.

## 1.0.0 — 1.0 Phase 10: cleanup after browser tests

- **`tests/support/test.ts`:** Playwright's `test` plus an `undo` fixture. A test registers how to put each change back as soon as it makes it.
  - After the test, pass or fail, the steps run newest first.
  - A step that fails doesn't stop the others, and the test then fails with every error.
  - The fixture depends on `page`, so the page and its request context are still open while cleanup runs.
- **Converted:** 109 inline `try … finally` restores in 85 browser, contract and performance tests. A one-off converter (TypeScript's parser) converted only blocks where moving the cleanup to the end can't change what the test checks: a `finally` that ended the test, or one that only closed a page or context.
- **Kept inline (20):**
  - restores the test then checks: a deleted page must return 404, Live restored must return 200, a theme helper scoped to one check;
  - database clients, pages and child processes scoped to one loop or helper.
  - docs/TESTING.md says when each applies.
- **Flaky test fixed:** `dark-mode.spec.ts` failed 2 runs in 4 before this change. A click made before the admin was ready could be replayed later and close the "Dark colours" section again. It now opens the section only while it is closed, until it stays open and its menu opens. It then passed 8 times in a row.
- **Verified:**
  - Full browser suite: 183 passed, 2 skipped. The one failure was the dark-mode flake above.
  - A scratch test that fails, with a cleanup step that also fails: both errors were reported, the other cleanup still ran, and the record was gone afterwards.
  - tsc and lint clean.
- **Still flaky:** the admin list's drag-to-reorder test (`ordering.spec.ts`) failed once in about five runs. CI's single retry covers it.

## 1.0.0 — 1.0 Phase 10: contract tests

- **Separated from the starter.** Contract tests now live in `tests/contract/` (`npm run test:contract`; also run by `npm run test:e2e`).
  - They make everything they show (`tests/support/fixture-site.ts`): an image, a form, a reusable block, a fact, and one client, service, project, team member and post. The fixture's lists show only those.
  - They no longer need the starter's demo records, so they pass on any site. The visual test uses the same helper, so its screenshots are unchanged in method.
  - Shared sign-in and helpers moved to `tests/support/`.
- **What the contract test checks** on the fixture page, as a visitor sees it on Live, at 390 and 1440px:
  - every section appears, and nothing runs off the side;
  - **with reduced motion:**
    - no animation runs, no video plays and no section is left faded;
    - axe reports no WCAG 2.2 AA violations. Axe runs here, where every section is fully shown, so a section fading in can't read as low contrast.
  - **with motion on, by keyboard:**
    - Tab reaches every stop in reading order, with no positive `tabindex`;
    - each stop is on screen and shows a focus outline;
    - focus leaves the page at the end.
    - Focus inside a frame or a closed shadow root (a video player, Cloudflare's spam check) is drawn by that frame, so only its order and position are checked.
- **The fixture page shows each entrance motion** (fade, rise, zoom, slide, stagger, scroll), each on its own Text section. A unit test fails if one is missing.
- **Docs:** `docs/TESTING.md` says what each kind of test is for, and which a site keeps. A site deletes the starter tests by removing `tests/e2e/` and declaring it in `designos-overrides.json`.
- **Mutation checks** (each a production build):
  - Without the site's focus outline, every keyboard stop is named ("a.skip "Skip to content" shows no focus", …).
  - With every reduced-motion guard removed (the script check and the CSS), the scroll-linked section is reported animating and faded.
- **Verified:**
  - Contract test: passed four times in a row.
  - Full browser suite on a fresh database: 183 passed, 2 skipped. The admin list's drag-to-reorder test failed once, then passed three times in a row on its own. It is flaky, and this change doesn't touch it.
  - Units: 108 files, 605 tests; tsc and lint clean.

## 1.0.0 — 1.0 Phase 10: load smoke test

- **`tests/performance/load.spec.ts`** (autocannon 9.0.0), run by `npm run test:performance` after the Lighthouse budgets:
  - **Cached Live page:**
    - the home page is a cache hit;
    - 20 connections for 10 seconds give no errors, timeouts or non-2xx answers, at least 100 requests a second, and 99% within 500 ms.
    - Measured locally: about 735 a second, 99% within 44 ms. A page rendered for each request manages about 143.
  - **Forms endpoint, flooded by one sender:**
    - 10 connections for 10 seconds;
    - exactly 5 enquiries are kept, the per-sender limit, and the other 4,680 posts get 429;
    - no errors or timeouts, 99% within 30 ms;
    - the site answers normally afterwards.
    - The test clears the form limits and deletes its enquiries.
- **Shared runner:** both performance tests run their pinned tool through `tests/performance/npx.ts`, which calls npx through Node rather than a shell.
- **Mutation check:** with the form limits removed, all 1,688 posts were accepted, and the test failed.

## 1.0.0 — 1.0 Phase 10: performance budgets

- **Found and fixed:** every Live page downloaded 211 KB of JavaScript (compressed); it now downloads 176 KB.
  - **Every language's interface text (about 32 KB) reached every visitor.** The global error page took its look from `src/lib/coming-soon.ts`, which brings the interface text for all 25 languages with it. The look now lives in `src/lib/coming-soon-style.ts`, which has no imports.
  - **The table of every English phrase (about 2 KB) reached every visitor.** It was the fallback for phrases the page hadn't been given. The site layout already sends each page's phrases resolved, and the composer now provides English the same way (`src/app/(composer)/layout.tsx`).
  - **Cloudflare Turnstile (about 30 KB) loaded with any page that had a form,** even one far down the page. It now loads when the form comes within 400px of the screen or a field gets focus.
    - Checked at 1440 and 390px: no request to Cloudflare before scrolling, and the widget is shown once the form is near.
    - The browser tests for Turnstile, forms, the composer and error pages pass.
  - **The second form on a page could never be sent with Turnstile on** (since Turnstile was added, found here by the visual test). Each form adds Cloudflare's script with `next/script`. A second one that joins a load already under way gets only `onLoad`, never `onReady`, the only callback the form listened to. So its challenge never rendered, and the server refused its sends. The form now listens to both. Checked in a production build: both forms' challenges render at 390, 768 and 1440px; before, the second stayed empty.
  - **Lighthouse's Chrome runs without its sandbox,** as Playwright runs Chromium. On CI's Linux · Node 24 job, Chrome exited before Lighthouse could reach it (four runs in four). If it still can't start, the test now starts Chrome on its own and prints what it says.
  - **Visual regression:** the second form's challenge box is now on the fixture page (72px), reviewed in CI's own screenshots. The screenshots wait for every form's box first, and say so when one never appears.
- **Performance budgets** (`npm run test:performance`, `tests/performance/lighthouse.spec.ts`; CI on Node 24 after the browser tests). Lighthouse 13.9.0 runs on a phone with its simulated slow network, three runs a page, against a production build.
  - **Pages:** the home page, a page with every section, a service and a post.
  - **Fonts:** the theme uses two bundled web fonts for the run.
  - **Budgets:**
    - LCP under 2.5 s, CLS under 0.1 and TBT under 200 ms.
    - JavaScript at most 185 KB compressed in all, and 40 KB beyond React and Next.js. The owner set these in place of the roadmap's "about 150 kB": React and Next.js alone are about 147 KB.
    - The upright file of each font is preloaded. An italic loads when a page has italic text.
  - **Measured now** (each page):
    - LCP about 1.06 s, CLS at most 0.011 and TBT under 10 ms;
    - 176 KB of JavaScript, 28 KB of it beyond React and Next.js.
  - **Report:** a failing budget lists each page's largest scripts.
- **Mutation check:** a build with the old error-page import and no font preloads failed the budgets.
  - Every page was at 211 KB, with 63 KB of site code.
  - Each missing preload was named.
- **Verified:** units 107 files, 601 tests; tsc and lint clean. The error-page unit test now renders the page inside its phrases, as the site layout does.

## 1.0.0 — 1.0 Phase 10: visual regression

- **`tests/e2e/visual.spec.ts`** photographs Live as a visitor sees it, with motion reduced, at 390, 768 and 1440px:
  - the contract fixture page (every section and variant);
  - one service, case study, post and team member.
- **Comparison:** each photo is compared with the reviewed one in `tests/e2e/visual.spec.ts-snapshots/`, allowing at most 100 pixels of difference.
  - **Fixed content:** the test makes its own records with fixed words, and the fixture's lists show only those.
  - **Left out:** dates, embedded frames and a post's links to its neighbours.
- **Linux only:** the reviewed photos come from CI's Linux run. The 15 photos were identical on Node 22 and Node 24, and were reviewed by eye before they were committed.
- **After an intended change,** CI's failed run uploads the new photos with its test evidence. Look at them, then commit them.
- **On a site:** the photos show Design OS's own look, so they are product-only (`scripts/update-boundary.mjs`). Updates and starter exports never bring them, and a site's own photos are never reported as customisations. Until a site has its own, the test is skipped.
- **Verified:**
  - Locally (a Windows run, since removed), the photos were stable across runs. Changing one word failed at "fixture at 390px".
  - CI: 184 passed, with only the missing photos failing, before they were committed.
  - Unit tests: 108 files, 603 tests. Removing the product-only entry fails the new boundary test.

## 1.0.0 — 1.0 Phase 10: publishing suite

- **Found and fixed: page edits listed a field nobody changed.** "What changed" listed `languageEdits` for every edited page and block. That hidden field records when each language last changed, so an owner saw a change they hadn't made, beside the real one. It is now left out of comparisons like the other save bookkeeping (`src/lib/site-changes.ts`), with a unit test.
- **Every collection and global through the publishing path** (`npm run test:publishing`, in both CI jobs):
  - The test makes a record in each collection a release carries, each used by released content, and changes one field in it and in each global.
  - **Edits:** each change is listed with exactly its field, its old and new value, and nothing else.
  - **Preview:** after Save to Preview, the Preview has every change and Live has none.
  - **Live:** after Publish, Live has every change.
  - **Rollback:** after Restore, Live has the earlier values and each record shows as changed since Live.
  - The test also checks that a release carries only the crawler settings of the search strategy, never the private strategy.
  - Its list of cases must match the release lists, so a collection or global added to releases without a case fails the test.
  - It leaves the site as it found it, and passes a second time on the same database.
- **A Live release this version didn't write never takes the site down** (`tests/e2e/release-reading.spec.ts`). The test saves crafted releases and puts each on Live with Restore:
  - a newer format with the same shape is served;
  - a section whose saved props no longer fit is left out while the rest of the page shows;
  - an unreadable release shows no published content on `/`, a page, `/sitemap.xml` or `/llms.txt`, with no server error.
- **Already covered, and cited in the roadmap:**
  - scheduled whole-site publish (`scheduled-publish.spec.ts`, #45);
  - rollback from release history in the UI (`release-history.spec.ts`, #43);
  - repairing an invalid composition section by section (`composition-repair.spec.ts`, #24);
  - release-format upcasting (`section-versions.test.ts`, #33).
- **Mutation checks:** each made a test fail.
  - Listing `languageEdits` again: "pages: only summary changed".
  - Accepting any snapshot as readable: an unreadable Live release gave a 500.
- **Verified:**
  - units: 107 files, 601 tests; tsc and lint clean;
  - `test:releases`, `test:publishing` and `test:integration`, run in CI order on a fresh database;
  - the full browser suite (see the PR).

## 1.0.0 — 1.0 Phase 10: AI suite

- **Found and fixed:**
  - **The edit window outlived its connection.** Approving a new AI connection kept the old one's edit window, so a newly connected tool (another computer, say) could save drafts at once, on permission given for a different tool. A new connection now starts read-only. The approval page's "This replaces your current AI connection" warning says AI edits are switched off until the owner allows them again (checked at 1440 and 390 px), and `docs/AI_CONNECTION.md` says so too.
  - **A failed run polluted the next one.** A failed `test:ai-live` run left the live AI account's edit window open, so every later run failed at its first check. The test now restores the window it found.
  - **The MCP harness touched the developer's own files.** It would have written the developer's own `.designos/ai-context.json`, and reached this folder's local database profile. The context file can now be set with `DESIGNOS_AI_CONTEXT_FILE`, and the browser test points it, and the env folder (`DESIGNOS_ENV_DIR`), at throwaway ones.
- **MCP stdio harness** (`tests/e2e/ai-live.spec.ts`), against the running site:
  - all twelve tools are listed with input schemas, and each is called;
  - a stale write and a bad upload come back as `isError` with the reason;
  - an unknown tool or method, and a line that isn't JSON, come back as JSON-RPC errors;
  - a notification gets no answer.
  - The MCP server's command runner moved to `scripts/mcp-run.mjs`. Unit tests show that a command running too long is stopped, and that a failure is put into words (`tests/unit/mcp-run.test.ts`).
- **Live multipart upload:**
  - a unit test checks the form the live client sends: the request with its `requestId`, then the file's bytes, name and type. It also checks that a non-image is refused before anything is sent (`tests/unit/ai-live-client.test.ts`).
  - The same test file checks retries: a write that meets a temporary error, or no answer, is sent three times with the same `requestId`, and a refusal is not retried.
  - In the browser test, an image uploaded through MCP reaches the site, is served, and is marked as an AI draft.
- **Simultaneous writes** (`test:ai-live`):
  - of six AI writes from the same read, exactly one is saved;
  - over twelve rounds, an AI write racing a person's save never overwrites it.
  - Without the AI's content lock, two of the six were saved; without the lock on a person's save, the race test failed too.
- **The AI service down:**
  - **Descriptions** (`test:ai-budget`):
    - after an error answer and the SDK's retries, nothing is charged;
    - a call that got no answer keeps its estimate, since it may have been billed;
    - a nonsense answer is charged what it used;
    - an upload is saved without a description, marked for a person to write, and works again when the service is back.
  - **Suggestions** (`test:ai-suggest`): they fail with the error the endpoint turns into "The AI service didn’t answer", writing and charging nothing.
  - **Optimise** (`test:optimise`): a run pauses with the error, writes nothing, and the same fix is tried again on Continue.
  - Each check was mutation-tested.
- **Already covered, now ticked:**
  - `ai-draft` provenance (#27);
  - Undo safety (#26, #81);
  - suggestion budgets (#121).
- **Verified:** full browser suite on a fresh database: 183 passed, 1 skipped. 107 unit test files (600 tests), typecheck, lint and prettier clean.

## 1.0.0 — Rotating the site secret no longer locks everyone out of two-step sign-in

- **The problem (found by the Phase 10 rotation check).** Rotating the site secret as `docs/OPERATIONS.md` described would have locked everyone with two-step sign-in out, administrators included:
  - Each authenticator secret is sealed with a key derived from the site secret, and so are recovery-code hashes.
  - After a rotation, the code check threw a server error, and recovery codes no longer matched.
  - No administrator could sign in to reset anyone.
  - Code previews were affected the same way: they copy the live database but sign with their own derived secret, so nobody could complete two-step sign-in there.
- **The fix:**
  - **Reading keys.** `readKeys` in `src/lib/keys.ts` reads with the current secret first, then with any earlier one kept for reading:
    - `PAYLOAD_SECRET_PREVIOUS`, for an explicit secret;
    - the stored `payload-previous` row, which `src/lib/site-secret.ts` loads;
    - the live site's secret, in a code preview.

    Earlier secrets never sign anything, so sessions, share links, page-password cookies and the AI connection still stop working, as a rotation should.

  - **Re-sealing.** An authenticator secret opened with an earlier key is sealed again with the current key at that person's next sign-in. The update that does it is guarded, so a code still counts once.
  - **When no key opens it:**
    - a clear message tells the person to ask an administrator, instead of a server error;
    - someone part-way through setup simply starts again.
  - **Command-line reset.** `npm run users:reset-two-factor -- --email …` resets one person's two-step sign-in with the database address, for a site where nobody can sign in. It ends their sessions and is an audit-log alert.
  - **Docs.** The rotation in `docs/OPERATIONS.md` now keeps the previous secret, and explains when to make new recovery codes and remove the previous secret. `.env.example` and `docs/ARCHITECTURE.md` are updated too.

- **Verified:**
  - `test:security` section 29:
    - rotating without the previous secret gives the clear refusal, and an unfinished setup restarts;
    - with the previous secret, codes and recovery codes work, the secret is sealed again, and recovery codes still count once;
    - old share links and session markers stop working;
    - after re-sealing, codes work with the new secret alone;
    - recovery codes need the previous secret until new ones are made;
    - the stored-secret rotation SQL and the code-preview case load the right earlier secrets.
  - With `readKeys` limited to the current key (the old behaviour), section 29 fails.
  - In the running app, on a fresh database:
    - rotated to a new secret with the previous one kept, the seeded editor signed in with two-step, and the stored secret was sealed again;
    - restarted with the new secret alone, they still signed in;
    - rotated again without keeping it, the sign-in page showed the new message (screenshots at 1440 and 390 px);
    - after `npm run users:reset-two-factor`, sign-in led to setting up two-step sign-in again, and the audit log recorded an alert.
  - Full browser suite on a fresh database (p191): 183 passed, 1 skipped. 591 unit tests, typecheck, lint and prettier clean.

## 1.0.0 — 1.0 Phase 10: security suite, part 2 (XSS, Google sign-in, webhooks, rate limits, Preview)

- **XSS** (`tests/e2e/xss.spec.ts`):
  - Hostile markup goes into a page's title, summary, Markdown, FAQ (with structured data) and form labels, into a post's rich text, and into an enquiry.
  - It must come out as text:
    - on Live;
    - in the workspace view editors use before publishing;
    - in the admin's enquiry list and record, and on Overview.
  - Checked in the raw HTML (no runnable markup) and in the page:
    - no event-handler attributes, and no `javascript:` addresses;
    - nothing ran, and no dialog opened;
    - every JSON-LD block parses and holds no raw `<`.
  - Unsafe addresses never get stored: a `javascript:` or unlisted embed, a `javascript:` or `data:` call-to-action link, and markup in a video ID are refused.
  - Unsafe Markdown links are shown as plain text, and Save to Preview refuses them until they are fixed. A rich-text `javascript:` link is shown without its address.
  - **Checked that it fails:** with the JSON-LD escaping removed, and separately with the Markdown link check removed. React's own guard still blocked the `javascript:` link, but the suite flags it anyway.
- **Google sign-in** (`tests/unit/google-sign-in.test.ts`):
  - It runs against a stand-in Google: our own signing key published as a JWKS, and a token endpoint. `finishGoogleSignIn` now accepts both for tests; the site always uses Google's.
  - **Covered:**
    - state, and the signed sign-in cookie (missing, forged or edited);
    - the 10-minute limit;
    - PKCE: the verifier sent matches the challenge;
    - the redirect address;
    - nonce, issuer, audience and expiry;
    - a key that isn't Google's, an HS256 token keyed with the public key, and an unsigned token;
    - `email_verified` (false, the string "true", missing);
    - the Workspace domain (`hd`);
    - a cancelled sign-in, and a refused code exchange;
    - only returning to this site.
  - **Hardening:** ID tokens are accepted only as RS256, which Google uses.
  - **Checked that it fails:** with the nonce, `email_verified` or `hd` check removed, a test fails each time.
- **Webhooks** (`tests/unit/webhook-delivery.test.ts`):
  - The delivery is captured as sent and checked with the receiver recipe in `docs/OPERATIONS.md`. The documented recipe accepts the exact bytes.
  - These are refused: a changed body, another secret, a moved timestamp, and a replay more than 5 minutes later.
  - Internal addresses and plain http are never contacted.
- **Rate limits** (`tests/e2e/rate-limits.spec.ts`, through the real routes):
  - enquiries, per sender and site-wide;
  - page passwords, per visitor and per page. 25 parallel tries against a limit of 10 let exactly 10 through, so the count is atomic;
  - AI connection starts and checks;
  - measurement beacons;
  - two-step codes, per person and per address.
  - Password sign-in limits stay in `test:security`.
- **Private Preview** (`tests/e2e/preview-access-sweep.spec.ts`):
  - A page and image saved to Preview only stay shut to a visitor without a link, in every one of these cases:
    - garbage in the share cookie;
    - another signature;
    - a later expiry on a real signature;
    - another revocation epoch;
    - a malformed link in the address.
  - Both the page and its image file are checked.
  - A real share link opens Preview and its files, and nothing else: not the workspace view, the CMS API or the draft preview API.
  - Releases carry only the images their content uses, so an unused upload is never public.
- **Found, for the next change:** rotating the site secret as documented would lock everyone out of two-step sign-in, administrators included. Authenticator secrets are sealed, and recovery codes keyed, with keys derived from the site secret. Fixed in the following PR.
- **Verified:** Full browser suite on a fresh database (p189): 183 passed, 1 skipped. 591 unit tests, typecheck, lint and prettier clean.

## 1.0.0 — 1.0 Phase 10: the access matrix, a cross-site request sweep, and the job schedule locked

- **Access matrix** (`npm run test:access`, in CI):
  - **What it records.** For anonymous visitors and each role (administrator, editor, contributor, reviewer, AI), what they may do with every collection, global and field that has its own access rule. It is generated from the config: 26 collections, 6 globals and 280 fields.
  - **How it is checked.** Against a reviewed snapshot, `tests/security/access-matrix.json`. A change to access fails until the snapshot is updated (`-- --update`) and reviewed with it.
  - **Invariants, asserted whatever the snapshot says:**
    - visitors only read;
    - AI never deletes, and never changes accounts, releases, the audit log or enquiries;
    - reviewers create and delete nothing;
    - contributors delete nothing;
    - only people set reviews, sign-offs, citability and verification, and each of those fields has its own rule;
    - only administrators read the audit log and the job schedule, and nobody edits either.
- **Found by the matrix, and fixed: anyone signed in could stop scheduled jobs.**
  - Payload adds a `payload-jobs-stats` global that records when each scheduled task last ran. By default anyone who can use the admin may read and change it, including reviewers, contributors and the AI connection (for which it was also a write outside the bridge).
  - Moving a last run far ahead would have quietly stopped scheduled publishing, backups, health checks and retention.
  - Verified before the fix, through the access-checked API: a reviewer, a contributor and the AI connection each overwrote it. Over HTTP, an editor could read it.
  - The fix (`src/cms/job-stats.ts`): only administrators read it through the API, and nobody changes it there. Payload's scheduler reads and writes it through the database adapter, which ignores access, so scheduling is unaffected. In the running app, the scheduler kept recording its runs after the change.
- **Cross-site request sweep** (`tests/e2e/origin-sweep.spec.ts`):
  - It finds every route in `src/app` that changes something. Each must check `Origin`, or be listed with a reason. Three are listed:
    - Payload's REST API: a cookie counts only from the origins in `csrf`;
    - `/api/ai/connect`: no session;
    - `/api/ai/request`: the AI key only.
  - Against the running app, a signed-in editor's request to each route from another site is refused, and the AI route doesn't accept that cookie either.
  - Payload's REST API ignores the cookie from another site. Creating, changing and deleting a page, site settings, and the person's own account all fail, and nothing changes.
  - Removing one route's check makes the sweep fail.
- **Other roadmap items checked:**
  - The API-key regression is ticked against #5: `test:security` and a browser test, both in CI.
  - The AI-live browser test uses a throwaway file (#4). Watching `.designos` while it ran showed no access to `ai-live.json` or `ai-local.json`.
- **Verified:**
  - `test:access` and `test:security` on a fresh database (p188).
  - The matrix fails without the fix ("nobody moves the job schedule").
  - New browser test: administrators read the job schedule but cannot change it; an editor can do neither, over HTTP.
  - Full browser suite on a fresh database (p188): 175 passed, 1 skipped, 1 failed. The failure was the new test's first version, which assumed the seeded account was an editor (it is an administrator). It was rewritten with a real editor account and passes. 577 unit tests, typecheck, lint and prettier clean.

## 1.0.0 — Editor API: a request that isn't JSON gets 400, not a server error

- **The bug:** three editor routes parsed the request body without a guard, so a body that wasn't JSON (or wasn't an object) from a signed-in person returned 500. With the server-error log (#133) each one also became a recorded server error. The routes:
  - `/api/quality`;
  - `/api/publication`;
  - `/api/protection`.
- **The fix:** each now answers 400. Every other route with a JSON body already did; all were checked.
- **Verified:**
  - New browser test `tests/e2e/malformed-json.spec.ts`: for each route, a body that isn't JSON, `null`, or a bare string answers 400, and no server error is recorded. It failed on the code before the fix (500 from `/api/quality`).
  - Full browser suite on a fresh database (p186): 173 passed, 1 skipped. Typecheck, lint and prettier clean.

## 1.0.0 — 1.0 Phase 9: nightly encrypted backups and a restore drill

Branch `feature/1.0-phase9-backups`, stacked on #133. Owner decision 2026-12-17: a separate Blob store, encrypted to a key the owner keeps offline, with 30 dailies and 12 monthlies.

- **Every night at 03:30 UTC** a job (`src/lib/backup/`) does three things:
  - **Dumps the whole database** from one consistent snapshot, as JSON lines. It needs no `pg_dump`, so it runs in a hosted function.
  - **Compresses and encrypts the dump** to the owner's public key: one-off X25519 key agreement, HKDF-SHA256, then AES-256-GCM in 64 KiB segments, each checked before it is released (the STREAM construction, as in age). A changed, reordered or cut-off file is refused.
  - **Stores it in a private Blob store** separate from the site's own (`DESIGNOS_BACKUP_BLOB_TOKEN`), with new media from the site's store copied alongside.
- **Retention:** the newest 30 dailies and 12 monthlies are kept. Media copies are kept.
- **Only the owner can read backups.** The site holds only the public key (`DESIGNOS_BACKUP_PUBLIC_KEY`). `npm run backup:keys` writes the private key to a file only the owner can read; it is never printed.
- **Status:** each run is recorded in `designos_backup_runs` (an additive migration). The site's signed status reports the last good backup, and whether backups are off or the latest failed, with the reason. The fleet turns that into an issue.
- **Restore drill** (`npm run backup:restore`):
  - Run it after `npm run migrate` on a new, empty database. It opens a backup (the newest, a named one, or a downloaded file) and restores it.
  - It runs in one transaction. Foreign keys are set aside while loading and put back after, which also checks the backup is consistent. Counters continue after the restored rows. Row counts are checked against the backup.
  - It refuses a database that holds the live site's record or already has content, and refuses a backup with rows in a table the database lacks rather than drop them.
  - `--check` only opens and counts a backup.
- **Every migrated database has every table.** Two tables were created only on first use: the site's own secret and the content import's record. A new migration creates them too, so a restore keeps their rows.
- **Docs:** OPERATIONS → Backups (set-up in four steps, and the drill), `.env.example`, and the fleet README.
- **Verified:**
  - **Unit tests:**
    - encryption round-trips at every chunk and segment size;
    - a changed file, a file cut between segments, a foreign file and the wrong key are all refused, and the wrong key releases nothing;
    - retention;
    - the settings;
    - media copying.
  - **`npm run test:backup`** on a fresh database, also in CI. It makes and migrates a second database. It checks:
    - a run stores an encrypted dump and new media, and keeps 30 dailies and 12 monthlies;
    - runs are recorded, including a failed one with its reason;
    - the drill opens a backup and refuses a changed one or the wrong key;
    - the drill restores **every row of every table exactly** (168 tables after the earlier CI suites, compared by count and content hash), and refuses a backup table with rows that the database lacks;
    - the drill refuses a database with content;
    - the nightly job runs through Payload's job queue.
  - **Bugs found and fixed:**
    - In the running app: Payload stores job names in a database enum, so the migration adds the new job's name.
    - In CI, where earlier suites share the database:
      - an import's record, created on first use, was missing from the restored copy;
      - resetting counters could fail on Linux, because Postgres may evaluate `pg_get_serial_sequence` on other schemas' tables. Counters now come from `pg_depend`.
  - **In the running app:**
    - the app's own scheduler ran the queued job and wrote the daily and monthly backups;
    - the fleet check read the last backup from the signed status, with no backup problem;
    - `npm run backup:restore` restored it into a new database.
  - **A restored copy served Live identically** to the original (same responses for `/`, `/blog`, `/sitemap.xml`, `/llms.txt`), and people signed in to its admin with two-factor.
  - Full browser suite on a fresh database (p184), with the test fleet key: 172 passed, 1 skipped.
  - Every database suite CI runs before and including the backups, in its order, passed on a fresh database (p187); integration, migrations, health, error log and the content check also on p185. 577 unit tests, the fleet tests, typecheck, lint and prettier clean.

## 1.0.0 — 1.0 Phase 9: server errors on Overview, in the bell and optionally in Sentry

Branch `feature/1.0-phase9-errors`, stacked on #132. Owner decision 2026-12-17: an in-app log, with optional Sentry.

- **Recording (`src/instrumentation.ts`):** Next's `onRequestError` records every server error in the site's database (`designos_errors`, an additive migration). That covers a page that fails to render, an API route that throws, and a form or button action that fails.
  - Errors are grouped by fault: numbers, ids and email addresses in the message are masked, so one fault is one row with a count, a first and last seen time, its path and route.
  - Kept: the error's type, message (up to 500 characters), the first 12 lines of its stack, and the path without its query. Nothing about the visitor is kept: no headers, cookies, query strings or addresses.
  - Recording gives up after a few seconds and never throws, so it can't change what the visitor sees.
- **Sentry:** with `SENTRY_DSN`, each error is also sent to Sentry as an event, with the same details and the commit as its release.
- **Overview → Server errors**, for editors and administrators:
  - It lists the last 7 days' groups, open ones first.
  - **Mark fixed** takes a group out of the open list. If the error happens again, the group comes back, marked as having returned.
  - The bell announces new errors and fixed ones that came back, to editors and administrators.
  - `/api/errors` (list and Mark fixed) is for editors and administrators only, with an origin check.
- **Retention:** the daily check removes groups not seen for 90 days.
- **Docs:** OPERATIONS (Server errors), `.env.example`.
- **Verified:**
  - Unit tests: the report keeps nothing about the visitor; grouping; the Sentry envelope; `onRequestError` never throws and runs only on Node.
  - `npm run test:error-log` on a fresh database:
    - grouping and counts;
    - Mark fixed, and the group coming back;
    - notifications for editors and administrators, but not contributors;
    - 90-day removal;
    - reporting writes to the log.
  - A new browser test at desktop and mobile:
    - visitors get 403 from `/api/errors`;
    - an editor sees the group with where and how often it happened;
    - the bell announces it;
    - Mark fixed is stored.
  - In the running app, a genuine server error went through Next's `onRequestError` into the log, and repeats were counted in one group. It came from `/api/quality` answering malformed JSON with a 500 instead of a 400, an existing bug. The panel was screenshotted at desktop and mobile.
  - Full browser suite on a fresh database (p178): 171 passed, 2 skipped (the fleet status test needs the test fleet key).

## 1.0.0 — 1.0 Phase 9: signed status, the fleet and uptime checks

Branch `feature/1.0-phase9-status`, stacked on #131. Owner decisions 2026-12-17: a registry repository with scheduled Actions, and uptime checked by it every 10 minutes.

- **`/api/status` on every site:**
  - Anyone gets only `{"ok": true}`, or 503 without the database. That is enough for an uptime monitor and does not reveal the version.
  - A request the fleet signed gets the full status, signed by the site: version, environment, commit, deployment, database (with its response time), applied and pending migrations, whether a release is Live, and the latest health check.
  - The signing is Ed25519 in both directions, so only public keys are shared. The site holds the fleet's public key (`DESIGNOS_FLEET_PUBLIC_KEY`, not a secret). It signs with a key derived from its own signing secret, so nothing new is stored, and its public key is in every answer.
  - A request is accepted for five minutes, and the answer repeats the request's time and the site's address, so neither can be replayed or redirected.
- **The fleet** (`fleet/`, kept out of sites made from Design OS):
  - `init.mjs` makes the fleet repository and `keys.mjs` makes its keys. The private key is written to a file only the owner can read, never printed.
  - `check.mjs` runs from the **Fleet check** workflow every 10 minutes. It:
    - checks each site's signed status, learning each site's key on the first answer and holding it to it after that (a changed key is reported, not trusted);
    - reads each site repository's open `designos/update-*` pull requests and last Production deployment;
    - compares the version with the latest Design OS release;
    - writes `STATUS.md`;
    - opens, updates or closes one issue labelled `fleet` per site.
  - Problems: down, database, unsigned, signature, migrations, health (none in two days, or blockers), backup (once sites report one), version, repository.
  - `dispatch.mjs` runs from the **Fleet update** workflow. It starts the chosen sites' Design OS update workflows for an urgent release. Owners still merge.
  - It never changes a site.
- **Docs:** `fleet/README.md` (setup in six steps, and what each problem means), OPERATIONS (Fleet), `.env.example`.
- **Verified:**
  - Unit tests: signing (5) and the fleet (11, `npm run test:fleet`; in CI only where `fleet/` exists).
  - A new browser test: the open answer reveals nothing; a signed request gets the full, signed status; a changed body fails verification; old, other-site and badly signed requests get only the open answer.
  - The real fleet check against the running app learned the site's key, read its version, and reported only the missing health check on a fresh database. Its second check was held to the pinned key.
  - Full browser suite on a fresh database (p175): 170 passed, 1 skipped.

## 1.0.0 — 1.0 Phase 9: the preview database check runs at start too, and fails closed

Branch `feature/1.0-phase9-preview-guard`, stacked on #130.

- **At start as well as at build:** a hosted code preview checks its database in `payload.config.ts` before anything reads or writes it, including the site secret. Before, it was checked only at build, so a preview whose database connection changed after it was built (a redeploy with different settings) was not checked again.
- **Fails closed:** a preview whose database holds no record of the live site cannot prove it is a copy, so it stops too. It says to redeploy Production once, or to deploy it first if the site has never been published.
  - Production records its database server at every build since 0.4.2, and Neon's preview branches copy that record.
  - The Design OS product repository is the one exception: its demo runs on a shared demo database that Production never records.
  - A preview that cannot reach its database does not start either.
- The check moved to `src/lib/database-identity.mjs`, so the app can use it. `scripts/database-identity.mjs` re-exports it for the build scripts.
- **Docs:** DEPLOY (the safety net now covers start and a missing record).
- **Verified:**
  - Unit: the live database, a copy, no record, no table, the product's demo, an unreachable database, and no check outside previews.
  - `test:preview-guard` (new, in both CI jobs) against a real database: no record stops; the live database stops; a copy starts; an unreachable database does not start.
  - In the running app, built and started as a hosted preview: with no record every page answered 500 and the log gave the explanation; with a copy's record the admin answered 200.
  - 560 unit tests. Integration, security, migrations and content check pass on a fresh database (p173). Full browser suite: 169 passed, 1 skipped (p173). Typecheck, lint and prettier clean.

## 1.0.0 — 1.0 Phase 8: skills and docs agree with the contract

Branch `feature/1.0-phase8-skills-docs`, stacked on #129.

- **Write target wording:** every skill and doc now says the same thing:
  - `live` drafts while the owner allows AI edits;
  - `local` for development without a live connection;
  - otherwise the exact change for the owner.
  - Two skills had told the AI to write to `local` when AI edits were off, which never reaches the site.
- **Stale environment wording:**
  - "Production approvals", "installer-provisioned accounts" and the retired `preview` profile are replaced in the contract, ARCHITECTURE, DESIGN_HANDOFF, the build, content, audit and launch-check skills, the `designos_context` description and the AI context file's own instructions.
  - The admin's "Start building" prompt now says CMS changes go only through the AI connection, never with database credentials.
- **AI limits** are stated in full wherever they are listed: approve, unlock, delete, verify facts, publish.
- **AI_CONNECTION** lists all 12 MCP tools.
- **Drift test** (`tests/unit/docs-consistency.test.ts`): AGENTS.md, START_HERE, the contract, README, EDITOR_GUIDE, every skill, subagent and current doc are checked. It fails on:
  - a named file or folder that does not exist (except where the line says to create it, in guides to an older layout, and in decision records);
  - an `npm run` script that does not exist;
  - an MCP tool that does not exist (database tables share the prefix and are recognised);
  - stale environment wording.
  - A skill seeded with four mistakes failed on all four.
- **Database skills:** AGENTS.md now says content changes only go through the AI connection, never SQL or database credentials. Neon's skills are for the hosting account only: branches, backups and connection settings the owner asked for. Neon's own `neon` and `neon-postgres` skills (installed locally under the gitignored `.agents/`) were moved out of the skills folder on this computer.
- **Verified:**
  - 559 unit tests, including the drift test (5), which passes on the corrected docs.
  - The database suites (AI, bridge, long-lived bridge, measurement, content check) pass on a fresh database (p170).
  - Full browser suite on a fresh database (p171): 169 passed, 1 skipped.
  - Typecheck, lint and prettier clean.

## 1.0.0 — 1.0 Phase 8: visual verification

Branch `feature/1.0-phase8-visual`, stacked on #128.

- **Screenshots** (`npm run screenshot`, MCP `preview_page`):
  - Full pages at 390, 768 and 1440 px (choose up to 6 widths from 320 to 2560), with reduced motion off and on. Up to 10 pages per run, from `live`, `local` or any address.
  - The page is scrolled through first, so lazy images load, then it waits for images and fonts. It does not wait for "network idle", which prefetching keeps busy: 2 pages × 3 widths × 2 motion settings took 13 s.
  - Each page's summary gives its status, title and main heading, whether it scrolls sideways (a layout break), console errors (with their address), and failed requests. Aborted prefetches are left out.
  - `preview_page` also returns the first screen at each width as images the AI can see. The full pages are files under `.designos/screenshots/`.
  - The browser is Playwright's Chromium, else the Chrome or Edge already installed.
- **Drafts** (`--draft`, `draft: true`):
  - The AI connection signs in: on live with its approved key, locally with the local AI account. AI accounts are exempt from the second sign-in step.
  - The sign-in header goes only to the site's own address, never to other hosts the page loads from.
  - The new `/api/preview?path=/about` turns on draft mode for one path, for a signed-in caller, and refuses dot segments.
  - So no new kind of token was needed: the AI already reads every draft through the bridge.
  - Draft screenshots hide the draft-preview and edit bars, so the page looks as visitors will see it.
- **Subagents:**
  - `design-reviewer` works from the screenshots: type, rhythm, contrast in context, focus, motion, crops, layout breaks.
  - `performance-auditor` uses real visitors' Core Web Vitals first, then Lighthouse 13.9.0 (pinned) to explain them, with Design OS's usual causes.
  - Both are added to `designos-audit`. `designos-build` runs `design-reviewer` before handover.
- **Core Web Vitals in the AI context:** `designos_context` includes `performance`: 28-day 75th percentiles per metric and device, and slow pages. Visit counts are left out.
- **Theme contrast in the crawler** (`audit_site`): the `--color-*` tokens a page declares are read, light and dark separately. Each pair that sections use and that falls below WCAG AA is reported once for the site, with both colours.
- **Docs:** AI_TOOLKIT (the `preview_page` and `audit_site` rows, the reviewer list, the CLI), and the `designos-audit` and `designos-build` skills.
- **Verified:**
  - 549 unit tests, including `theme-contrast.test.ts` (5): tokens read from the real theme stylesheet; the default theme passes; a failing pair reported once with its colours; dark mode checked separately; pages without tokens ignored.
  - In the AI-connection browser test (`ai-live.spec.ts`), against the running app:
    - a draft screenshot on live shows the AI's draft title, while the Live page does not;
    - `preview_page` through MCP returns two images for two widths.
  - By hand on the test app:
    - local draft screenshots open `/workspace-preview` without the preview bar;
    - `/api/preview?path=` refuses unsigned callers (401);
    - the crawler reads the page's theme tokens;
    - Lighthouse 13.9.0 runs with the auditor's exact command.
  - `test:measure` checks the AI context's Core Web Vitals and slow pages.
  - Full browser suite on a fresh database (p167): 169 passed, 1 skipped. All database suites, security, the migration check and the content check passed on a fresh database (p168).
  - Typecheck, lint and prettier clean.

## 1.0.0 — 1.0 Phase 8: a long-lived local bridge, and images from a URL

Branch `feature/1.0-phase8-bridge-serve`, stacked on #127.

- **Long-lived local bridge:**
  - **Before:** every MCP call to the `local` environment (and the older installer database profiles) started the CMS afresh, about 2 seconds each.
  - **Now:**
    - The MCP server keeps one `scripts/ai-client.ts serve` process per environment. It signs in once and answers one JSON request per line, in order.
    - Measured on a test database: the first read took 2.4 s, the next ones 17–24 ms.
    - Before every request it checks the AI account still exists with the same scope, so revoking it stops the next request.
    - It restarts when the site's code or env files change (it never runs old collection rules), stops after 10 idle minutes or a request over 3 minutes, and stops with the server.
    - `live` is unchanged (HTTPS).
- **Images from a URL:** `cms_upload_image` and `ai:request` uploads take `url` instead of `file`.
  - The image is downloaded on the developer's computer, never by the website's server, uploaded like a file, then removed.
  - Only `https://` on public addresses is accepted, each redirect checked: not this computer, private networks, link-local or cloud metadata addresses.
  - At most 20 MB (live uploads still stop at 4 MB). Only JPEG, PNG, WebP or AVIF, judged by the file's bytes, so SVG, GIF and web pages are refused with a clear reason.
- **Refactor:** env file loading moved into `scripts/ai-env.mjs`, shared by the CLI and the MCP server. Tests can point it, and the connection file, at temporary ones (`DESIGNOS_ENV_DIR`, `DESIGNOS_AI_CONNECTION_FILE`), so they never touch the folder's own `.env`.
- **Images from a file** go through one reader for `live` and `local`:
  - its real path must be inside the website folder, so a link cannot point outside it;
  - the file is checked and read through one handle, so it cannot be swapped in between;
  - its type comes from its bytes, as for addresses, so a renamed SVG or HEIC is refused and the name gets the right extension.
- **Docs:** AI_CONNECTION (images from a web address), AI_TOOLKIT (the long-lived bridge, `cms_upload_image`), ARCHITECTURE.
- **Verified:**
  - 544 unit tests, 13 of them new:
    - `mcp-bridges.test.ts` (7, with a stand-in bridge): one process answering in order; replaced when the site changes; refusals passed on; start-up failures explained; slow requests stopped; crashes answered; idle bridges stopped.
    - `fetch-image.test.ts` (9): files outside the folder, links out of it and non-images refused; image types by their bytes; public versus private addresses (IPv4, IPv6, mapped, metadata); clean file names; redirects re-checked; logins, other schemes, SVG, oversize, 404 and offline refused.
  - **`npm run test:ai-serve`** (new, in CI), on a fresh database:
    - the bridge signs in once and answers requests in order, including context, health and errors;
    - through the MCP server, the first local read took 2.4 s and the next 24 and 17 ms;
    - an image uploads through the bridge, and unsafe image addresses come back as tool errors;
    - a revoked account is refused on the next request;
    - the bridge exits when the MCP server closes.
  - The CLI refuses a private image address before reaching any database.
  - All the AI database suites, security, the migration check and the content check passed on a fresh database (p165).
  - The AI-connection browser test passed against the running app (p163). No app code changed since #127's full browser run (169 passed, 1 skipped).
  - Typecheck, lint and prettier clean.

## 1.0.0 — 1.0 Phase 8: AI reads, describe_collection and batches

Branch `feature/1.0-phase8-bridge-reads`, stacked on #126.

- **Reads** (`read`, `cms_read`):
  - **Before:** always 100 records a page, every field, ids only for related records, in the default order.
  - **Now:**
    - They take `limit` (1–100), `select` (field names, with `id` and `updatedAt` always returned), `sort` and `depth` (0–3), and say `totalDocs` and `hasNextPage`.
    - Field names in `select` and `sort` are checked, in the list form and Payload's object form. `__proto__`, `constructor` and `prototype` are refused, so a request cannot change an object's prototype (found by CodeQL on this PR, with a regression test).
    - In the MCP server, a result over 40,000 characters is saved to `.designos/tmp/` (removed after a day) and summarised with each record's id, title and `updatedAt`. Before, it was cut off at 150,000.
- **`describe`** (`describe_collection`):
  - A JSON Schema of a collection's or global's fields, built from the CMS's own config, so the site's bespoke collections are described like the built-in ones.
  - Each field says whether the AI may set it (`x-ai-writable`, from the field's own access rules: never sign-offs or approvals), whether a person can lock it, whether it is translated, and which collection an id points to.
  - With an `id`, it also gives each field's approval or lock. A locked field is not writable.
  - With no target, it lists what can be described. It works while AI edits are off.
- **`batch`** (`cms_batch`):
  - Up to 25 creates and updates in one transaction under the content lock. If one is refused (a lock, a newer edit, an invalid field), none is saved, and the error names the operation.
  - Each is checked and logged as a single write would be, in the batch, with its own rationale if it has one.
  - A retry with the same `requestId` applies nothing twice.
- **Docs:** AI_CONNECTION, AI_TOOLKIT, ARCHITECTURE and the `designos-content` skill (describe unfamiliar collections first; one task's related changes in one batch).
- **Verified:**
  - 531 unit tests, including `tests/unit/mcp-results.test.ts` (6): large reads saved and summarised; old saved reads removed; missing ids found in pages of 100; collections that could not be checked named.
  - **`npm run test:ai-bridge`** (new, in CI), on a fresh database, covers:
    - **Reads:** `limit`, `sort`, `select` and `totalDocs`/`hasNextPage`, and each bad option refused.
    - **Describe:** what can be described (not accounts); `verification` and `citable` not writable by AI; `statement` writable; lockable fields; a locked field's state, and that it is not writable; pages and globals; works while AI edits are off.
    - **Batch:**
      - three operations logged in one batch, each with its rationale and request id;
      - a retry applies nothing twice;
      - a stale or locked operation rolls back the others and is named in the error;
      - 0, 26, upload and unreachable-target operations refused;
      - a missing rationale and read-only mode refused.
  - The browser test (`ai-live.spec.ts`) runs `describe_collection`, `cms_batch` and `cms_read` with `select`, `sort` and `limit` through the MCP server against the running app.
  - Full browser suite on a fresh database (p163): 169 passed, 1 skipped. Every database suite, the migration check and the content check passed on a fresh database (p164).
  - Typecheck, lint and prettier clean.

## 1.0.0 — 1.0 Phase 8: AI bridge fixes

Branch `feature/1.0-phase8-bridge-fixes`, stacked on #125. Each audit finding was checked against the code first.

- **Clear errors from the AI connection:**
  - A body that is not JSON (or not one JSON object) is a 400 that says so. It was a 500, "The request failed on the server".
  - An invalid record lists every field with its path. The live site also returns `issues: [{ path, message }]`. `local` gives the same detail; it used to give only "The following field is invalid: composition".
  - Page and reusable-block compositions are checked before the write, with paths into the composition (`composition.content.0.props.mode`). Every problem comes back at once; the CMS's own check, for editors, names only the first.
  - SVG uploads are refused with the reason (they can carry scripts) and what to do instead. Other types outside JPEG, PNG, WebP and AVIF are refused by name.
- **MCP server:**
  - **`validate_composition`:**
    - Returns an error result (`isError`) when the composition is invalid.
    - Checks reusable blocks with `kind: "block"`.
    - With an `environment`, checks that every image, fact, case study, client, service, person, post, form and reusable block it points to exists there, and lists the missing ids.
  - **Timeouts:** a command that is stopped (a timeout or a signal) is reported as stopped. It used to surface as a JSON parse error, or as success with no output.
  - **Protocol version:** the server agrees a version it speaks (2025-11-25, 2025-06-18, 2025-03-26 or 2024-11-05) instead of echoing whatever the client asks for.
- **Alt-text budget:** the finding (the budget was charged before the 8 MB check) was already fixed in #120. A regression test now checks that an upload over 8 MB uses no AI call and no spend.
- **Docs:** AI_CONNECTION (errors, SVG), AI_TOOLKIT (`validate_composition`, protocol versions, timeouts), and the `designos-content` skill (validate against the environment).
- **Test fix:** two browser tests looked for any "NN/100" after **Check the whole site** and failed when a daily check's score tile was also on the page. They now look for the full report's score line.
- **Verified:**
  - 525 unit tests, including `tests/unit/ai-bridge-errors.test.ts` (6): field paths and the cap on a long list; SVG refused by name or type; the accepted image types; the records a composition points to, nested sections included.
  - `npm run test:ai-budget` now also checks that an upload over 8 MB uses no AI call and no spend.
  - **Browser test** (`ai-live.spec.ts`), against the running app with a live key:
    - bad JSON and a non-object body are 400s;
    - an invalid page composition returns its path (`composition.content.0.props.mode`);
    - SVG is refused;
    - the MCP server agrees a protocol version;
    - `validate_composition` finds a missing service on the live site (an error) and accepts an existing one;
    - an invalid composition and a block inside a block are errors.
  - Full browser suite on a fresh database (p160): 168 passed, 1 skipped, and 1 failure that depended on test order (fixed above, then re-run: passed). All database suites, the migration check and the content check passed on a fresh database (p161).
  - Typecheck, lint and prettier clean.

## 1.0.0 — 1.0 Phase 7: Optimise, safe AI fixes in one named batch

Branch `feature/1.0-phase7-optimise`, stacked on #124.

- **Before:**
  - The AI could only fix one field at a time, through the Suggest buttons.
  - `/designos-audit` wrote its fixes in an unnamed batch.
  - Changes by AI couldn't show one batch on its own.
- **Overview → Optimise** (administrators and editors; owner decisions 2026-12-17):
  - It lists what it can fix: image descriptions, search titles and descriptions, FAQ answers for the questions clients ask, and related links.
  - **Fix up to 25** or **Fix everything**. The page asks for one fix at a time and shows progress, with Stop.
  - It pauses at the AI's daily limit or spend cap, then continues on **Continue**.
  - The fixes are drafts in one named batch ("Optimise, 17 Dec 2026"), with a link to review the batch in Changes by AI: keep or undo each, or **Undo all**. Then Save to Preview → Publish. It never publishes.
- **Safety:**
  - Each fix re-checks the record and skips what a person has fixed since the run started.
  - FAQ answers must cite an Approved Fact and match a question clients ask.
  - Writes go through the AI change log as the suggestions AI account, so AI field rules, locks and `expectedUpdatedAt` apply.
  - Image descriptions are marked "Written by AI: check it".
  - One run at a time, and a lease stops two tabs doing the same fix.
- **Named batches for the AI connection:**
  - `batchName` on live writes (MCP `cms_write`/`cms_upload_image`, `DESIGNOS_BATCH_NAME` for `npm run ai:request`).
  - `/designos-audit` now applies its fixes as one named batch.
  - `/admin/ai-changes?batch=<id>` lists one batch.
- **Migration** (expand-only): `designos_ai_batches`, `designos_optimise_runs`.
- **Awaiting:** a run against the real Anthropic API, which needs the owner's key.
- **Verified:**
  - 519 unit tests, including `tests/unit/optimise.test.ts` (11): what is planned and in which order; records left out; FAQ questions given to the closest page; matching suggested questions; skipping what a person has fixed since; batch names and rationales.
  - `npm run test:optimise` (new, in CI) runs on a fresh database against a stand-in for Anthropic's API. It covers: the plan; a 25-fix run; one run at a time; two steps at once (one waits); then everything left; the image description marked as AI-written; search title and description; at most 3 related links; only the question clients ask, answered from an Approved Fact; every change in one named batch by the suggestions account with Optimise's rationale; no Preview or release made; undoing one change; pausing at the daily limit, then Continue and Stop; and `batchName` on an AI connection write (refused without a `batchId`).
  - New browser test: Optimise without AI, the route's checks, and Changes by AI filtered to one batch.
  - In the running app against a stand-in AI, at desktop, mobile, light and dark: ready, under way with progress, paused at the daily limit, Continue, the finished run with its fixes, and the batch in Changes by AI.
  - Full browser suite on a fresh database (p157): 169 passed, 1 skipped. Every database suite, the migration check and the content check passed on a fresh database (p156).
  - Typecheck, lint and prettier clean.

## 1.0.0 — 1.0 Phase 7: Search Console and Bing on Overview

Branch `feature/1.0-phase7-search`, stacked on #123.

- **Before:** search performance lived only in Google's and Bing's own tools, and nothing linked what people search for to the Search Strategy.
- **Connections** (owner decisions 2026-12-17), both set in hosting and read-only:
  - Google Search Console through a service account (`GOOGLE_SEARCH_CONSOLE_CREDENTIALS`, its email added as a Restricted user);
  - Bing Webmaster Tools through an API key (`BING_WEBMASTER_API_KEY`).
  - Keys are never shown or returned.
- **Daily fetch** with the Site health run (`src/lib/search-run.ts`), stored on the run:
  - Google totals, top searches and pages, sitemaps, and URL Inspection for up to 20 pages a day, rotating;
  - Bing searches, pages and its latest crawl.
  - A refusal is stored as what to fix, for example which email to add in Search Console.
- **Gaps:** questions people search that no page answers, and searches where the site appears past the first page. Brand searches and what the Search Strategy already lists are left out.
- **Overview → Search:** connections (with how to connect), totals, top searches, indexing (pages Google hasn't indexed), and gaps.
  - **Add to Search Strategy** adds a gap to Questions clients ask or Topics to be known for, as the person. Nothing is added automatically.
- **Also:** the "Visits and page speed" panel gets the same heading style as Site health. The heading was uppercased by the dashboard's `h2` rule.
- **Migration** (expand-only): `site_health_runs.search`.
- **Awaiting:** a check against a real Search Console property and Bing site. That needs the owner's service account and API key.
- **Verified:** 508 unit tests, including `tests/unit/search-data.test.ts` (9: gaps, merging both engines, strategy and brand exclusions, question detection, the settled window, Bing dates and sums, inspection rotation, key parsing, and an RS256 assertion verified with the public key). `npm run test:search` (new, in CI) runs the daily check on a fresh database against stand-in Google and Bing servers that verify the assertion's signature and the API key. It covers: totals, searches, pages, sitemaps, inspections and Bing's crawl stored; gaps found across both engines; inspections rotating and kept; refusals explained while the check still runs; nothing fetched when not connected; and Add to Search Strategy adding a line once, as an editor, after which the gap clears. New browser test for the not-connected state, the guidance and the route's checks; no key appears in responses. In the running app against a stand-in at desktop, mobile and dark: the daily check filled Search, and Add to Search Strategy added a topic. Full browser suite on a fresh database (p154): 168 passed, 1 skipped. Every database suite, the migration check and the content check passed on a fresh database (p153). Typecheck, lint and prettier clean.

## 1.0.0 — 1.0 Phase 7: page speed and visits from AI assistants

Branch `feature/1.0-phase7-measure`, stacked on #122.

- **Before:** nothing measured real visitors' page speed, and visits from AI assistants were invisible unless an owner set up third-party analytics.
- **Collected:** Live pages send Core Web Vitals (`next/web-vitals`) and one visit per page to the site's own `/api/measure`, without cookies (`src/components/site/Measure.tsx`).
  - On the first page of a visit, the referrer and `utm_source` are classified as ChatGPT, Perplexity, Claude, Copilot or Gemini, then discarded.
  - Do Not Track and Global Privacy Control are respected.
- **Stored:** only daily counts per page in `designos_measurements` (`src/lib/measure-store.ts`), with nothing that identifies a visitor. A day holds at most 1,000 pages, requests are throttled, and the daily Site health run removes counts after 400 days.
- **Shown:** Overview → **Visits and page speed**, covering 28 days:
  - visits from each assistant and the pages they send people to;
  - Loading (LCP), Responsiveness (INP) and Visual stability (CLS) at the 75th percentile on phones and computers, rated with Google's thresholds;
  - pages to speed up.
- **Switch:** "Measure page speed and visits from AI assistants" in Site Settings → Analytics & cookies. It's on by default and set by people only, like the other analytics settings.
- **Migration** (expand-only): the switch's column and the `designos_measurements` table.
- **Next:** Search Console (service account) and Bing Webmaster Tools (API key), with search gaps offered as "Add to Search Strategy" (owner decisions 2026-12-17), complete the Measurement item.
- **Verified:** 499 unit tests, including `tests/unit/measure.test.ts` (12: assistant detection by referrer and tag, look-alike hosts refused, path cleaning, threshold-exact buckets, the 75th percentile, and the beacon keeping only what is stored). `npm run test:measure` (new, in CI) on a fresh database covers: visits, assistants and pages summarised; the 75th percentile and ratings on phones and computers; slow pages only with enough visits; the 28-day window; concurrent beacons adding up; the 1,000-pages-a-day cap; and removal after 400 days. New browser test: a Live visit tagged from Claude sends only path, landing, referrer and tag, sets no cookies, leaving the page sends its vitals, and Overview shows both. Screenshots at desktop and mobile in light and dark. Full browser suite on a fresh database (p152): 167 passed, 1 skipped. Every database suite, the migration check and the content check passed on a fresh database (p150). Typecheck, lint and prettier clean.

## 1.0.0 — 1.0 Phase 7: daily Site health with history, trends and alerts

Branch `feature/1.0-phase7-health`, stacked on #121.

- **Before:** Site health ran only when someone pressed the button. Nothing was kept, Live was only crawled by the separate `npm run audit`, and nobody was told when something broke.
- **Daily run** (`src/lib/health-runs.ts`): a Payload task scheduled for 05:00 UTC through Payload's job scheduler, so the scheduler already set up for scheduled publishing runs it. Each run:
  - checks the workspace;
  - crawls Live (100 pages, 60 seconds; the crawl moved to `src/lib/audit/crawl.ts` and the audit CLI uses it too);
  - records the run in a new server-only `site-health-runs` collection, kept 400 days.
  - Editors and administrators can also run it now from Overview, at most once a minute.
- **Alerts** (`src/lib/health-alerts.ts`):
  - facts past their review date;
  - broken links in the workspace and on Live (404/410), each with a suggested redirect to the closest page that can be added in one click;
  - images without descriptions;
  - thin records (under 150 words);
  - questions no page answers.
  - Each run marks which alerts are new.
- **Where:**
  - Overview → Site health → Daily check shows the score, the change since the previous check, a trend of up to 60 checks (hover or arrow keys, with a "Recent checks" table), the crawl result and the alerts with links to fix them.
  - The existing button is now "Full report".
  - New alerts appear in the bell for editors and administrators.
- **Migration** (expand-only): `site_health_runs`, Payload's `payload_jobs_stats` and `payload_jobs.meta` (used by scheduling), and the new task's enum values.
- **Verified:** 487 unit tests, including `tests/unit/health-alerts.test.ts` (redirect suggestions, every alert kind, grouping and existing redirects, new-alert detection, Live 404/410 links, the audit's structured issues, and the trend geometry). `npm run test:health` (new, in CI) on a fresh database: a run against a stand-in Live site records the crawl (3 pages, 1 broken), a due fact, a broken workspace link with its suggested redirect and a 404 on Live; old runs are removed; editors get the bell notification and contributors don't; a repeat run has no new alerts; reviewing the fact and adding the redirect clears both; Payload's scheduler queues one job for the next 05:00 UTC, and running it records a scheduled run. In the running app at desktop, mobile and dark: run now, score and change, trend hover and arrow keys, alerts, and the one-click redirect. New browser test for run now, alerts and the redirect. Full browser suite on a fresh database (p148): 166 passed, 1 skipped. Every database suite, the migration check and the content check passed on a fresh database (p147). Typecheck, lint and prettier clean.

## 1.0.0 — 1.0 Phase 7: AI suggestions, accepted as drafts with Undo

Branch `feature/1.0-phase7-suggest`, stacked on #120.

- **Before:**
  - runtime AI only described images;
  - people wrote titles, descriptions, FAQs, links, structured data fields and translations by hand, and checked claims against Approved Facts themselves.
- **Where:**
  - an **AI suggestions** panel under Page check (Search & quality) for FAQs, internal links, structured data gaps, translation and claim check;
  - a **Suggest** button beside Search title and Search description (owner decision).
  - Alt text keeps its existing upload draft and Regenerate.
- **Who:** admins, editors and contributors (owner decision). Reviewers and AI accounts can't ask.
- **What the AI is given** (`src/lib/ai/suggest.ts`, `src/lib/ai/suggest-run.ts`):
  - the record's own text, read as the person asking (draft, in their language, no fallback);
  - verified Approved Facts only;
  - the Search Strategy (customer questions, prohibited claims, approved terminology);
  - for links, up to 40 indexable records per collection.
- **Checking each suggestion:** every suggestion is checked against the record before it is shown, and again on Accept:
  - fact IDs that aren't verified facts are dropped;
  - links only go to listed records;
  - structured data only fills empty fields from a fixed list per collection;
  - a translation needs a filled source field and another language the site offers;
  - a claim's sentence must be in the record, and a "supported" claim needs a fact;
  - FAQs are capped at 40.
- **Accepting:**
  - Accept goes through the existing AI change log (`runAIRequest`, live mode) as a separate "AI — suggestions" account. It is saved as a draft, with the person's name, the reason and the fact IDs in the rationale, and can be undone from Overview → Changes by AI.
  - The record must not have changed since the form loaded (409 otherwise). Unsaved form changes block Accept until saved.
  - Nothing is published, approved, verified or marked reviewed.
  - **FAQs** (owner decision): on pages, appended to the first FAQ section in the composition, or a new FAQ section; elsewhere, added to "Questions this page answers".
  - **Links** (owner decision): fill the Related, Services or Case studies fields. Links to pages show the page and anchor text as advice only.
  - **Claims:** prohibited and unsupported sentences are rewritten or removed; supported ones add the fact to Evidence.
- **AI off or failing:** the panel says AI suggestions are off, the field buttons are hidden, and the API answers 503 (off) or 429 (limit or budget) with a plain message. Editing by hand is unaffected.
- **Cost:** each request goes through the same call limit and spend caps as image descriptions (`askForSuggestions` in `src/lib/ai/spend.ts`), estimated from the context size and the kind's output cap. Claim checks use medium effort; the rest use low.
- **Providers:** Anthropic uses structured output with a cached rules block. The HTTPS contract gains `POST <AI_BASE_URL>/suggest`.
- **Fixed on the way:** Undo compared logged values by key order, so a group read back from jsonb in a different order counted as "changed since". Values are now compared with sorted keys.
- **Verified:** 477 unit tests, including `tests/unit/suggest.test.ts` (19: request building, mapping, every check, each kind's change, and each kind passing its own check again after a round trip through JSON). `npm run test:ai-suggest` (new, in CI) on a fresh database through a stand-in Anthropic endpoint: a reviewer is refused; a contributor asks; unknown fact IDs are dropped; the request carries the record, verified facts and strategy; an accepted title is a draft logged with the person's name and facts, and Undo restores it; a stale form and a forged field are refused; structured data, claim rewrite, claim evidence, links, a page FAQ into the composition and a French translation each apply; at the budget it pauses and with AI off it is off, with no API call. In the running app against a stand-in API, at desktop, mobile and dark: asking, cited facts, Accept from the field button (field updated, message shown, the panel's other suggestions kept across the reload), and advice-only page links. New browser test for the off state. Full browser suite on a fresh database (p144): 165 passed, 1 skipped. Every database suite and the content check on a fresh database (p143) passed. Typecheck, lint and prettier clean. No call to Anthropic's real API was made.

## 1.0.0 — 1.0 Phase 7: runtime AI through Anthropic, with spend caps

Branch `feature/1.0-phase7-runtime-ai`, stacked on #119.

- **Before:**
  - runtime AI (automatic image descriptions) needed an owner's own HTTPS service, and no direct provider existed;
  - the only limit was a count of calls a day.
- **Anthropic provider** (`AI_PROVIDER=anthropic`, `src/lib/ai/anthropic.ts`, `@anthropic-ai/sdk` 1.22.0, pinned):
  - `AI_MODEL`, default `claude-opus-5-5` (owner decision);
  - structured output `{text, reason}` at low effort;
  - fixed instructions first, with a cache breakpoint;
  - refusal fallback (`fallbacks: "default"`) on models that support it.
  - **Refusals:** an empty suggestion for a person to write.
  - **Errors:** an API error isn't charged, while a malformed answer is.
  - **Cost:** a fallback is costed at the dearer of the two models.
  - **Alternative:** the HTTPS contract still works when `AI_PROVIDER` is blank.
- **Spend caps** (`AI_DAILY_BUDGET_USD`, `AI_MONTHLY_BUDGET_USD`, default $2 and $20, owner decision) on the existing atomic `ai_usage` counter. The column is numeric, so there's no migration.
  - **Accounting:** the most a call can cost is held against both caps, then settled to its cost in millionths of a dollar (`src/lib/ai/pricing.ts`). Tokens are recorded per day and month.
  - **At a cap:** AI pauses; manual editing is unaffected.
  - **Call limit:** `AI_DAILY_LIMIT` still applies.
  - **Callers:** both the upload hook and the regenerate route go through `describeImage` (`src/lib/ai/spend.ts`).
- **Verified:** 458 unit tests, including `tests/unit/runtime-ai.test.ts` (prices, caps, provider choice, and the request sent through the SDK with a mock fetch: structured output, low effort, cache breakpoint, fallbacks, refusals, error charging). `npm run test:ai-budget` (new, in CI) on a fresh database: caps, settling, the month cap leaving the day untouched, 20 concurrent reservations with one allowed, and a full description through a stand-in Anthropic endpoint, then pausing at the cap without a call. In the running app, with the provider pointed at a stand-in API: an upload gets an AI draft description and Regenerate returns a suggestion, both sent as `claude-opus-5-5` with fallbacks. Full browser suite on a fresh database (p141): 163 passed, 1 skipped. Every database suite and the content check on a fresh database (p140) passed. `npm audit --audit-level=high` clean; typecheck, lint and prettier clean. No call to Anthropic's real API was made.

## 1.0.0 — 1.0 Phase 7: page scores and links to each fix

Branch `feature/1.0-phase7-score`, stacked on #118.

- **Before:**
  - the page check listed findings with no score and no way to reach the field;
  - empty "Blockers" headings showed;
  - the panel overflowed on phones;
  - Site health had one site score and linked only to the record.
- **Scoring** (`src/lib/page-score.ts`, pure): each finding belongs to **Search (SEO)**, **Answers (AEO)** or **Trust (GEO)**.
  - **Answers:** `seo.questions`, and Key answer, FAQ, Comparison and Summary sections.
  - **Trust:** evidence, Citation and Sources sections, prohibited claims, and words to use.
  - **Search:** everything else.
  - **Points:** from 100, a blocker costs 25, a warning 10 and a suggestion 4, overall and in its own area.
- **Page check panel:**
  - an overall score card with the three area scores;
  - findings grouped as Must fix, Should fix and Suggestions, with empty groups left out, each tagged with its area;
  - **Go to field** opens the tab holding the field (Payload renders only the open tab), scrolls to it and focuses it. Section findings on pages link to the composer.
- **Site health:**
  - each record finding links to its field with `?fix=<path>`, which the sidebar's page links read on load;
  - a **Pages by score** table lists every record, lowest first, with area scores and counts;
  - `SiteAudit.pages` also reaches AI through `site_health`.
- **Styles:**
  - score bands show as a coloured edge; numbers keep the text colour in light and dark;
  - the panel no longer overflows on phones (the structured-data preview's long URLs had widened it);
  - the score table scrolls inside a labelled, focusable region.
- **Verified:** 448 unit tests, including `tests/unit/page-score.test.ts`; `tests/e2e/page-score.spec.ts` at desktop and mobile (score card, Go to field across tabs, the site-wide table, and the Site health link opening the field); full browser suite on a fresh database (p137): 163 passed, 1 skipped; every database suite plus the content check on a fresh database (p138) passed; the panel and table checked by eye at desktop, mobile and in dark mode; typecheck, lint and prettier clean.

## 1.0.0 — 1.0 Phase 7: the page check uses Search Strategy

Branch `feature/1.0-phase7-strategy`, stacked on #117.

- **Before:** `seo.intent`, `seo.questions` and Search Strategy's customer questions, prohibited claims and approved terminology were collected, and given to AI as context. No check read them.
- **Now:** `src/lib/strategy-check.ts` (pure) is used by the page check (`auditContent`, through `/api/quality`) and by Site health.
  - **Prohibited claims (warning):** matched as whole words or phrases, in any case or accents, across the title, summary, every section and rich text.
  - **Words to use (recommendation):** lines such as "clients, not customers", "team (not staff or employees)" or "use X instead of Y" name a word to avoid.
  - **This page's questions (recommendation):**
    - a question is _asked_ when a FAQ item, Key answer or question heading shares at least three quarters of its key words (stemmed, filler words left out);
    - it is _covered_ when those words are only in the text, and the check suggests asking it;
    - otherwise it is reported as not answered.
  - **Purpose (recommendation):** when `seo.intent` is set, the page needs a call to action, form, contact or pricing section, or a Hero button.
  - **Site health:** lists the customer questions no indexable page answers, with a link to Search Strategy.
- **Language:** the page check uses the editor's language for stemming. Site health uses the main language.
- **Verified:** 444 unit tests, including `tests/unit/strategy-check.test.ts`; `tests/e2e/strategy.spec.ts` on a production build; full browser suite on a fresh database (p135): 161 passed, 1 skipped; every database suite plus the content check on a fresh database (p136) passed; the panel checked by eye at desktop and mobile; typecheck, lint and prettier clean.

## 1.0.0 — 1.0 Phase 7: crawler list review

Branch `feature/1.0-phase7-crawlers`, stacked on #116.

- **Before:** the answer-engine and training lists said "Review periodically". Nothing enforced a review, and they missed Amazon's crawlers, Meta's search and user fetchers, Mistral's index and training bots, and YouBot.
- **Reviewed 2026-12-17** against the vendors' crawler pages (Amazon's page checked directly; the others through current published lists that cite them):
  - **Answer engines, added:** `MistralAI-Index`, `Amzn-SearchBot`, `Amzn-User`, `meta-webindexer`, `meta-externalfetcher`, `YouBot`.
  - **Training, added:** `Amazonbot` (Amazon says it may train its models), `MistralAI-Training`.
  - **Kept:** `anthropic-ai`, no longer documented, so older opt-outs still hold.
  - **Comments:** the code notes that user-triggered fetchers may ignore robots.txt, and that Google-Extended and Applebot-Extended are control tokens.
- **Review record:** `crawlerReview` stores the version, date and vendor sources. `tests/unit/crawlers.test.ts` fails once `package.json` moves past that version, so the next release starts with a review (docs/OPERATIONS.md). It also checks:
  - that each token appears once, in one group, in a form robots.txt can match;
  - that the major answer engines and training controls are present.
- **Verified:** 431 unit tests, including `tests/unit/crawlers.test.ts`; robots.txt read from a production-mode build (`SITE_ENV=production`, port 3002) showing the search, answer-engine and training groups with every new agent; typecheck, lint and prettier clean.

## 1.0.0 — 1.0 Phase 7: llms.txt, llms-full.txt and languages

Branch `feature/1.0-phase7-llms`, stacked on #115.

- **Before:**
  - `/llms.txt` listed the release's pages under English headings with the company description and contact;
  - there was no full-text file;
  - `/fr/llms.txt` was not found, since root files passed through the proxy without a route.
- **Richer llms.txt** (`src/lib/llms.ts`, formatting only):
  - organisation details: location, areas served, expertise and languages;
  - a link to `llms-full.txt`;
  - pages, services and case studies, with the blog under **Optional** (which readers may skip, per llmstxt.org);
  - each other language's copy, and contact details with the website address.
- **llms-full.txt** contains:
  - each service with its address, summary and full visible text (clipped at 6,000 characters);
  - every question the site answers visibly, once each: FAQ sections and Key answers that ask one, with the page address;
  - the verified facts a person allows to be cited (#114), with their public sources and never their notes.
- **Languages:** the proxy serves `/fr/llms.txt` and `/fr/llms-full.txt` from the same routes in that language, with that language's addresses. A language the site doesn't publish is not found.
- **Gating:** both files come from the release visitors see (`src/lib/llms-data.ts`). On the live production site they are not found while answer engines are off in Search Profile.
- **Verified:** 427 unit tests; `tests/e2e/llms.spec.ts` on a production build (both files in English and French, an unpublished language not found); full browser suite on a fresh database (p133): 160 passed, 1 skipped; every database suite plus migrations, storage and content checks on a fresh database (p134) passed; the output read by eye; typecheck, lint and prettier clean.

## 1.0.0 — 1.0 Phase 7: answer-first sections

Branch `feature/1.0-phase7-answer-first`, stacked on #114.

- **Before:** pages had Questions and answers (FAQ), but no way to lead with a short direct answer, summarise, or compare options in a table.
- **Key answer:** a question as the heading, the direct answer and optional key points.
  - With a question and **Include in the page's FAQ structured data** on, it joins the page's FAQPage with any FAQ sections.
  - The page check asks for the answer and recommends about 40–60 words when it runs past 80.
- **Summary:** a short list of the main points.
- **Comparison table:**
  - a real `<table>` with a caption, column headers (`scope="col"`) and row headers (`scope="row"`);
  - a wide table scrolls in a labelled, keyboard-focusable region;
  - the page check flags rows with fewer values than options, and a table with neither heading nor caption.
- **FAQPage:** still described as structure for search and answer engines, with no promise of rich results (SECTIONS, EDITOR_GUIDE).
- **Contract fixture:** includes all three sections, so they are checked for overflow and WCAG 2.2 AA at 390 and 1440px.
- **Verified:** 423 unit tests; `tests/e2e/answer-first.spec.ts` (Live and the composer) and the contract fixture on a production build; full browser suite on a fresh database (p131): 159 passed, 1 skipped; every database suite plus migrations, storage and content checks on a fresh database (p132) passed; the page at 1440 and 390px, the composer list and the comparison fields screenshotted; typecheck, lint and prettier clean.

## 1.0.0 — 1.0 Phase 7: citations

Branch `feature/1.0-phase7-citations`, stacked on #113.

- **Before:** Approved Facts were private to the admin. Figures and testimonials could link to one, but nothing showed a source to visitors or search engines, and releases held no facts.
- **Owner decision (2026-12-17):** a fact is public only when a person opts it in.
  - It gets **Can be cited on the website** (people only, like verification) and a **Public source** (title, publisher, date, https web address).
  - The title is required once the box is ticked.
  - An AI or contributor change to the public source sends the fact back to Pending.
- **Releases:** each release holds `facts`, the public projection (`src/lib/public-facts.ts`) of verified, citable facts: id, statement and public source only.
  - Source notes, internal notes and links to records never enter a release.
  - Signed-in workspace views read the same projection live (`siteFacts`).
- **Sections:**
  - **Citation** quotes one fact with its source.
  - **Sources** lists the sources of chosen facts.
  - In the composer, both offer only facts that can be cited, and show a hint while empty; on Live, an empty one shows nothing.
  - Page check advice asks for the missing fact.
- **Structured data:** WebPage `citation` lists each cited work as a CreativeWork (name, publisher, url, datePublished).
- **Contract fixture:** now includes a citable fact, so both sections render on the fixture page and pass the WCAG checks.
- **Migration:** `20261217_120923_citable_facts` (expand-only).
- **Verified:** 420 unit tests; `tests/e2e/citations.spec.ts` and the contract fixture (now with a citable fact, WCAG 2.2 AA at 390 and 1440px) on a production build; full browser suite on a fresh database (p129): 157 passed, 1 skipped; every database suite on a fresh database (p128) passed, with `test:releases` checking that a release holds only the public projection and `test:ai` that AI cannot make a fact citable; migrations, storage and content checks (p130) passed; the Live page, the fact fields (390px) and the composer screenshotted; typecheck, lint and prettier clean.

## 1.0.0 — 1.0 Phase 7: E-E-A-T and freshness

Branch `feature/1.0-phase7-eeat`, stacked on #112.

- **Before:** posts showed their publish date only. Nothing showed or told search engines when content was last updated or who reviewed it, and authors' bios were only on their own pages.
- **Last updated:** an end-of-article line (`.page-freshness`, `src/lib/freshness.ts`), shown:
  - on services and case studies;
  - on posts changed after the day they were published;
  - on pages that turn on **Show "Last updated" on the page** (owner decision, 2026-12-17).
- **Reviews:**
  - `lastReviewed` and `reviewedBy` (a Team member) sit beside `claimsReviewed` on every content collection, with the same people-only access (`signOffField`), so AI and contributors can't set them;
  - an AI or contributor change to the content clears them (`src/cms/approvals.ts`), and setting or clearing one is written to the activity log;
  - visitors see "Reviewed by _name_ on _date_", linked to the person's page;
  - WebPage gets `lastReviewed` and `reviewedBy` (the person's `@id`).
- **Author bios:** an **About the author(s)** section after a post shows each author's name, role and bio.
- **Text:** four interface phrases, in English and the 25 built-in languages, and editable.
- **Migration:** `20261217_114058_review_freshness` (expand-only).
- **Verified:** 416 unit tests; `tests/e2e/freshness.spec.ts` on a production build; full browser suite on a fresh database (p126): 154 passed, 1 skipped, with the 2 foundation failures caused by a leftover Team member from a screenshot script and passing once it was removed; every database suite plus migrations, storage and content checks (p127) passed, with `test:ai` now checking AI cannot record a review; the service, post and admin fields screenshotted at 1440 and 390px; typecheck, lint and prettier clean.

## 1.0.0 — 1.0 Phase 7: the entity graph

Branch `feature/1.0-phase7-entity-graph`, stacked on #111.

- **Before:**
  - the address was a single text block;
  - nothing described a local business's position or hours, or what a service is and where;
  - each language's person page had its own Person `@id`, and post authors and the organisation didn't link to it;
  - the organisation named no people or expertise;
  - pages had no `primaryImageOfPage`, and the sitemap had no images.
- **New fields** (`src/cms/fields/entity.ts`, migration `20261217_112306_entity_graph`, expand-only):
  - **Site settings:** Address for search engines (street, town, region, postcode, two-letter country code); Local business details, shown for local business types (map position, opening hours by day); About the organisation (founders from Team, areas of expertise, areas served, other profiles, https only).
  - **Services:** Kind of service and Areas served, on the Search & quality tab.
  - Country codes, 24-hour times and profile addresses are validated.
- **Structured data** (`src/lib/search/metadata.ts`):
  - `personId(slug)` is one Person `@id` per person (their main-language team page), used by their page, the team list, post authors, founders and employees;
  - PostalAddress uses the parts when any are set, and the address as written otherwise;
  - LocalBusiness `geo` and `openingHoursSpecification` appear for local business types only;
  - `areaServed` and `sameAs` (social links plus profiles);
  - on the home page, `founder`, `employee` (Team, without demo people) and `knowsAbout` (expertise plus published services; `src/lib/search/organisation.ts`);
  - a Service's `serviceType` and `areaServed` (the organisation's when it names none);
  - WebPage `primaryImageOfPage` (the lead image, or the first section's when it is a Hero);
  - team pages add `url` and `image`.
- **Image sitemap:** each sitemap entry lists the images its page shows as content (lead image and section images, not decorative ones or phone versions; portraits for people), from the release.
- **Verified:** 411 unit tests; `tests/e2e/entity-graph.spec.ts` on a production build (Live home page, service and person page); full browser suite on a fresh database (p124): 155 passed, 1 skipped; every database suite plus migrations, storage and content checks (p125) passed; the Site settings fields screenshotted at 1440 and 390px; typecheck, lint and prettier clean.

## 1.0.0 — 1.0 Phase 7: IndexNow key at the root; Vimeo thumbnails

Branch `feature/1.0-phase7-indexnow`, stacked on #110.

- **IndexNow.**
  - **Before:** `keyLocation` was `/api/indexnow-key`. A key file vouches only for its own folder and below, so it covered `/api/*`, not the pages listed, and robots.txt blocks `/api` too.
  - **Now:** `src/proxy.ts` serves exactly `/<INDEXNOW_KEY>.txt` from the key route, and `keyLocation` points there. A key IndexNow would reject (not 8 to 128 letters, digits or dashes) is skipped with a warning.
- **Video thumbnails.**
  - **Before:** a Vimeo Video section's VideoObject had no `thumbnailUrl`, which is required (the audit flagged it).
  - **Now:** the section's poster is the thumbnail for both providers (YouTube's own otherwise). A Vimeo video without a poster isn't listed, and the page checks recommend adding one.
- **Verified:** unit tests (402); `tests/e2e/search-output.spec.ts` on a production build with a test key (the key at `/<key>.txt`, 404 for another name; a published Vimeo video listed with the release's copy of its poster, and one without a poster not listed); full browser suite on a fresh database (p121): 154 passed, 1 skipped; every database suite (p122) passed; typecheck, lint and prettier clean.

## 1.0.0 — 1.0 Phase 6: the contract fixture page, and the docs for Phase 6

Branch `feature/1.0-phase6-docs`, stacked on #109. It completes Phase 6.

- **Before:**
  - SECTIONS said a section's `example` was used by "the contract fixture page", but no such page existed;
  - `section:new` had no fixture entry, so the Phase 6 Sections item stayed open;
  - the skills predated the Phase 6 APIs.
- **Fixture:**
  - `contractFixture(records)` (`src/editor/registry/fixture.ts`) builds one page with every registered section: Design OS's listed with their variants (Hero layouts, Text widths, image sides, sizes, a highlighted plan, Columns with content), and each site section's `example` and new `variants`, checked against its schema like `example`;
  - top-level sections are named `fixture-<n>`, and the image, form and reusable block are the caller's.
- **Checks:**
  - `tests/unit/fixture.test.ts` fails when a registered section is missing or a site section has no `example`;
  - `tests/e2e/contract.spec.ts` creates its own image, form and block, publishes the fixture, and at 390 and 1440px checks every section is on Live, nothing runs off the side, and axe reports no WCAG 2.0, 2.1 or 2.2 A/AA violations;
  - the test written by `section:new` now checks the new section is on the fixture page.
- **Docs:**
  - SECTIONS: the fixture page, example and variants, and three rules for site section props (`<singular>Id(s)` references and why, links checked only as `linkRef`/`href` and Markdown in the named text props, and languages: props per page language, site collections `localized: true`);
  - DESIGN_HANDOFF covers the Phase 6 APIs;
  - the designos-new-section, designos-build and designos-import-design skills use tokens, chrome parts, appearance, containers, motion, the naming and link rules, and the fixture.
- **Verified:**
  - fixture unit tests;
  - the contract test passes, and its phone and desktop screenshots were checked. It found one fixture mistake, Markdown in the plain-text Intro and Call to action, since fixed;
  - `section:new` was run for a throwaway section: its generated tests, including the fixture check, passed, and the section was removed;
  - full browser suite on a fresh database (p119): 152 passed, 1 skipped; every database suite (p120) passed; 398 unit tests; typecheck, lint and prettier clean.

## 1.0.0 — 1.0 Phase 6: scheduled sections

Branch `feature/1.0-phase6-scheduled`, stacked on #108. The owner chose scheduled sections for 1.0 and A/B variants after it (2026-12-17).

- **Schedule:**
  - any section can have a `schedule`: `from` and/or `until`, exact moments, with the start before the end;
  - in the composer, the **Schedule** field takes dates and times in the editor's time zone;
  - scheduled sections stay visible to edit, outlined, with a note ("Not shown yet: shown from …", "Shown until …", "No longer shown: …").
- **Live:**
  - `Sections` leaves out sections outside their window before counting positions, so the first shown is treated as the opening section;
  - `SectionView` leaves them out at any depth (containers, reusable blocks);
  - FAQ structured data and search text leave them out too.
- **On time with cached pages:**
  - each time Live changes, the waiting `refreshLive` jobs are replaced by one per future start or end in the new Live release (the soonest 50, within a year);
  - each job renders the cached Live pages again, through the existing timed-job runner;
  - outside a Next.js request the job fails and retries;
  - hourly regeneration remains the safety net.
- **Site health** recommends removing a section whose schedule has ended.
- **Migration:** expand-only, adding `refreshLive` to the job type enums.
- **Docs:** SECTIONS, EDITOR_GUIDE, OPERATIONS (scheduled publishing), contract rule 14.
- **Verified:**
  - `tests/unit/schedule.test.ts`: window states, nested filtering without changing the stored page, edges (future, sorted, capped, within a year), schema checks (exact moments, start before end, no extra keys), search text, composer wording, and the Site health recommendation;
  - `tests/e2e/scheduled-sections.spec.ts`:
    - a backwards window is refused on publish;
    - the composer marks each scheduled section with its note, and the Schedule field shows the time;
    - Live shows only the section without a schedule;
    - publishing queued refresh jobs at the right moments;
    - after the start time the cached page still hid the section, until the job ran, then Live showed it;
  - full e2e suite on a fresh database: 151 passed, 1 phone-only skip. Every database suite passes, migrations included. 395 unit tests; typecheck, lint and prettier pass.

## 1.0.0 — 1.0 Phase 6: motion toolkit

Branch `feature/1.0-phase6-motion`, stacked on #107.

- **Before:**
  - there were four entrance presets, revealed by an IntersectionObserver;
  - there was no shared way to check reduced motion in a component;
  - pages changed without transitions;
  - nothing stopped a heavy animation library from landing in every page's first-load JavaScript.
- **Presets:**
  - "One part after another" (`stagger`): the section stays and its parts arrive in turn. The parts are the section's children, or what the renderer marks `data-motion-item`, up to 9 steps 90ms apart.
  - "Rise with scrolling" (`scroll`): tied to the scroll position with `animation-timeline: view()` where supported, otherwise an ordinary rise.
  - Editors see clearer names for every preset.
- **`useReducedMotion()`** (`src/lib/use-reduced-motion.ts`): it follows `prefers-reduced-motion` as it changes, and answers `true` on the server and during hydration.
- **Page transitions:**
  - `siteLayout.pageTransition` (`'fade'`, `'rise'` or the site's own class, checked) wraps the main content in React's `<ViewTransition>`, keyed by page;
  - the old page leaves quickly and the new one arrives on the motion tokens;
  - reduced motion turns them off, and they're off by default.
- **Heavy libraries off the critical path:**
  - a lint rule refuses GSAP, Motion and Framer Motion, Three.js and React Three Fiber, Lenis and Lottie anywhere but an island's `Interactive.tsx` or a `*.lazy.tsx` file;
  - SECTIONS "Motion" documents the pattern (`WhenVisible`, the still version first, `transform` and `opacity` only, pausing off screen) and its budget (under about 80 kB compressed per lazy chunk, no change to first-load JavaScript, no layout shift).
- **Docs:** SECTIONS "Motion", contract rule 14, EDITOR_GUIDE.
- **Verified:**
  - `tests/unit/page-transition.test.ts`: page transition names, off by default and checked; the schema accepts the new presets and refuses unknown ones;
  - `tests/e2e/motion.spec.ts`:
    - stagger parts are numbered and hidden until the section arrives, then shown with 90ms steps;
    - the scroll preset runs `designos-scroll-in` on a view timeline, hidden below the screen and shown when centred;
    - with reduced motion everything is visible and the scroll animation is off;
  - the lint rule refuses `gsap` in an ordinary file and allows it in `Interactive.tsx` and `*.lazy.tsx`;
  - with `pageTransition: 'rise'` set temporarily (since reverted), following a menu link started a view transition with the main content carrying the `rise` class, and the rules were in the page's styles;
  - full e2e suite on a fresh database: 150 passed, 1 phone-only skip; 388 unit tests; typecheck, lint and prettier pass.

## 1.0.0 — 1.0 Phase 6: global chrome

Branch `feature/1.0-phase6-chrome`, stacked on #106.

- **Before:**
  - a site could replace the whole header or footer, or add regions around the main content (#63);
  - it couldn't reuse the parts of Design OS's header;
  - menus didn't show where the visitor was;
  - on phones the full menu wrapped above every page.
- **Parts to compose:**
  - `SiteFrame.tsx` exports `SiteLogo`, `MainMenu`, `LanguageSwitcher` and `FooterNavigation`;
  - the default header and footer are built from them;
  - a site's `src/site/layout.tsx` can arrange them in its own markup.
- **Where the visitor is:**
  - the chrome gets `path`, the page's address without a language or Preview prefix;
  - `linkState(url, path)` returns `'page'` or `'section'`; `itemActive(item, path)` checks a main-menu item and everything in its dropdown or mega menu;
  - the default menu gives the link to this page `aria-current="page"` and marks the item leading to it (`is-active`, shown in bold), and the footer marks its link too.
- **Responsive menu** (`ResponsiveMenu`):
  - up to 767px, it folds its children behind a button labelled with the new translated phrase "Menu" (all 26 languages);
  - the button reports `aria-expanded`; Escape closes the menu and returns focus to it; following a link closes it;
  - without JavaScript everything stays visible;
  - the default header uses it for the main menu and language links.
- **Docs:** SECTIONS (where the visitor is, parts, phones), EDITOR_GUIDE, and a new contract rule 20 for bespoke chrome.
- **Verified:**
  - `tests/unit/navigation-state.test.ts`: page and section matching, trailing slashes, queries and fragments, other sites, home only on itself, and dropdown and mega items with hidden links ignored;
  - `tests/e2e/chrome.spec.ts`, desktop and phone:
    - wide screens mark `/services` as the page, and as the section on a service, with no Menu button;
    - on a phone the menu is folded and opens from the button with no axe violations;
    - Escape closes it and returns focus to the button;
    - following a link closes it;
    - without JavaScript every link shows and there's no button;
    - screenshots checked;
  - full e2e suite on a fresh database: 149 passed, 1 phone-only skip; 386 unit tests; typecheck, lint and prettier pass.

## 1.0.0 — 1.0 Phase 6: tokens, dark colours and cascade layers

Branch `feature/1.0-phase6-tokens`, stacked on #105.

- **Before:**
  - only the eight colour tokens existed, applied as an inline style on `<body>`;
  - sizes, spacing, radius, shadow and motion were literals scattered through CSS;
  - there was no dark mode;
  - Design OS's CSS and a site's competed on specificity and order.
- **Scale tokens** (`src/design-system/scale.ts`):
  - the groups: type scale, spacing, radius, shadow, durations and easings, as `--text-*`, `--space-*`, `--radius-*`, `--shadow-*`, `--duration-*` and `--ease-*`;
  - a site changes or adds steps in `src/site/tokens.ts`, a new site registry. Step names and values are checked, so a value can't break out of its declaration or the stylesheet;
  - the entrance presets now use `--duration-slow` and `--ease-enter`, with unchanged default values.
- **Dark colours** (owner decision: follow the device, plus a remembered switch; editors choose whether a site offers it):
  - **Theme:** Theme → Dark colours has **Colour modes** (Light only, or Light and dark), eight dark colours with neutral defaults, and their own contrast check.
  - **Public site:** it gets one generated token stylesheet (`themeCSS`), replacing the inline body style. The dark set applies under `prefers-color-scheme: dark` unless the visitor chose light, and whenever they chose dark.
  - **Switch and first paint:** `ColorModeToggle` (an `aria-pressed` button, labelled with the new translated phrase "Dark mode" in all 26 languages) remembers the choice. `public/designos/color-mode.js` applies it before the first paint, with the request's nonce on Preview and as a same-origin file on Live.
  - **Browser colours:** the viewport's `theme-color` and `color-scheme` follow both modes.
  - **Headers:** chrome gets `darkMode`. The default header shows the switch.
  - **Starting colours:** a site can set them, light and dark, in `src/site/tokens.ts`.
  - **Site health:** when a site offers dark colours, it checks their contrast too, marking each pair "(dark)".
- **Layers.** `src/styles/layers.css` fixes `@layer designos.tokens, designos.base`. The core public CSS (proof, media, typography) is in `designos.base`. Site CSS stays unlayered and wins over Design OS's whatever its specificity.
- **Migration:** an expand-only migration adds `color_modes` (default `light`) and the dark columns (with defaults) to the theme and its versions.
- **Verified:**
  - `tests/unit/tokens.test.ts`:
    - the stylesheet, its layer and dark rules;
    - invalid colours fall back to defaults;
    - both default palettes pass every contrast pair;
    - scale overrides, with unsafe names and values refused;
    - inline tokens for the composer.
  - `tests/e2e/dark-mode.spec.ts`:
    - the Theme screen sets the colour modes and shows the dark colours and their contrast check;
    - on Live, a dark device gets the dark background with the switch pressed and `color-scheme: dark`;
    - switching to light is applied again before paint after a reload;
    - a light phone can switch to dark;
    - a light-only site ignores the device and has no switch or script;
    - screenshots checked.
  - Full e2e suite on a fresh database: 147 passed, 1 phone-only skip. Every database suite passes, migrations included. 384 unit tests; typecheck, lint and prettier pass.

## 1.0.0 — 1.0 Phase 6: containers, nested up to three deep

Branch `feature/1.0-phase6-nesting`, stacked on #104.

- **Before:** only Columns could hold sections, one level deep. A dozen places walked Columns' `first`/`second`/`third` by hand (validation, repair, versions, locks in the server and composer, issue messages, activity, quality). A design wanting tabs or panels of ordinary sections had no way to build them.
- **Containers.** A site section can declare `slots: { panels: 'Panels' }`:
  - each slot becomes a list of up to 12 sections of any kind, with an empty default;
  - the composer gets a drop zone per slot;
  - the renderer draws it with `ctx.slot('panels')`.
    Slot names are checked like props: camelCase, not reserved, not also a prop, and labelled.
- **Limits** (`maxNesting = 3`, `nestingProblems`):
  - at most three levels deep;
  - never Columns directly in Columns;
  - at most 200 sections in all.
    Saves check every level. Pages show what fits and skip the rest. The repair screen names the section.
- **One walker.** `slotsOf`, `innerSections` and `allSections` replace the Columns-only code. Everything works at any depth:
  - validation;
  - repair (`repairSection` to `maxNesting`);
  - upcasting stored versions;
  - section locks:
    - the server already compared whole sections;
    - the composer now locks a section inside any locked ancestor, not only a locked parent;
  - issue messages;
  - activity;
  - quality checks;
  - the reusable-block loop check;
  - rendering.
- **Schema.** Slots are recursive (`z.lazy`). The AI catalog now shares one definition of every section instead of copying all of them into each Columns slot: 407 KB down to 188 KB. It also lists each container's `slots` and `maxNesting`.
- **Verified:**
  - `tests/unit/nesting.test.ts`, using a mocked site container:
    - slots and defaults;
    - three deep valid, four refused, Columns in Columns refused, but allowed with a container between;
    - IDs and reusable blocks checked at depth;
    - pages show what fits;
    - diagnosis;
    - upcasting two deep;
    - repair at depth;
    - locks;
    - issue paths;
    - rendering;
    - slot-name checks.
  - In the running app (production build, fresh database), with a temporary site container `Panels`, since removed:
    - a four-deep page is refused (400);
    - in the composer, Panels › Columns › Introduction opens, editing two levels down updates in place, and a new section dragged into the second column saves into the right slot;
    - Live renders all three levels;
    - locking the outer container shows the inner section as locked in the composer, and the server refuses a change to it (423);
    - screenshots checked.
  - 379 unit tests; typecheck and lint pass. Every database suite passes on a fresh database.
- **Also fixed: the onboarding tour's highlight could miss its target.**
  - **What happened:** the tour looked up the part each step explains once, when the step opened. If that part was still loading (seen on CI, as a failed `tour.spec.ts` on #101's Node 24 job), the step showed no highlight.
  - **The fix:** it now watches the page for up to 5 seconds and highlights the part when it appears.

## 1.0.0 — 1.0 Phase 6: section appearance options

Branch `feature/1.0-phase6-appearance`, stacked on #103.

- **Before:** sections had a motion preset and an anchor name, but no shared way to set a background, spacing or which screens show them. A design had to add its own props per section.
- **Appearance** (`src/lib/appearance.ts`): every section has an optional `appearance: { tone, spacing, show }`.
  - **Lists:** tones and spacing come from Design OS's lists (tones `default`, `subtle`, `contrast`, `accent`; spacing `default`, `compact`, `spacious`), or from the site's own in `src/site/appearance.ts` (a new site registry), list by list. `default` always comes first.
  - **Show on:** `all`, `small` (up to 767px) or `large`.
  - **Storage:** values need only be safe names, so a value a site later drops leaves pages valid and has no effect. The catalog describes the current values for AI tools.
- **Composer:**
  - an **Appearance** group (Background, Spacing, Show on) on every section, Design OS's and the site's own;
  - screen-limited sections stay visible, with a dashed outline.
- **Rendering:**
  - `MotionWrap` adds the classes (`tone-*`, `spacing-*`, `show-*`), for top-level and nested sections;
  - each tone remaps the theme's tokens inside the section, so every pair Theme → Colours checks still holds;
  - a new checked pair, links on panels (accent on surface), covers the panel tone;
  - `appearance` is reserved for site sections.
- **Verified:**
  - `tests/unit/appearance.test.ts`:
    - classes, unlisted values ignored;
    - the site's lists with the default first;
    - lenient but safe storage;
    - the wrapper and composer marking;
    - the new contrast pair.
  - `tests/e2e/appearance.spec.ts`:
    - the composer shows the stored tone, changes spacing and saves `{ tone, spacing }`, and marks screen-limited sections;
    - on Live at 1440px, the phones-only section is hidden; at 390px the larger-screens one is;
    - the inverted section's background is the theme's text colour, with a heading in another colour;
    - screenshots checked.
  - Full e2e suite on a fresh database: 146 passed, 1 phone-only skip. 372 unit tests; typecheck, lint and prettier pass.

## 1.0.0 — 1.0 Phase 6: section:new and client islands

Branch `feature/1.0-phase6-section-scaffold`, stacked on #102.

- **Before:** a site's own section had to be written by hand in two registries, from the example in docs/SECTIONS.md. Nothing generated its files or test, and no primitive held a heavy interactive part back until it was needed.
- **`npm run section:new -- <Type>`** (`scripts/section-new.ts`, `scripts/section-scaffold.ts`) writes `src/site/sections/<Type>/`:
  - `schema.ts`: empty defaults and a filled-in `example`;
  - `index.tsx`: fields and renderer, with a note on `load`;
  - a CSS module;
  - `<Type>.test.ts`: registered, example fits, renders example, nothing empty from defaults;
  - with `--island`, `Island.tsx` and `Interactive.tsx`.
- **Registration and safety:**
  - it lists the section in `schemas.ts` and `index.ts` (after the last import, at the end of the array) and formats the files;
  - both registries are edited in memory first, so a bad or taken name, an unknown category or an unrecognisable registry changes nothing.
- **`example`** on `defineSectionSchema`: sample props for tests, the contract fixture page (Phase 10) and AI tools, listed by `npm run sections -- catalog` and refused by `checkSiteSection` when they don't fit the schema.
- **`WhenVisible`** (`src/components/sections/WhenVisible.tsx`):
  - shows server-rendered content until the box is within 200px of the screen;
  - then renders its children (a `React.lazy` component) inside Suspense, so the content stays until the code arrives.
  - `React.lazy` is used rather than `next/dynamic`, whose own Suspense would blank the section while loading.
- Vitest also runs `src/site/**/*.test.{ts,tsx}`, so a site's section tests run with `npm test`.
- **Verified:**
  - `tests/unit/section-scaffold.test.ts`: names, files, both registry entries, a second section appended, refusals change nothing, lists in any layout, examples checked.
  - **Running app:** a section scaffolded with `--island` and given a loader (then removed) passed typecheck, lint, its own test and every unit test, and built. In the running app:
    - it appeared in the composer's add panel and preview;
    - on Live, its loader read the release's services (3);
    - below the fold its island waited, and scrolled near it fetched one chunk and became interactive;
    - the home page never loaded that chunk.

## 1.0.0 — 1.0 Phase 5: site search index

Branch `feature/1.0-phase5-search`, stacked on #101.

- **Before:** every search read every page, post, service and case study (up to 2,000 of each), then scanned their text for each term as substrings. It had no stemming, typo tolerance or snippets. Chinese and Japanese only matched exact runs, and Hindi words split at their vowel signs.
- **Index** (`src/lib/search-index.ts`): each release body carries a `search` index, built when the release is saved and after the size check.
  - **Contents:** the searchable records as `[collection, id]`, and terms weighted by where they appear (title 6, summary 3, text 1).
  - **Terms:** folded for case and accents, lightly stemmed (English, plus Romance-language plurals). Chinese and Japanese are split into character pairs; combining marks stay in their words.
  - **Older releases** get an index built once per process. The signed-in workspace searches its drafts with a per-search index.
- **Queries:**
  - every word must match, either exactly (after stemming), as the start of a longer word (4+ letters), or within one typo (two from 8 letters, swaps included);
  - common English words are ignored unless they are all that was typed;
  - ranking is by weight, so a title outranks a summary, which outranks the text.
- **Results:** a snippet of about 24 words around the first match, with the matched words in `<mark>`. Marked words are bold in the text colour, so no highlight colour can fail contrast. Titles, addresses and snippets come from the release's records, so the index never repeats content.
- **Verified:**
  - `tests/unit/search-index.test.ts`:
    - stemming, scripts (Latin with accents, Hindi, Chinese);
    - every-word matching and ranking;
    - protected and noindex records left out;
    - stems, prefixes, typos and transpositions;
    - short words staying exact;
    - common words;
    - snippets;
    - hits with address and kind.
  - `test:releases`: a saved release carries its index, covering released pages but not templates, and searching it finds the home page.
  - `tests/e2e/search.spec.ts`:
    - on Live and Preview, a stem, a typo, a prefix and an inflected phrase all find a post, with the snippet and its marked word;
    - a post saved after the release appears only in the signed-in workspace;
    - no results says so;
    - phone screenshot checked.
  - Every database suite passes on a fresh database. Full e2e suite: 145 passed, 1 phone-only skip. 362 unit tests; typecheck, lint and prettier pass.

## 1.0.0 — 1.0 Phase 5: nested pages and paginated sitemaps

Branch `feature/1.0-phase5-nested-pages`, stacked on #100.

- **Before:** every page lived at the top level (`/<slug>`), and the sitemap was one list whatever the site's size.
- **Nested pages** (`src/lib/page-paths.ts`, `src/cms/fields/page-tree.ts`):
  - **Parent page** in the sidebar. A page can't sit under itself, its own pages or the home page, or deeper than eight levels. Templates and home aren't offered as parents.
  - **Path:** a virtual `path` (`about/team`), worked out from every page's slug and parent, never stored. Moving a page never rewrites its children, which may be locked or have their own drafts.
    - Workspace and admin reads fill it in with one light read per request.
    - Releases record it from the pages they capture, so a page under one left out of the release sits at the top.
  - **Addresses** come from `docPath()` everywhere: site, metadata, sitemap, llms.txt, search, sharing images, site state, the audit, IndexNow, rich-text links, the link picker and the search preview.
  - **Routing:** `[...path]` finds the page by the last part (slugs stay unique) and redirects any other prefix (the bare slug, an old parent) to its own path. `/home` now redirects to `/`.
  - **Breadcrumbs** and BreadcrumbList data run through the parents.
  - **Redirects:** moving a published page records redirects for it and every page beneath, collapsing chains as before.
  - Reserved top-level names are allowed below the top.
  - **Schema:** an expand-only migration adds `parent_id` (and its version column) with indexes.
- **Paginated sitemaps** (`src/lib/sitemap-xml.ts`):
  - `/sitemap.xml` is one list up to 10,000 addresses, else an index of `/sitemap/<n>.xml` pages. robots.txt and search consoles keep one address.
  - The sitemap now comes from route handlers (`src/public-site/sitemap.ts` builds the entries) instead of Next's `sitemap.ts`, because `generateSitemaps` would move it to `/sitemap/<n>.xml` with no index.
- **Verified:**
  - Unit tests:
    - `tests/unit/page-paths.test.ts`: paths, a missing parent, home, self and loops, the depth limit, `docPath` and its fallback;
    - `tests/unit/sitemap-xml.test.ts`: escaping, hreflang, dates, paging and the index.
  - `test:releases`:
    - paths, including a read selecting only `path`;
    - loops, self and home refused;
    - a reserved name allowed below the top but not at it;
    - moving a published page redirects it and its child;
    - the release records the new path.
  - `tests/e2e/nested-pages.spec.ts`:
    - on Live and Preview, the nested address renders with breadcrumb and canonical;
    - the bare slug and a wrong parent redirect;
    - BreadcrumbList names the parent;
    - the admin field at desktop and phone width (screenshots checked).
  - **Production-mode check:**
    - the sitemap lists the nested address, never the bare slug;
    - `/sitemap/1.xml` is served, while `/sitemap/2.xml` and malformed names get a 404;
    - the bare slug gets a 308 to the nested path;
    - the canonical is the nested path.
  - Every database suite passes on a fresh database. Full e2e suite: 142 passed, 1 phone-only skip. 354 unit tests; typecheck, lint and prettier pass.

## 1.0.0 — 1.0 Phase 5: blog (posts, authors, feed)

Branch `feature/1.0-phase5-blog`, stacked on #99.

- **Before:**
  - Every blog page loaded up to 1,000 posts with their images and relations, then sliced 12.
  - The feed followed the listing order (which can be custom or by title) and carried only a summary.
  - Post pages had no reading time and no previous/next. Related posts showed only when chosen by hand.
  - Authors were plain names, and team members had no pages.
  - The sitemap listed empty categories, which are hidden from search engines, and no team pages.
- **Now:**
  - **Loading** (`src/components/site/Blog.tsx`): one light read per request (only the fields listing, ordering and filtering need: `select`, which released content ignores), then the page's own posts in full.
  - **Post pages:**
    - reading time (`src/lib/reading-time.ts`: about 220 words a minute; Chinese, Japanese and Korean by character);
    - authors linked to their pages;
    - **Related posts:** chosen ones, else up to three recent posts sharing a category;
    - **Newer/Older post** links, named by date whatever the listing order (`src/lib/blog.ts`).
  - **Author pages:**
    - Team members get a **Web address**, made from the name. Migration `team_slugs` fills it in for existing people; the column stays nullable so the previous release can still add people while a deploy runs.
    - `/team/<slug>` shows the person, their links and their posts, with ProfilePage/Person data. Post data links each author to their page.
    - Inactive people have no page. Demo people's pages are noindex.
  - **Feed** (`src/public-site/feed.ts`):
    - the 30 newest posts by date;
    - `content:encoded` with the full body. It is rendered by Payload's HTML converters, with links and images resolved from the release like the page (`src/lib/rich-text-targets.ts`, now shared with `SiteRichText`) and every address absolute;
    - `dc:creator`, `category` and an image `enclosure`.
  - **Sitemap:** only categories with posts, plus `/team` and each person's page.
  - **Interface text:** five new phrases in all 26 languages.
- **Verified:**
  - Unit tests: `tests/unit/blog.test.ts` covers reading time, previous/next in either order, and same-category suggestions. `snapshot-query` now accepts `select`. 347 unit tests in all.
  - `test:migrations` replays `team_slugs` on accented, repeated and symbol-only names, and checks the unique index.
  - `tests/e2e/blog.spec.ts`:
    - post pages show reading time, the pager, related posts and author links;
    - the author page lists their posts and carries ProfilePage data;
    - an unknown person is a 404;
    - the feed is in date order with escaped full text, author, category and enclosure;
    - in the admin, a new person's address follows their name at desktop and phone width (screenshots checked).
  - **Production-mode sitemap** (a one-off check against a `SITE_ENV=production` server):
    - lists the post, its category, `/team` and the person's page;
    - leaves out an empty category, an inactive person and the demo people;
    - the person's page is indexable.
  - Every database suite passes on fresh databases.
  - Full e2e suite on a fresh database: 139 passed, 1 phone-only skip. Typecheck, lint and prettier pass.

## 1.0.0 — 1.0 Phase 5: script slots

Branch `feature/1.0-phase5-scripts`, stacked on #98. Owner decision: administrators only, from an allowlist, behind consent, never AI.

- **Site Settings → Scripts** (`src/lib/site-scripts.ts`):
  - **Allowed hosts:** https origins only (no paths, wildcards or plain http).
  - **Scripts:** a name; a file address on an allowed host (no inline code, `javascript:`/`data:` or credentials); a kind (Analytics, Marketing or Necessary); when to load; optional pages; an on switch.
  - Both lists are administrators only: editors' changes are ignored and AI is refused. The address is checked on save, and again when pages render in case a host was removed.
- **Loading:**
  - Site-wide scripts come from the layout, page scripts from the page view, via `next/script` with the request's nonce where the page has one.
  - Cached Live pages add the allowlist to their `<meta>` script policy.
  - Analytics and Marketing scripts are consent items, so adding one asks visitors again (#98). They load once allowed. Withdrawing reloads the page without them.
  - Necessary scripts load straight away.
  - Scripts run on Live and Preview, never in workspace previews.
- **Schema:** one expand-only migration (new tables for the two lists and the page relationship).
- **Verified:**
  - `tests/unit/site-scripts.test.ts`: host and address rules, site-wide versus page scripts, consent items, the Live policy. 341 unit tests in all.
  - Security suite section 28:
    - administrators add scripts;
    - editors' changes to scripts and hosts are not saved;
    - AI is refused;
    - off-allowlist, http and `javascript:` addresses are refused, and hosts must be origins.
  - Every database suite passes on a fresh database.
  - `tests/e2e/scripts.spec.ts`:
    - an off-allowlist script is refused;
    - the Live policy lists the host;
    - a Necessary page script runs only on its page and before consent;
    - a Marketing script waits for consent and is gone after withdrawal;
    - Preview gives scripts the request's nonce;
    - the admin shows both validation messages at desktop and phone width (screenshots checked).
  - Full e2e suite on a fresh database: 135 passed, 1 phone-only skip, and one failure: a hydration race in #97's Interface text admin test, fixed there (10 of 10 repeated runs pass). Typecheck and lint pass.

## 1.0.0 — 1.0 Phase 5: cookie consent (Consent Mode v2)

Branch `feature/1.0-phase5-consent`, stacked on #97. Owner decisions: Accept / Reject / Choose, and ask again when a service is added.

- **Before:**
  - The banner offered Accept and Decline for Google Analytics only, and stored a bare `granted`/`denied`.
  - Google's tag got no Consent Mode signals.
  - The banner was in the server HTML, so visitors who had answered saw it flash on every page.
  - Withdrawing consent left Google's cookies in place.
- **Now** (`src/lib/consent.ts`, `ConsentBanner` in `SiteChrome.tsx`):
  - **Categories:** Necessary (always on), Analytics and Marketing. **Accept all** and **Reject all** look the same. **Choose** opens a switch for each category the site uses.
  - **Re-asking:** the answer is stored with the services it covered (`analytics:ga4`). A service added later asks again; changing the wording or removing a service does not. The old uncategorised answer asks once more.
  - **Google's tag** loads only after Analytics is allowed. It starts with all four Consent Mode v2 signals denied, then applies the answer (`ad_*` follow Marketing). It is updated when the visitor changes their mind. Withdrawing removes `_ga` cookies.
  - **Before hydration** the answer is unknown, so cached pages carry neither the banner nor tracking.
  - **Text** comes from the interface-text dictionary. The banner also shows in Preview, so its wording can be checked.
  - Site code that sets cookies lists itself in `consentItems` and checks `useConsent` (contract rule 17).
- **Verified:**
  - New `tests/unit/consent.test.ts`: which services need consent, re-asking, unreadable answers, Consent Mode signals (336 unit tests).
  - New `tests/e2e/consent.spec.ts`, desktop and phone:
    - Google's script is not requested before the visitor answers;
    - both answers look the same;
    - Necessary is fixed on and Marketing isn't offered when unused;
    - Consent Mode default and update calls are made;
    - the answer is remembered, can be withdrawn from the footer (cookies cleared), and Reject all loads nothing;
    - an answer that predates a service, or the old format, asks again.
  - Full e2e suite on a fresh database: 133 passed, 1 phone-only skip. Typecheck and lint pass.
  - Banner screenshots checked at desktop and phone width.

## 1.0.0 — 1.0 Phase 5: languages (interface text, canonicals, breadcrumbs, password return)

Branch `feature/1.0-phase5-i18n`, stacked on #96. Each audit finding was checked against the code first.

- **Interface text** (owner decision: built-in and editable):
  - Before, about 85 phrases visitors read were English on every language's pages: the skip link, navigation and breadcrumb names, listing titles and pagination, search, the 404 and error pages, the password form, video and embed labels, the contact form and its error messages, the announcement and cookie banner, and the coming-soon page.
  - Now they come from `src/lib/interface-text`: English plus Design OS's translations for the 25 other supported languages, with the same `{…}` slots.
  - **Site Settings → Interface text** shows each phrase with its English, a note on where it appears, and the built-in translation as the placeholder. Typing replaces it for that language; a replacement that drops or adds a slot, contains `<` or `>`, or runs over 300 characters is refused.
  - Site health recommends a fluent review for each extra language until **A fluent speaker has reviewed these phrases** is ticked.
  - Server pages read `siteText()` from the release being shown, so a replacement goes Live with the next publish. Client components get only the phrases they use. The form API validates and answers in the visitor's language. The coming-soon page uses the address's language.
- **Canonicals and hreflang:** listing pages and the team page now list their translations. A custom canonical on the site's own address is localised (`/fr/…`), keeping hreflang when it points to the page itself; one on another site is used as given.
- **Breadcrumbs and IndexNow:** breadcrumb structured data uses the page's language, and a publish pings the translated addresses as well as the main ones.
- **Password pages:** after the password, visitors return to the page in their language, and to Preview when they came from Preview, even when the browser sends no `Referer`.
- **Schema:** one expand-only migration adds the `interface_text` column to Site Settings and its versions.
- **Verified:**
  - New `tests/unit/interface-text.test.ts` (every language has every phrase with matching slots and no long phrase left in English; replacement → built-in → English; checks on save; the site-health finding; forms validated in German), plus tests for IndexNow paths, the password return and the localised coming-soon page (332 unit tests).
  - New `tests/e2e/interface-text.spec.ts`: a French page reads in French with the site's own wording where set; the form API answers in French; `/fr/services` has a localised canonical, hreflang and breadcrumbs; a French password page returns to `/fr/…`; the Site Settings editor works at desktop and phone width (screenshots checked).
  - Full e2e suite on a fresh database: 131 passed, 1 phone-only skip. Every database suite passes on a fresh database. Typecheck and lint pass.

## 1.0.0 — 1.0 Phase 5: smaller fixes (queries, anchors, headings, Markdown, head)

Branch `feature/1.0-phase5-small-fixes`, stacked on #95. Each audit finding was checked against the code first.

- **Released-content queries** (`src/lib/snapshot-query.ts`):
  - Before, `siteCMS().find` on Live and Preview understood only `equals`, `in` and `not_equals`. Any other operator matched every document, unknown options were ignored, and `pagination: false` still cut lists at 100.
  - Now it supports Payload's common operators (including relationship values stored as IDs or documents, and list fields), multi-field sort and Payload's paging fields.
  - Anything it cannot honour throws a clear error. The default page size is Payload's 10. Every current caller already passes a limit.
- **Anchors:**
  - Contact and Form sections both wrote `id="contact"`, so a page with two had duplicate IDs.
  - Now only the page's first one is named `contact`, unless a section already uses that anchor. Sections inside columns or reusable blocks are not named by default.
- **Headings:**
  - A heading of spaces rendered an empty `<h2>`; three older sections wrote `<h2>` without checking.
  - All now go through `Heading`, which renders nothing for blank text. Their body and link render only when set.
- **Markdown:**
  - One inline parser (`parseInline`) now serves the renderer, plain text and both link audits, which each used their own pattern before.
  - Italics need marks that hug words, so `2 * 3 * 4` and `snake_case` stay as typed. A backslash escapes a mark.
  - Link labels can be formatted, addresses may contain balanced brackets (`…/Foo_(bar)`), and a quoted title is accepted.
  - The composer's formatting buttons keep spaces at the edges of a selection outside the marks, so a double-clicked word still formats.
- **Head:**
  - The site layout sets `metadataBase` and a `%s | Company` title template. Search and not-found pages, which had bare titles, now get the company. Pages that compose their own titles use `absolute`, so nothing repeats.
  - A viewport export sets `theme-color` from the theme's page colour and `color-scheme` from its lightness.
- **Verified:**
  - New `page-basics.spec.ts`, which fails against the previous build: one `contact` anchor and no duplicate IDs, no empty headings, italics and bracketed addresses, titles, theme colour, viewport and colour scheme.
  - New unit tests: `snapshot-query.test.ts`, `markdown-inline.test.ts` and a toolbar case (325 unit tests in all).
  - Full e2e suite on a fresh database: 128 passed, 1 phone-only skip.
  - Every database suite passes on a fresh database. Typecheck and lint pass.

## 1.0.0 — 1.0 Phase 5: Turnstile rendered by the form

Branch `feature/1.0-phase5-turnstile`, stacked on #94.

- **Before:** Cloudflare's script found the `cf-turnstile` box once, as it loaded.
  - A form reached by client navigation after the script had loaded got no check. With a secret key set, its sends were refused.
  - After a failed send, the used answer stayed in the form, so the retry was refused too.
- **Now** `SiteForm` loads the script with `render=explicit` and renders the check itself:
  - it renders whenever the form appears, including after client navigation;
  - it is removed when the form goes;
  - it is reset after a failed send.
- **CI** now runs the e2e suite with Cloudflare's public always-pass test site key, so forms render the check. No secret key is set, so the server does not verify answers, and the other form tests do not depend on reaching Cloudflare.
- **Verified:**
  - New `turnstile.spec.ts`, with Cloudflare's script replaced by a stand-in that records calls:
    - a form reached by client navigation renders the check with the site key;
    - leaving removes it, and returning renders a new one;
    - a refused send resets it, and the retry carries the new answer.
  - It fails against the previous build.
  - The full e2e suite with the test key set: every other test passes (126 passed, 1 phone-only skip). The new test passes on repeat.
  - Typecheck and lint pass.

## 1.0.0 — 1.0 Phase 5: videos load their player only when played

Branch `feature/1.0-phase5-video`, stacked on #93.

- **Before:** every Video section embedded the YouTube or Vimeo player as the page loaded. That fetched the service's scripts on each visit, and the section's `poster` field was never shown.
- **Now** (`LiteVideo`, `src/components/sections/LiteVideo.tsx`) the section is, until played, a link to the video on YouTube or Vimeo:
  - It is named "Play video: <title>" and shows the poster chosen in the composer, which is decorative because the link names the video. Without a poster it shows a plain panel with the title.
  - Pressing it, by click or keyboard, replaces it with the player. The player starts playing and takes focus.
  - Nothing is fetched from the video service before then.
  - Without JavaScript, the link opens the video on the service.
  - In the composer a click selects the section, as before.
- **Verified:**
  - New `video.spec.ts`, with the services stood in for so no outside request is made:
    - nothing is requested from YouTube or Vimeo, and no player is on the page, until play;
    - the poster link has the right address and a loaded decorative image;
    - clicking loads only the Vimeo player, with `dnt=1&autoplay=1`, and focuses it;
    - the panel without a poster plays from the keyboard (YouTube, `youtube-nocookie.com`);
    - without JavaScript, the link leads to the video.
  - The section-library accessibility check and the composer's video-link test still pass.
  - Full e2e suite: 126 passed, 1 phone-only skip. 316 unit tests pass; typecheck and lint pass.
  - Desktop and phone screenshots checked.

## 1.0.0 — 1.0 Phase 5: entrance animations only below the screen

Branch `feature/1.0-phase5-motion`, stacked on #92.

- **The problem:** when a page became interactive, every animated section was hidden at once and then shown again as an observer reported it on screen.
  - Sections on screen started to fade out.
  - A section showing only in the bottom tenth of the window stayed hidden: the observer's margin did not count it as on screen.
  - After client navigation, new sections could paint hidden.
- **The fix:**
  - The opening section is never animated (`ctx.aboveFold`, rendered without the `motion` class).
  - `MotionObserver` now runs before the browser paints, as a layout effect, on first load and after client navigation. It marks sections already on screen as shown in the same step that turns animations on. Only sections below the screen wait and animate in.
  - Reduced motion still shows everything at once.
- **Verified:**
  - New `motion.spec.ts`:
    - the opening section renders without animation;
    - a window showing only the top 20 pixels of the next section records it on every frame from the first: always fully opaque, never waiting;
    - a section further down waits hidden and animates in when scrolled to;
    - with reduced motion, nothing waits.
  - Against the previous build, the test fails: the section at the edge of the window stays hidden.
  - Full e2e suite on a fresh database: 125 passed, 1 phone-only skip. 316 unit tests pass; typecheck and lint pass.

## 1.0.0 — 1.0 Phase 5: fonts load only when used, preloaded, with matched fallbacks

Branch `feature/1.0-phase5-fonts`, stacked on #91 (it relies on #91's release-pinned file addresses).

- **Only the theme's families load.**
  - Before: the site imported all three bundled families' CSS on every page.
  - Now `CustomFonts` writes `@font-face` rules only for the families chosen for body and headings. Each family keeps its script subsets (`unicode-range`), so a page fetches only the subsets its text uses.
  - The bundled files come from the pinned Fontsource packages:
    - `npm run generate:fonts` writes `src/design-system/builtin-fonts.json`.
    - CI's new `check:fonts` step fails if that file falls behind the packages.
    - `scripts/copy-fonts.mjs` runs before every build and dev server. It copies the files to `public/_fonts/<family>-<version>/`, which is not committed, is skipped by the proxy and is cached for a year.
- **Preloads:** one per role, for the file text needs first.
- **Metric-matched fallbacks:** each family is followed by Arial or Times New Roman, resized with `size-adjust` and ascent, descent and line-gap overrides, as next/font does, so text keeps its size when the webfont arrives.
  - The server measures uploaded fonts with fontkit 2.0.4, added and pinned. 3.1.x was published two days ago, so it was not used. A client cannot set the figures.
  - Fonts uploaded earlier are measured the next time they are saved.
  - Figures are checked again before they are written into CSS.
- **Uploaded fonts use their release's file.**
  - Pages use the pinned `/api/release-files/<release>/fonts/<name>` address, so a replaced file cannot change what Live shows.
  - They are not served from Blob addresses. Browsers use a font from another origin only with CORS headers, and Vercel's documentation does not promise them for Blob.
  - Live's responses now carry `s-maxage` as well, so the CDN can keep them.
- **Migration:** `20261217_004727_font_metrics` adds `fonts.metrics` (jsonb). It is expand-only.
- **Verified:**
  - Typecheck and lint pass; `check:fonts` passes; 316 unit tests pass.
  - New unit tests cover:
    - only the chosen families' rules, each with its fallback;
    - pinned addresses used, and any other address ignored;
    - unsafe figures dropped;
    - preload choice by role and weight;
    - measurement of a real file, and rejection of a non-font.
  - New `fonts.spec.ts` (e2e):
    - **Bundled families on Live:** Inter body and Lora headings get exactly two preloads, both fallbacks, and no Source Sans rules. The body uses the fallback stack, and the font loads under the page's policy. The file is served as `font/woff2`, cached immutably, with the package's bytes.
    - **Uploaded font:** the server measures it and ignores forged figures. Live preloads its release-pinned address and writes its fallback, and the font loads. Its file is cached at the CDN and matches. An older font with no figures is measured when saved.
  - Full e2e suite on a fresh database: 124 passed, 1 phone-only skip.
  - All database suites and the installer test pass.
  - Screens checked: the admin Theme sample and the composer preview show Lora headings and Inter text, loaded from the new rules.
- **Not yet checked on a hosted site:** CDN caching of Live font responses. The roadmap's "serve released fonts directly" stays unticked until then.

## 1.0.0 — 1.0 Phase 5: image loading, placeholders and sharing crops

Branch `feature/1.0-phase5-images`, stacked on rich text (#90).

- **Formats:** the image optimizer sends AVIF to browsers that accept it, otherwise WebP (`images.formats` in `next.config.mjs`).
- **Loading order:**
  - Only the image most likely to be the largest on screen when the page opens is preloaded, with `fetchPriority="high"`. It uses `preload`, not the `priority` prop that Next 16 deprecates.
  - That image is the page header's image when there is one (`ContentImage preload`). Otherwise it is the first section's image: `ctx.aboveFold` is true only for the first section, and only when the page header shows no image. Hero passes it to `MediaImage`.
  - Every other image loads lazily. A Hero lower on the page, a later section or an image in Columns is no longer preloaded. Before this change, every Hero image was preloaded.
  - `MediaImage` still accepts `priority` as the earlier name, so bespoke sections keep working.
  - With a phone image (`<picture>`), neither file is preloaded, because each screen shows a different one. Both load eagerly with high priority instead.
- **Blur placeholders:**
  - Each upload stores a tiny blurred WebP copy (`placeholder`, about 300 bytes) made on the server from the file (`src/cms/hooks/placeholder.ts`). A client cannot set it.
  - `MediaImage` and `ContentImage` blur up from it (`blurProps`).
  - Older images get theirs the next time they are saved; the hook reads the stored original once.
- **`ImageBox`:** a box of a fixed `aspect-ratio` that its image fills, cropped around the focal point (per use, or else from Media), with the phone image when one is chosen. It is for bespoke sections (docs/SECTIONS.md and the new-section skill).
- **Sharing crop:**
  - A new image size `social` (1200×630) is cropped around the focal point. Page metadata shares it for Open Graph and X, and falls back to the original for images narrower than 1200 pixels or uploaded earlier.
  - Moving an image's focal point with **Edit Image** in Media re-crops it. That is also how an older image gets the crop (EDITOR_GUIDE).
  - Found while checking this: a focal point sent through the API as `focalX`/`focalY` alone does not re-crop. Payload re-crops only for `uploadEdits`, which the Media screen sends.
- **Migration:** `20261216_234544_media_placeholder_social` adds the `placeholder` and `sizes_social_*` columns. It is expand-only and needs no data migration.
- **Found and fixed: Edit Image could change what Live shows before publishing.**
  - Edit Image (a new focal point, or Payload's crop tool) stores the file again under the same name. On hosted sites it goes into a new folder.
  - Payload's file route (`/api/media/file/<name>`) finds the folder through the workspace record. So Live and Preview visitors got the new file at once.
  - Before this change, only the crop tool changed a file's content, which affected originals. The new `social` crop made every focal-point move do it too. Reproduced on the local server: Live's sharing image turned from blue to orange after a focal change that was not published.
  - **Fix:** image addresses on the site are pinned to the release (`releaseFiles` in `src/lib/release-cache.ts`).
    - Preview, and Live without Blob, use `/api/release-files/<release>/<collection>/<name>`. That route serves the file from the folder the release records, only to people who may see that release. Live's files are sent `immutable`.
    - Live on a hosted site uses the file's own Blob address in the release's folder (`liveFiles`), straight from the Blob CDN. This is the roadmap's "serve released assets directly from Blob".
    - The signed-in workspace keeps Payload's route and sees the newest file.
  - Local development stores files without folders, so a re-crop there still overwrites the file (docs/ARCHITECTURE.md).
  - Font faces still load through `/api/fonts/file/<name>`; the Fonts item serves them directly.
  - Next 16 refuses query strings on local image sources unless `images.localPatterns` allows them, and allowing any query string would let anyone have the optimizer process endless variants of an image. So the release is in the path, not a `?r=` query.
- **Verified:**
  - Typecheck and lint pass; 310 unit tests pass. New tests cover:
    - the placeholder: small, decodes to at most 16 px, none for a non-image;
    - blur props: data images only;
    - sharing the crop or the original;
    - release-pinned addresses: route or Blob, sizes, translations, no folder, the stored release untouched.
  - `test:storage` (stand-in Blob service) sets up the stored state Edit Image leaves (same names, new folder, new bytes). It then checks:
    - the release's address still serves the release's file, to staff and visitors;
    - the workspace gets the new file;
    - a visitor's address pinned to a release they may not see gets 404;
    - Live's addresses point at the release's folder in Blob.
  - Without the fix, `test:storage` fails at "the release's own file".
  - New e2e test file `images.spec.ts`:
    - an upload has a placeholder and a 1200×630 crop, and a client cannot overwrite the placeholder;
    - on a published page with a Hero image and the same image lower down, only the Hero is preloaded and high priority, the later one is lazy, and both blur up;
    - `og:image` is the crop;
    - the optimizer returns `image/avif` or `image/webp` depending on `Accept`;
    - an image stored as before this change (placeholder and crop cleared in the database) gets both from **Edit Image** in Media → **Apply Changes** → **Save**, and the crop follows the new focal point (blue half to orange half).
  - Full e2e suite on a fresh database, with the pinned addresses: 122 passed, 1 phone-only skip.
  - All database suites pass on a fresh database.
  - **Not yet checked against real Blob storage:** Live's direct Blob addresses are covered only by the stand-in service and unit tests.
  - Also: the command palette e2e test pressed Ctrl+K before the admin had loaded, failing once in CI for #90. It now presses again until the palette opens, only while it is closed, because the shortcut also closes it. Passed twice in a row.
  - Home page screenshots at desktop and phone sizes look the same as before.
  - Nothing deployed; no real site's database touched.

## 1.0.0 — 1.0 Phase 5: rich text from the release

Branch `feature/1.0-phase5-rich-text`, stacked on the error pages (#89).

- **The problem:** releases store related documents by ID. Payload's default converters rendered inline images as nothing and internal links as `href="#"`. Relationship blocks rendered "unknown node".
- **`SiteRichText`** (`src/components/site/SiteRichText.tsx`) replaces `RichText` on post bodies and case study and service text.
  - It collects the images and linked content a document refers to (`references` in `src/lib/rich-text.ts`).
  - It looks them up through `siteCMS()`, so Live, Preview and the workspace each resolve from what they show.
  - Then it renders with its own converters:
    - images use the site's image component (`ContentImage`, now in its own file);
    - other files become download links;
    - internal links and relationship blocks go to the content's address, keeping the language and Preview prefix;
    - a link to content that isn't released renders as plain text;
    - external links must pass `safeLink`.
- **Verified:**
  - Unit tests (303) cover reference collection at any depth, by ID or populated document, for media and content collections only.
  - New e2e test (`release-rich-text.spec.ts`): a published post shows the image (loaded), links to a released page at its address on Live and in Preview, and an external link. A page left out of releases shows as plain text.
  - Full e2e suite, final run: 119 passed, 1 phone-only skip, 1 failure.
    - The failure was the page-password test on the phone project. It hit the 10-attempts-per-15-minutes throttle, because the suite had already run on that database minutes earlier. It passes on desktop and phone against a fresh database.
    - In the first run, the new test checked a lazy-loaded image before it loaded. It now scrolls to it and waits.
    - In CI, the test failed because it used the newest image in the library. CI runs `test:releases` on the same database first, and that leaves a 1×1 image. Chromium treats a lazy 1×1 image as a placeholder and never reports it loaded. Reproduced locally by running `test:releases` first. The test now uploads its own 64×48 image and deletes it afterwards, and passed twice in a row on that database.
  - All database suites and lint pass.
- **Docs:** EDITOR_GUIDE (body text images and links).

## 1.0.0 — 1.0 Phase 5: error pages and Coming soon with 503

Branch `feature/1.0-phase5-error-pages`, stacked on CDN-cached Live pages (#88).

- **Coming soon:**
  - While nothing is Live (before the first publish, or after unpublishing), Live addresses return 503 with `Retry-After: 3600` and a small noindex page. Search engines treat that as temporary, so pages already indexed stay indexed.
  - A layout cannot set a status, and a proxy rewrite cannot carry one. So the proxy asks `/api/site-state` (`liveSite` in `src/proxy.ts`) and rewrites to `/api/coming-soon`.
  - A Live answer is remembered for 15 seconds per server; "nothing Live" is asked again every time, with concurrent requests sharing one check. The site therefore appears the moment it is first published.
  - If the check fails, pages are served as usual, and the layout's own Coming soon page remains as the fallback.
- **Error pages:**
  - `src/public-site/error.tsx` shows a failing page inside the site's layout and theme, with "Try again", a home link that keeps the language, and the log reference.
  - `src/app/global-error.tsx` replaces the whole document when a layout fails, with its own styles.
  - Neither shows the error message.
- **Verified:**
  - Unit tests (301): the proxy check (memory, sharing, failing open, which addresses are affected), and both error pages rendered (no error details leak; the language is kept).
  - New e2e test: after unpublishing, Live addresses return 503 with `Retry-After` and Coming soon. After restoring, the home page is back immediately.
  - Full e2e suite: 119 passed, 1 phone-only skip. All database suites and lint pass.
  - **Database outage, cold start:** the cached home page was served (HIT), and a page never cached showed the global error page (500) at desktop and mobile, with no policy violations.

## 1.0.0 — 1.0 Phase 5: Live pages cached at the CDN

Branch `feature/1.0-phase5-cdn-live`, stacked on pages without inline scripts (#87). Owner decision (2026-12-16): Live pages are cached at the CDN under a nonce-free policy and refresh on publish; Preview, admin and forms keep nonces.

- **Two route trees, one set of pages:** the public site's layout and pages moved from `src/app/(frontend)` to `src/public-site/`.
  - `src/app/(site)/site/[locale]` renders Live pages once and caches them (ISR, `dynamic = 'error'` so nothing there can read the request).
  - `src/app/(draft)/draft/[view]/[locale]` renders per request with a nonce.
  - `siteRoute()` in `src/proxy.ts` rewrites each address to one of them. Per request: Preview and workspace previews, search, `?page=` listings, the blog feed, and visitors holding a page-password cookie.
- **Request-free rendering:**
  - Pages take the view and language from their route (`enterSite` in `src/lib/site.ts`), not from headers.
  - The header and footer render inside each page (`PageFrame`), so language links still point at the same page.
  - Password-protected pages show the form on cached pages. Visitors who entered the password get their pages rendered per request.
- **Policy:**
  - Cached pages get `script-src 'self' https:` in the header. A per-page `<meta>` policy narrows that to the site plus Turnstile and the chosen analytics host (`liveScriptSources`).
  - The Google Analytics snippet is no longer an inline script; a client component sets it up.
- **Refresh on publish:** publish, restore, unpublish and scheduled publishes call `revalidatePath('/', 'layout')` after the commit (`refreshLivePages`).
- **Updates:** `designos-release.json` names `src/public-site/layout.tsx` as the customisation root in place of the old layout. A site that changed `src/app/(frontend)/layout.tsx` gets an update conflict and a migration note (docs/MOVING_TO_SRC_SITE.md).
- **Verified:**
  - Unit tests (296) cover the routing decision for every case and the narrowed policy.
  - New e2e test: a page is cached (`x-nextjs-cache: HIT`), publishing refreshes it, and visitor-dependent pages are never cached. The CSP e2e test checks the nonce-free Live policy, its `<meta>` narrowing and fresh nonces per request. Full e2e suite: 118 passed, 1 phone-only skip.
  - All database suites pass.
  - **Database outage on a cold start:** the server was restarted with the database refusing connections. Home, blog and team were served from the cache (HIT). Pages never cached return 500 until the branded error pages (next roadmap item).
  - Screenshots at desktop and mobile: home, blog and the not-found page render as before.

## 1.0.0 — 1.0 Phase 5: pages without inline scripts

Branch `feature/1.0-phase5-no-inline-scripts`, stacked on the release cache (#86). This is the groundwork for CDN-cached Live pages under a hash-based policy, an owner decision (2026-12-16).

- **Why:** nonce-based CSP needs every page rendered per request, so a cached page cannot carry a fresh nonce. Without inline scripts, the browser can allow scripts by source and hash alone.
- **What changed in the page:** `next.config.mjs` enables:
  - `experimental.externalBrowserRuntime`: React's instructions and the Flight page data come as `<template>` elements, read by a static script.
  - `experimental.sri`: every Next.js script has an integrity hash.
- **The resulting page:**
  - Public pages contain no executable inline script; structured data stays as a non-executable data block.
  - Nonces still apply, so nothing changes for visitors until Live pages move to the CDN.
- **What the experimental channel broke, and the fixes:** the runtime flag puts the app directory on React's experimental channel. In a trial build, 11 e2e tests failed, all from modules loaded twice:
  - **AI bridge and lock approvals:** they mark their own Payload calls with a module-level symbol in `req.context`, and a second copy of the module made a different symbol. They now use `Symbol.for(...)`, which every copy shares. Request context is still set only by server code; HTTP clients cannot supply symbols.
  - **Validation messages:** Payload was bundled into two layers, so its error handler no longer recognised errors thrown by the other copy (`instanceof`), and detailed messages were lost. Payload is now a server-external package, loaded once from `node_modules`.
- **Tests:**
  - New e2e check: home, blog and a page have no executable inline script, have the `<template>` data, and carry integrity hashes on Next.js scripts.
  - The full e2e suite passes against this build (116 passed, 1 phone-only skip).

## 1.0.0 — 1.0 Phase 5: release cache and database resilience

Branch `feature/1.0-phase5-release-cache`, stacked on the `src/site` guide (#85).

- **Releases are read once per server process** (`src/lib/release-cache.ts`).
  - Before, every public request fetched and parsed the whole release snapshot (up to 8 MB, every language) and stripped storage folders again.
  - Now each process keeps the three most recently used releases. Each is read, upcast and prepared once, and concurrent requests share the read. A failed read is not kept.
  - Releases never change once made, so a release ID is a safe key. Only the small Live/Preview pointer is read per request, so publishing takes effect on the next request in every process.
- **Cached releases are frozen.** Code that tried to change one in place would throw rather than leak into other requests. The full unit, e2e and database suites ran with no such error.
- **Faster record lookups:** `populate()` looks records up through per-language id→record maps, built once per release body, instead of scanning lists. The API routes that read the Live or Preview release (`currentSnapshot`: forms, page access, Open Graph images) share the same cache. They now also get upcast releases.
- **When the database is unavailable:**
  - A server process keeps serving the last Live and Preview releases it read, with one log line a minute.
  - Checked against a running server with the test database refusing connections: the home page, blog and Open Graph image were served, and an unknown address was still not found. The private Preview, which needs the database to check access, returned an error.
  - A newly started instance has nothing to serve until the CDN-cached Live pages are in place (the next Phase 5 caching step).
- **Database pool:**
  - Pool size: 5 connections per instance on Vercel, 10 elsewhere; `DATABASE_POOL_MAX` overrides it.
  - Idle connections are released after 5 s on Vercel and 30 s elsewhere.
  - Connecting gives up after 8 s, so an outage fails fast instead of hanging.
  - Payload left no listener for errors from idle connections, so a dropped connection surfaced as an uncaught exception. It is now logged as a warning, and the next query reconnects.
- **Tests:** unit `release-cache.test.ts`, 6 tests:
  - one read per release, shared between concurrent requests;
  - publishing followed on the next request;
  - storage folders kept away from pages, and frozen releases;
  - last good release while the database is down, and the error when nothing was read before;
  - failed reads not kept, and the eviction limit;
  - per-language ID lookups.
- **Not in this change:** I tried `use cache` / `cacheTag` (Cache Components). It needs the 11 `dynamic = 'force-dynamic'` exports removed, and every route that reads the request moved inside `<Suspense>`, starting with the composer. That and CDN-cached Live pages are the next PR.

## 1.0.0 — 1.0 Phase 4: content calendar

Branch `feature/1.0-phase4-calendar`, stacked on the Preview comments branch (#83). This completes Phase 4's site-wide tools.

- **Screen:** **Calendar** (`/admin/calendar`, in the menu, Search and Help for everyone signed in).
  - A month of blog posts, Monday first, each on the day it shows as published: `date`, else `publishedAt`, else `createdAt`, the same order the blog uses. When no date is set, the calendar says where the day came from.
  - Each post shows **On Live**, **Changed since Live** or **Not on Live yet**, from the site state's comparison with Live.
  - The day of a pending **Publish later** shows when the site will publish.
  - Previous and Next go month to month, and the address keeps the month (`?month=YYYY-MM`). **This month** comes back.
  - On phones it is a list of the days that have something.
- **Days and timezones:** days are worked out in the person's own timezone. The API returns timestamps for the month with a day either side, and the browser places them.
- **Move** (for people who edit): sets **Publication date shown** to the chosen day. It is saved as midday local time, so it stays that day, through the normal REST update, so locks and roles still apply.
- **Code:** `src/lib/content-calendar.ts` (server) and `src/lib/calendar-dates.ts` (pure helpers shared with the browser). `GET /api/calendar?month=`: signed-in people only, never AI, posts read as the person.
- **Tests:**
  - Unit `content-calendar.test.ts`: month parsing and shifting, Monday-first grids (including a four-week February), where a post is placed, and that midday keeps the day.
  - e2e `calendar.spec.ts`, desktop and phone:
    - a new post appears on its day as Not on Live yet, linked to its record;
    - Move puts it on another day and saves the date;
    - months change and come back.

## 1.0.0 — 1.0 Phase 4: Preview comments

Branch `feature/1.0-phase4-preview-comments`, stacked on the tour branch (#82).

- **Who** (owner decision: signed-in people only):
  - Anyone signed in to the admin, reviewers included, can comment on a Preview page.
  - The author or anyone who edits (admin, editor, contributor) resolves and reopens.
  - Only the author or an administrator deletes.
  - AI accounts, visitors and share-link holders can neither read nor write comments.
- **What:** each comment has its page address (without `/preview`; a trailing slash and the prefix name the same page), optional quoted words (up to 300 characters, whitespace collapsed), the text (up to 2,000) and the Preview version it was made on. Stored in the raw table `designos_preview_comments` (migration `20261216_230000_preview_comments`, additive).
- **API:** `src/lib/preview-comments.ts` and `/api/preview-comments`.
  - GET by page or status, 100 a page.
  - POST `add`, `resolve`, `reopen`, `delete`; same origin only.
  - Private, no-store.
- **On the Preview:** the signed-in bar has **Comments (n)**. Selected words are quoted, and the panel lists open comments with resolved ones folded away. It is self-styled so it reads the same on any site's design, and opens from the top on phones, where the bar wraps.
- **In the admin:** **Preview comments** (menu, Search and Help for everyone signed in) lists every comment, Open / Resolved / All, each linked to its Preview page, with Resolve and Reopen.
- **Fix:** custom admin screens (Locked content, Find and replace, Activity, Changes by AI, Preview comments) now pass Payload's header actions. Search, Help and the bell were missing from their header on wider screens.
- **Tests:**
  - Security section 27:
    - signed-out people and AI refused;
    - page addresses only, and the length limit;
    - path normalised;
    - contributors resolve but don't delete;
    - reviewers resolve only their own;
    - author and administrator delete.
  - e2e `preview-comments.spec.ts`, desktop and phone:
    - signed-out and cross-origin requests refused;
    - quoting selected words, adding, resolving and showing resolved ones;
    - the admin list's Resolved/Open filters, link and Reopen;
    - Help on a custom screen;
    - the author deleting a comment.

## 1.0.0 — 1.0 Phase 4: onboarding tour and contextual help

Branch `feature/1.0-phase4-tour`, stacked on the Changes by AI branch (#81).

- **Help on every screen:** a **?** button in the admin header (phones: **Help for this screen** in the side menu) opens a panel explaining the screen you're on. The text lives in `src/lib/help.ts`, keyed by admin path. Record IDs and `create` are folded into one screen.
  - Specific help for Overview, Pages (list and record), Blog posts, Images, Enquiries, Forms, Approved Facts, Redirects, People, Reusable blocks, Audit log, Navigation, Site Settings, Theme, Search Strategy, Locked content, Find and replace, Activity and Changes by AI.
  - Any other list, record or settings screen gets general help about saving, approvals and ordering.
- **Onboarding tour** (owner decision: starts once on first sign-in, skippable, replayable from Help):
  - Seven steps, worded for the person's role: welcome, the Edits ▸ Preview ▸ Live bar, the menu, Search (Ctrl/⌘ K), the bell, approvals and locks, and Help.
  - Each step highlights what it describes when it is on screen; phones keep some of it in the closed menu, so those steps only explain.
  - **Skip tour**, **Esc** or **Done** ends it. The tour never blocks the page: only its card takes clicks.
  - It starts on Overview for anyone whose `users.tourCompletedAt` is empty. `POST /api/tour` (same origin, signed-in people only, not AI) sets it. The field is hidden and closed to the REST API, like `notificationsSeenAt`.
- **Existing people:** migration `20261216_220000_tour_completed` adds the column and marks everyone already there as done, because they have signed in before. They can take the tour from Help.
- **Tests:**
  - The local test seed marks its test user done, so other e2e tests drive the admin directly.
  - Unit `tests/unit/help.test.ts`: screen matching, help per screen and the fallback, and role-aware steps.
  - e2e `tests/e2e/tour.spec.ts`, on desktop and phone:
    - the tour starts for someone who hasn't seen it, highlights the status bar, and goes back and forward;
    - Skip records it and it doesn't come back after a reload;
    - Help on Pages explains Pages and replays the tour to Done;
    - Esc closes Help.

## 1.0.0 — 1.0 Phase 4: Changes by AI view

Branch `feature/1.0-phase4-ai-changes`, stacked on the activity-log branch (#80).

- **Rationale and batch:** every live AI write (create, update, upload) must carry a `rationale` (3–500 characters; refused without one) and may carry a `batchId` (1–100 letters, digits, `-` or `_`). A write without a batch is a batch of its own (`single-<uuid>`).
  - Both are stored on `designos_ai_changes` (migration `20261216_210000_ai_change_batches`, new nullable columns and an index, expand-only).
  - The MCP tools `cms_write` and `cms_upload_image` require `rationale` and use one batch per MCP session unless the AI passes its own. `npm run ai:request` takes `DESIGNOS_BATCH_ID`.
  - Additions now record their written values too, so they show what was added.
- **Readable before and after:** listed changes carry a `diff` built with the activity log's `describeChanges` (labels, section names, select labels), so AI and people's changes read the same way.
- **Confirmation before deletions:** undoing an addition removes the record, so `undoAIChange` refuses with 428 ("Undoing this removes …. Confirm to remove it.") unless `confirmDelete` is set. The screens ask first: "Undo and remove" or Cancel.
- **Undo all:** `undoAIChanges` undoes a set of changes newest first, each on its own, reporting what couldn't be undone and why.
  - A record the set added is removed once, and the AI's later edits to it are marked undone with it, rather than undoing those edits first, which would make the removal look like a person's later save and refuse it.
  - If the removal is refused or not confirmed, those edits are kept and say so.
  - API: `POST /api/ai/admin` `{ action: 'undo-many', ids, confirmDelete }`; a paged list via `GET /api/ai/admin?all=1&before=<id>`.
- **Screen:** Admin → Changes by AI (`/admin/ai-changes`; menu and command palette, editors and administrators).
  - Changes newest first, grouped by task. A task shows its batch ID and an **Undo all** button.
  - Each change shows the AI's reason, its before/after values and an Undo button. One-off changes show their batch as "on its own".
  - The Overview card links to it, asks before removals, and has **Undo all** for everything since the last Preview.
- **Tests:**
  - `test:ai-live`:
    - rationale required and batch IDs validated;
    - rationale, batch and readable diff listed;
    - undoing an addition refused without confirmation (and nothing removed);
    - batch Undo all with an addition plus its later edit plus an edit elsewhere, unconfirmed then confirmed;
    - AI accounts can't undo.
  - Security AI-bridge requests now send a rationale.
  - e2e `ai-live.spec.ts`: the CLI sends reasons and batches; Changes by AI shows a task's reasons and before/after; Undo all asks before removing and undoes both; the Overview card asks before removing an addition.

## 1.0.0 — 1.0 Phase 4: activity log

Branch `feature/1.0-phase4-activity-log`, stacked on the find-and-replace branch (#79).

- **Recording (`src/lib/activity.ts`):** save and delete hooks on every content collection and protected global write one entry per change by a person to `designos_activity`, in the same transaction as the change.
  - Each entry has the time, the person and their role, the action (added, changed or deleted), the record and its title, and the language.
  - Changes are listed field by field with short readable before and after values: text, rich text as plain words, select labels, linked records by number, arrays and groups by path, and page sections by name (followed by section id, so a new heading isn't a new section). Approvals and locks are named ("Approvals & locks › Summary: Approved → Locked").
  - Passwords show as "changed (not shown)"; their values, even hashed, are never stored.
- **Never recorded:**
  - AI writes (they stay in Changes by AI, with Undo);
  - changes by the server itself;
  - refused changes (the entry rolls back with the change);
  - accounts, enquiries, the audit log and release records.
- **Storage:** migration `20261216_200000_activity_log` (new table, expand-only). Entries older than 12 months are removed, at most hourly.
- **Access:** `GET /api/activity` (filters: person, record, global; paged), for editors and administrators only; contributors, reviewers and AI get 403.
- **Screen:** Admin → Activity (`/admin/activity`), with a Person filter and "Show older activity". Entries link to their records.
  - Each record and settings screen has an **Activity** button beside Save, opening that record's history. On phones it is hidden, because the save controls have no room; Activity is in the menu.
  - The side menu's Locked content, Find and replace and Activity links now follow roles (`src/editor/WorkspaceLinks.tsx`), and the command palette has "Activity" for editors and administrators.
- **Roadmap:** the Forms and enquiries and Records groups are ticked, since all their items were done in #67–#74 and #77.
- **Tests:**
  - Unit `activity.test.ts`: readable values, sections followed by id, hidden passwords, approvals, record-keeping ignored.
  - Security section 26:
    - created, changed and deleted entries with before and after;
    - password values never stored;
    - approvals named;
    - refused and server changes not logged;
    - settings changes recorded;
    - readers limited to editors and administrators.
  - Section 7 also checks that AI writes never appear here.
  - e2e `activity.spec.ts`, desktop and mobile.

## 1.0.0 — 1.0 Phase 4: find and replace

Branch `feature/1.0-phase4-find-replace`, stacked on the command palette branch (#78).

- **Engine (`src/lib/find-replace.ts`):** walks each record with its field definitions.
  - Only words people read change: `text` and `textarea` fields, rich-text text nodes, and the text props of page sections.
  - Never changed: fields named like addresses or keys (slug, URL, href, email, website, phone, path, key, code, id), upload file fields, read-only or hidden fields, sign-offs (`signOffField`) and visitor-data destinations (`destinationField`).
  - Locked fields and locked sections, including sections inside a locked Columns section, are counted and listed but left as they are.
  - Find text is matched literally, with optional case and whole-word matching; the replacement is inserted literally, so `$&` stays `$&`.
- **Scope:** 10 content collections plus the navigation and Site Settings, in the language being edited. Enquiries, approved facts and redirects are left out.
- **Applying:**
  - At most 200 records per run.
  - Each chosen record is read again first. One saved since the preview is skipped ("Search again"), and so is one with nothing left to change.
  - Saves go through `payload.update` / `updateGlobal` as the person (`overrideAccess: false`; pages as drafts), so the normal protection rules apply: locks refuse, and contributors' changes return fields to editable default.
  - Each run writes one audit entry with what changed and what was skipped (new audit action `find-replace`, migration `20261216_182356_audit_find_replace`, expand-only).
- **Access:** people who can edit (administrators, editors, contributors); reviewers and AI get 403.
- **Screen:** Admin → Find and replace (`/admin/find-replace`), linked from the side menu and the command palette.
  - Find, Replace with, Match case, Whole words only.
  - Results per record, each with a checkbox and a before/after per field; locked fields are marked.
  - A confirmation before anything changes, then the result with reasons for anything skipped.
- **Tests:**
  - Unit `find-replace.test.ts`: what changes and what never does, locked fields and sections, case and whole words, literal replacement, examples.
  - Security section 25: role refusals, the minimum length, enquiries never matched, the locked title kept, stale records skipped, contributor changes needing approval, the audit entry.
  - e2e `find-replace.spec.ts`, desktop and mobile.
- **Known gap:** like Locked content, this custom admin screen doesn't show the header's Search button, bell and workspace badge, because Payload renders header actions per view. Ctrl+K still works there.

## 1.0.0 — 1.0 Phase 4: command palette and content search

Branch `feature/1.0-phase4-command-palette`, stacked on the notifications branch (#77).

- **Palette:** `src/editor/CommandPalette.tsx` is mounted as an admin provider.
  - It opens with Ctrl+K / ⌘K anywhere, from a compact **Search** button in the header on wider screens, or from **Search and go to…** at the top of the side menu (phones; the menu closes behind it).
  - It is a native modal `<dialog>` with a combobox and listbox: ↑/↓ choose, Enter opens, Esc closes. A status line announces the result count.
  - Commands (`src/editor/palette-commands.ts`) only open screens, filtered by role:
    - enquiries for editors and administrators;
    - People and Audit log for administrators;
    - the Create commands (New page, New blog post, New service, New case study) for those who can edit.
  - New page opens the dashboard's existing New page dialog (`/admin?new=page`).
- **Search:** `src/lib/admin-search.ts` with `GET /api/admin-search` (people only).
  - It covers 13 content collections plus the navigation and Site Settings, in the workspace (latest drafts) and in the language being edited.
  - It reads as the person searching (`overrideAccess: false`), so contributors and reviewers never find enquiries.
  - Text comes from every content string, rich text and page section. Approvals, ids, settings keys, ordering keys and timestamps are left out.
  - Every word must match; title matches rank first; accents are ignored. Each result has an extract around the match.
  - Each collection is read whole, up to 500 records, which suits company sites.
- **Tests:**
  - Unit `admin-search.test.ts`: the text extraction (including that page compositions have a root of their own), scoring, extracts, commands per role, command matching.
  - Security section 24: drafts are found; enquiries are found by editors, never by contributors.
  - e2e `command-palette.spec.ts`:
    - desktop: Ctrl+K to Theme, finding text inside a home page section, Esc, the header button, New page;
    - phone: from the menu.

## 1.0.0 — 1.0 Phase 4: in-app notifications

Branch `feature/1.0-phase4-notifications`, stacked on the roles branch (#76). This follows the owner decision of 2026-12-16: notifications are in-app only, with no new emails.

- **What it shows:** `src/lib/notifications.ts` reads what the site already records, from the last 30 days:
  - new enquiries (not spam): editors and administrators;
  - unlock requests: whoever can unlock;
  - AI changes not undone: editors and administrators;
  - publishing and approvals from the audit log: everyone.

  A person's own actions are left out, and AI accounts get none. Nothing new is stored except `users.notificationsSeenAt`. Only `/api/notifications` sets it (POST, same origin, for the signed-in person); the API can't set it.

- **The bell:** `src/editor/Notifications.tsx` sits in the admin header actions.
  - It checks every minute while the tab is visible and shows a count of what's new.
  - The panel lists up to 30 items, each linking to its record, with "New" marked until it closes. Opening it marks everything seen.
  - Escape or a click outside closes it.
  - On phones the workspace badge shows only its dot (its name stays for screen readers and as a tooltip), so the bell fits beside the language picker. The panel is pinned below the bell.
- **Migration:** `20261216_173610_notifications_seen` adds one nullable column (expand-only).
- **Tests:**
  - Security section 23: which role sees which notification, spam left out, own actions left out, "seen" counting, the field closed to the API, nothing for AI.
  - e2e `notifications.spec.ts`, desktop and mobile: a new enquiry shows as new, opening the bell links to it, and after a reload nothing is new.
- **Docs:** the EDITOR_GUIDE Overview, and the contract.

## 1.0.0 — 1.0 Phase 4: contributor and reviewer roles

Branch `feature/1.0-phase4-roles`, stacked on the guide fixes branch (#75). The roles follow the owner decision; per-collection permissions come after 1.0.

- **One place for the rules:** `src/lib/roles.ts` holds the roles, their labels and descriptions, and `canPublish`, `canEdit`, `canSignOff`, `isReviewer` and `needsApproval`. `lock-rights` splits approving (`canApprove`: admin, editor, reviewer) from locking (`canLock`: admin, editor). Unlocking is unchanged: editors and administrators, or administrators only.
- **Field access:** `humanField` is split in two.
  - `signOffField` (claims reviewed, fact verification and its date, approved reference links) allows administrators, editors and reviewers.
  - `destinationField` (form redirect, storage and notify settings, the webhook secret, analytics, the cookie policy link, verification codes) allows administrators and editors.
  - AI and contributors get neither.
- **Wrappers** (`protectCollection`, `protectGlobal`, folders):
  - create and global updates need `canEdit`, so reviewers create nothing and don't change settings;
  - reviewers update only collections that have sign-offs, and `lockAware` makes every other field read-only for them (server and form);
  - reviewers can't restore versions or change a composition;
  - only administrators and editors delete.
- **Approvals:**
  - An edit stamps "approved" only for administrators and editors.
  - A contributor's change, like an AI change, returns an approved field to editable default.
  - It also clears "A person has checked factual claims" and puts a verified fact back to pending; `aiAssisted` is still set only by AI.
  - The approvals API lets reviewers approve but not lock; the panel disables "Lock all" and "Locked" for them.
- **Screens:**
  - Reviewers: Overview hides New page and Quick actions, the composer sends them to the record, and the composer links are hidden.
  - Contributors and reviewers don't see the enquiries count; the publish buttons are disabled with a hint.
  - The invite dialog and email offer all four roles.
  - The Users role field lists them with a description.
- **Migration:** `20261216_171826_roles_contributor_reviewer` adds two enum values (expand-only).
- **Tests:**
  - Security section 22 checks contributors and reviewers against the server's rules, with refusal reasons pinned.
  - e2e `roles.spec.ts` covers the reviewer at desktop and mobile, and the contributor at desktop.
- **Screenshots:** a reviewer's record and approvals view.

## 1.0.0 — 1.0 Phase 4: the editor guide matches the code

Branch `feature/1.0-phase4-guide-fixes`, stacked on the colour contrast branch (#74). Each of the audit's seven EDITOR_GUIDE mismatches was checked against the code. Some were already fixed by earlier Phase 4 PRs; the rest are fixed here.

- **Reusable blocks:** the guide matched (collection label, Columns/Reusable block sections, locked pages protect the blocks they show).
- **Address changes:**
  - Fixed: any saved page, service, project or post gets a redirect from its old address when its address changes. It goes live with the next release; the guide had said "published page".
  - Renaming the title still keeps the address.
  - New integration check: a changed service address leaves a redirect to the new one.
- **Enquiry deletion:** the guide matched (editors and administrators delete enquiries and a person's enquiries; AI never sees them; retention is set by administrators).
- **Editor permissions:** fixed. Editors edit content, menus, forms, the theme and most Site Settings, and answer enquiries. Only administrators manage people and AI access, read the audit log, and set enquiry retention, who can unlock, and form webhooks.
- **Media deletion:** fixed. Images shown by locked content can't be deleted either, not only those in locked brand fields.
- **Logo:**
  - The guide now says the main logo links to the home page, with the company name shown when there is no logo.
  - The dark-background logo is only shown where the site's design uses it.
- **Upload limits:**
  - Fixed: images up to 4 MB upload untouched. Bigger ones are shrunk, because the host limit is 4.5 MB including the rest of the request.
  - The media library's note says 4 MB too (`uploadLimitNote`).

## 1.0.0 — 1.0 Phase 4: colour descriptions and a live contrast check

Branch `feature/1.0-phase4-colour-contrast`, stacked on the search preview branch (#73).

- **Theme → Colours:** each colour has a plain label and says what it's used for (`tokenInfo` in `src/design-system/contrast.ts`). The field names are unchanged.
- **Contrast check** (`src/editor/ContrastCheck.tsx`), under the colours:
  - It covers the nine pairs the site's sections use: text, secondary text, links, button text and text on highlights against their backgrounds need 4.5:1; form field borders on the background and on panels need 3:1 (WCAG 1.4.11).
  - Each row shows a sample, the ratio and Pass or Too low, updated as colours change before saving.
  - The WCAG 2.2 formula is in `contrastRatio`. Ratios are rounded down, so 4.49 never shows as passing.
- **Site health:** `auditSite` takes the theme and lists each low pair as a warning linking to Theme. `loadSiteAudit` reads the theme with the user's access.
- **Default line colour:** #b5b5b5 → #888888.
  - The old default had 2.0:1 against white, below the 3:1 form fields need. The new one has 3.5:1 on the background and 3.2:1 on panels.
  - Migration `20261216_163638_theme_border_contrast` changes only the column default. Stored colours are untouched, and existing sites with the old grey see it flagged.
- **Tests:**
  - Unit `contrast.test.ts`: the formula, the defaults pass, pale text fails, rounding, and the Site health warning.
  - e2e `contrast.spec.ts`: descriptions, and the check updating as a colour changes and changes back (desktop and mobile).
- **Screenshots:** desktop and mobile.

## 1.0.0 — 1.0 Phase 4: search counters, a result preview and a labelled Search Strategy

Branch `feature/1.0-phase4-seo-preview`, stacked on the records fixes branch (#72).

- **One source for result text:** `searchTitle` and `searchDescription` in `src/lib/search/snippet.ts` now build the page's `<title>` and description in `metadataFor` and in the admin preview, so the preview cannot drift from what search engines get.
- **Counters:** **Search title** and **Search description** show a live count with advice (`src/editor/SearchLengthField.tsx`): 30–60 characters for a title and 120–160 for a description. The counts are coloured by tone.
- **Search result preview** under them (`src/editor/SearchPreview.tsx` with `SearchPreviewCard.tsx`):
  - the site name and address as results show them (`host › services › slug`);
  - the title and description shortened at a word as results do, and updated as you type;
  - a note when the page is hidden from search engines;
  - it uses the company name and site description from Site Settings.
- **Labels:**
  - The sharing and question fields are labelled ("Title when shared", "Questions this page answers"), with what each defaults to.
  - **Search Strategy:** all 14 fields have a plain label and a one-line description. They are grouped in collapsibles (Your business, Your clients, What the site should do, Voice and claims), and the global has a description.
  - The field names are unchanged, so the AI context and stored data are untouched. The drift check is clean.
- **Tests:**
  - Unit `search-snippet.test.ts`: the title and description fallbacks, length advice, shortening and the address.
  - e2e `search-preview.spec.ts`:
    - the counters and the preview update as you type, and the hidden-from-search note (desktop and mobile);
    - Search Strategy labels and groups.
- **Screenshots:** the search tab at desktop and mobile, and Search Strategy.

## 1.0.0 — 1.0 Phase 4: right screens, Overview loading and hidden internal fields

Branch `feature/1.0-phase4-records-fixes`, stacked on the slugs branch (#71).

- **Sign-in returns to where you were:**
  - Opening the composer signed out now goes to `/admin/login?redirect=/editor/<id>`. It used to land on Overview after sign-in.
  - **Sign in with Google** passes the sign-in page's `redirect` along (`src/editor/GoogleLink.tsx`). Google sign-in used to accept only `/admin…` destinations, so signing in from Connect AI, Preview access or the composer ended on Overview. It now accepts any path on this site (`safeNext`) and never another site (`//host`, `/\host` and full addresses fall back to `/admin`).
- **Overview checklist links:**
  - **Turn on Sign in with Google** goes to the setup guide. It used to go to the Users list.
  - **Connect email** goes to `DEPLOY.md#5-email`. The `#email` anchor didn't exist.
  - Every `/admin/collections/…` and `/admin/globals/…` link in the code was checked against the real collection and global names. All exist.
- **Overview loading:** if `/api/dashboard` fails, Overview says it could not load and offers **Try again**. It used to show the loading skeleton forever.
- **Hidden fields:**
  - The `demo` flag is hidden. It is set by the starter content, which owners remove from Overview.
  - **Read-only AI connection** shows only on AI accounts, like the other AI connection fields.
- **Tests:**
  - Unit `safe-next.test.ts`.
  - e2e `records-fixes.spec.ts`:
    - signed out, the composer → sign-in → two-step code → back in the composer;
    - Overview's failure and recovery, and the checklist link targets (desktop and mobile);
    - no Demo flag or AI field for people.
- **Screenshots:** Overview's failure state at desktop and mobile.

## 1.0.0 — 1.0 Phase 4: web addresses from titles, Duplicate and summaries

Branch `feature/1.0-phase4-slugs`, stacked on the invitations branch (#70).

- **One `slugField`** (`src/cms/fields/shared.ts`) for pages, services, case studies, posts, team, clients and blog categories:
  - Labelled **Web address**.
  - Left empty, it is made from the title on save (`src/lib/slugs.ts`: accents removed, `&` becomes "and", hyphenated, 80 characters at most). It takes the first free address, base, then `-2`, `-3` and so on, checking saved records and drafts. Pages never take an application path (for example `admin` becomes `admin-page`).
  - On a new record the admin field follows the title as it is typed (`src/editor/SlugField.tsx`) until someone types their own. Existing records keep their address when renamed.
- **Duplicate:** gives the copy `<slug>-copy`, then `-copy-2` and so on. Payload's default for unique fields, `<slug> - Copy`, failed slug validation, so Duplicate never worked.
- **New page dialog:**
  - Hyphens typed in the web address are kept. They used to be stripped as you typed, so `about-us` became `aboutus`.
  - An optional **Summary** field.
  - The route no longer fills in "Title." as the summary. A page without one is flagged by the existing quality check before Preview.
- **No migration:** the required and validation changes are application-level, and the drift check is clean.
- **Tests:**
  - Unit `slugs.test.ts`.
  - Integration (`scripts/integration.ts`):
    - addresses made from titles, and the next free address;
    - a reserved path;
    - a rename keeps the address;
    - a duplicate, and a copy of a copy;
    - categories.
  - e2e `slugs.spec.ts`:
    - the admin field follows the title until edited, then Duplicate (desktop and mobile);
    - in the New page dialog, hyphens are kept and the summary is empty.
- **Screenshots:** the New page dialog at desktop and mobile, and the service edit view.

## 1.0.0 — 1.0 Phase 4: branded invitations with a 7-day link

Branch `feature/1.0-phase4-invitations`, stacked on the enquiry tools branch (#69).

- **Before:** inviting a teammate sent Payload's default reset email. It lasted 1 hour and said "you requested a password reset", and it could claim to email a link even when the role's password sign-in was off.
- **`inviteTeammate`** (`src/lib/invitation.ts`):
  - creates the account with an unusable random password;
  - makes a set-password token that lasts **7 days** and works once;
  - sends an invitation in the site's name. The header is in the Theme's accent colour and the email says who invited them and in which role. It is HTML with a plain-text part, and every value is escaped.
- **Who gets what:**
  - Only roles allowed a password (`PASSWORD_SIGN_IN`) get a set-password link.
  - With Google sign-in, the email also, or instead, offers **Sign in with Google**.
  - Without email, the dialog shows the link with a Copy button so the administrator can pass it on. The link is returned only when it wasn't emailed.
- **Route:** `/api/team/invite` uses it.
- **Tests:**
  - Unit `invitation.test.ts`: wording, escaping, the Google variants, and the brand fallback.
  - Security suite section 21:
    - 7-day expiry and one-time use;
    - the email content;
    - no link for a role whose password sign-in is off;
    - Google-only;
    - no email;
    - only administrators invite.
  - e2e `invitation.spec.ts` (desktop and mobile): Overview → Invite a teammate shows the link. The new person opens it signed out and sets a password, signs in, and is taken to two-step setup.
- **Verified:** the rendered email at desktop and phone width, and the invite dialog.

## 1.0.0 — 1.0 Phase 4: enquiry statuses, spreadsheet download and replies

Branch `feature/1.0-phase4-enquiry-tools`, stacked on the readable answers branch (#68).

- **Statuses:**
  - Labelled New, Replied, Archived and Spam. The stored values are unchanged.
  - Status buttons with counts above the enquiries list (`src/editor/EnquiryFilters.tsx`) filter the list.
- **Spreadsheet download:**
  - `GET /api/form-submissions/export.csv?status=&form=` is for staff only; anyone else gets 403.
  - It returns up to 10,000 rows, newest first: the usual details, then one column per question, with answers as the answers view shows them (`src/lib/enquiry-csv.ts`).
  - Cells that a spreadsheet would run as formulas (starting `=`, `+`, `-`, `@`, a tab or a return) are kept as text. The file starts with a byte-order mark so accents and £ open correctly.
  - Each download is recorded in the audit log under a new action, **Downloaded**. Its migration `enquiry_export` adds the enum value (expand-only).
  - The list's link downloads what is shown.
- **Reply:**
  - **Reply by email** (`src/editor/EnquiryReply.tsx`) opens the person's email app with the address, "Re: your enquiry" and the message quoted. Nothing is sent by the site, so no SMTP is needed.
  - **Mark as replied** saves the status in one click.
- **Tests:**
  - Unit `enquiry-csv.test.ts`: formula guarding, quoting, columns and the byte-order mark.
  - e2e `enquiry-tools.spec.ts`:
    - signed out the download is refused;
    - status filter, then the filtered download's content (formula guarded);
    - the audit entry;
    - the reply link;
    - Mark as replied saves.
  - Tests that send enquiries now reset the form rate-limit counts first (`resetFormLimits`), so the suite no longer depends on the 10-minute window.
- **Verified in the running app:** screenshots of the list and an enquiry at desktop and mobile.

## 1.0.0 — 1.0 Phase 4: readable enquiry answers

Branch `feature/1.0-phase4-enquiry-answers`, stacked on the form keys branch (#67).

- **Before:** an enquiry showed its answers as raw JSON keyed by field key.
- **Now:**
  - An **Answers** panel (`src/editor/EnquiryAnswers.tsx`, a server component) lists each answer under its question, in the form's order.
    - Choices show their labels and ticks show Yes or No.
    - Long text keeps its line breaks, and empty answers say so.
    - Well-formed email addresses, phone numbers and https addresses are links; anything else stays text.
  - Name, email, message, the form and the raw JSON move into a folded **As received** group. This is presentational only, so list columns are unchanged.
- **Questions kept with each enquiry:**
  - New enquiries keep the questions the visitor saw (`questions`, hidden, fixed after creation), so later form changes don't relabel old answers.
  - Older enquiries fall back to the form as it is now, then to the key.
  - The logic is in `src/lib/enquiry-answers.ts`.
- **Migration `enquiry_questions`:** adds one column (expand-only).
- **Also:** the collection description now says enquiries come from Contact _and Form_ sections.
- **Tests:**
  - Unit `enquiry-answers.test.ts`: order, labels, kept-versus-current questions, link safety and odd data.
  - e2e `enquiry-answers.spec.ts` (desktop and mobile): a visitor submission to the demo form shows "Under £5k", "Yes", a mailto link and both lines of the message.
- **Verified in the running app:** screenshots of an enquiry at desktop and mobile.

## 1.0.0 — 1.0 Phase 4: form keys from labels, and saving forms in the admin

Branch `feature/1.0-phase4-form-keys`, stacked on the navigation branch (#66).

- **Bug fixed (pre-existing, found while verifying):**
  - The public submission route `src/app/api/forms/[id]/route.ts` took the address `/api/forms/:id` away from Payload's REST API.
  - Reading, saving (PATCH) and deleting one form there returned 405. Verified in the running app: **Save** on any form in the admin failed with 405.
  - The route now hands GET, PATCH, PUT, DELETE and OPTIONS to Payload's handlers as `forms/:id`. Submissions (POST) are unchanged.
- **Keys from labels:**
  - A form field's stored key (now labelled **Key**) is optional in the admin. On save it is made from the label ("Company size" → `company_size`, made unique within the form).
  - Choice values are made from their labels the same way, but may start with a digit.
  - A key already set is kept when the label changes, or when a client leaves it out for an existing row.
  - A key used twice in one form is refused.
  - The logic is in `src/lib/form-keys.ts`, run by a `beforeValidate` hook on Forms, so it applies to admin, API and AI writes alike.
- **Migration `form_keys`:** relaxes NOT NULL on `forms_fields.name` (expand-only). The migration check passes.
- **Tests:**
  - Unit `form-keys.test.ts`.
  - e2e `form-keys.spec.ts`:
    - API keys and choice values;
    - a key kept after a rename;
    - duplicates refused;
    - an admin-added field saved with only a label;
    - reading and deleting one form at `/api/forms/:id`.
- **Verified in the running app:** a screenshot of the form editor with a filled-in key.

## 1.0.0 — 1.0 Phase 4: menus, page pickers, new tabs and adding new pages to menus

Branch `feature/1.0-phase4-nav-menus`, stacked on the row labels branch (#65). This completes the roadmap's Navigation item, with the owner's decisions:

- menus are two levels plus mega menus;
- the page picker saves the page's address;
- New page offers Don't add / Main menu / Footer and adds at the end.

- **Menus:**
  - A main-menu item now opens nothing (a link), a dropdown of links, or a mega menu of titled columns of links.
  - Its own link is optional when it opens a menu. Column titles can link. Every menu link can have an optional one-line description. There are no images in menus.
  - `src/lib/navigation.ts` (`menuOf`, `navigationLinks`, `linkTarget`) gives designs and the site audit only the links of the chosen kind of menu. Links kept from an earlier choice stay stored but are not shown.
  - The default header renders menus as `<details>` disclosures.
  - The site audit now checks links inside menus, named like "Work › By sector › Retail".
- **Open in a new tab:** an option on every link list (menus, team member links, social and legal links). It renders `target="_blank" rel="noopener noreferrer"`.
- **Page picker:** each link's address in the admin has **Choose a page…**, which reuses the composer's chooser.
  - The chooser is split into a Puck-free `LinkChooser`.
  - Its styles moved to the shared `src/styles/picker.css`, with the admin mapping its colours.
- **Add to navigation:**
  - The New page screen adds the page to the end of the main menu or footer, in the workspace, as the editor.
  - Other languages' labels are kept.
  - If the menu can't be changed (for example it is locked), the page is still created and the screen says so.
- **Migration `nav_menus`:** expand-only. It adds tables and columns, and relaxes NOT NULL on the main menu's URL. The migration check passes.
- **Tests:**
  - Unit `navigation.test.ts`: menu kinds, hidden leftovers, new-tab attributes, and the audit on nested links.
  - e2e `navigation-menus.spec.ts`:
    - the admin page picker fills the address;
    - new tab is saved and rendered;
    - dropdown and mega menus open in the workspace preview;
    - New page adds to the footer, and the French label is kept.
- **Verified in the running app:** screenshots of the menu editor, the picker dialog in the admin, New page (mobile) and open menus on the site (mobile).

## 1.0.0 — 1.0 Phase 4: row labels on every list

Branch `feature/1.0-phase4-row-labels`, stacked on the private images branch (#64). Part of the roadmap's Navigation item.

- **Before:** list rows in the admin (menu links, form fields and options, credits, capabilities, gallery images, questions, reference URLs, social and legal links) were labelled "Row 01", "Row 02"…
- **Now:**
  - A config plugin (`src/cms/row-labels.ts`) gives every array field in every collection and global a row label, nested arrays and a site's own (`src/site`) collections included. An array that sets its own `RowLabel` keeps it.
  - `src/editor/RowLabel.tsx` shows the row's own text (label, title, question, statement, contribution, name, URL or value), else "Link 2", "Credit 1" and so on. The singular comes from the array's `labels.singular`, or its name.
  - Navigation lists and the case-study gallery get explicit singular labels ("Link", "Image").
  - No schema change: the drift check reports no changes.
- **Tests:**
  - Unit `row-labels.test.ts`: singular names, nesting through tabs, keeping an array's own label, row text, and that collections and globals are both covered.
  - e2e `row-labels.spec.ts`: Navigation footer rows show their link labels and no "Row N"; a form's fields show their labels.
- **Verified in the running app:** screenshots of Navigation (desktop) and a form with nested options (mobile).

## 1.0.0 — 1.0 Phase 4: unreleased images show in the composer and workspace preview

Branch `feature/1.0-phase4-private-images`, stacked on the per-use images branch (#63). This is a pre-existing bug found while verifying #63.

- **Verified problem:**
  - An image not yet in any release is private: `/api/media/file/…` returns 403 to anyone not signed in.
  - Section and content images went through `next/image`'s optimizer, which fetches the file server-side without the editor's session.
  - So a newly uploaded image appeared broken in the composer canvas and in the signed-in workspace preview, locally and on hosted sites (Blob files are served through the same access-checked route).
- **Now:**
  - **The flag.** `SectionData.privateMedia` is set by the composer (`editorSectionData`) and by the site loader when a signed-in person views the workspace (`previewUser()`).
  - **Images skip the optimizer under it.** `MediaImage` (including `<picture>` phone sources, which fall back to `src` because unoptimized images have no `srcSet`) and client logos load unoptimized. The browser then fetches them directly with the person's session.
  - **Content pages.** `ContentImage` (case studies, services, posts, blog, team) is now an async server component that checks `previewUser()` itself.
  - **Public pages are unchanged:** Preview and Live releases still use the optimizer.
- **Tests:**
  - e2e `private-images.spec.ts`: a fresh image (403 to visitors) actually loads (`naturalWidth > 0`) in the composer canvas and the workspace preview.
  - Unit `per-use-images.test.ts` adds the unoptimized phone source.
  - The per-use images spec passes three times in a row.
  - The full Playwright suite passes on a fresh database (78 tests), as do all database suites.
- **Verified in the running app:** screenshots of the composer and the mobile workspace preview showing the image.

## 1.0.0 — 1.0 Phase 4: per-use focal points and phone images

Branch `feature/1.0-phase4-per-use-images`, stacked on the large uploads branch (#62).

- **Verified problem:** an image used in several places could only be cropped one way (its Media focal point), and a wide photo couldn't be swapped for an upright one on phones.
- **Owner decision:** each use can override the focal point and optionally choose a different image for phones. The section's design decides the shape; there are no crop boxes.
- **Now:**
  - **The props.** `mediaRef` (`src/editor/registry/props.ts`) gains optional `focal` (`{ x, y }`, 0–100) and `phoneImage` (a media ID). Existing content stays valid, with no migration or section version change.
  - **In the composer.** `FocalField` (`src/editor/FocalField.tsx`) shows the chosen image: click the part to keep in view, or use the arrow keys (Shift for bigger steps); **Use the one set in Media** clears it. It finds the sibling image through Puck's selected item (the custom field's `name` is its full path). **Image on phones (optional)** uses the media picker.
  - **Rendering.** `MediaImage` uses the per-use focal point. With a phone image, it renders a `<picture>` (`getImageProps`), with a `<source>` for `(max-width: 767px)`. Each image's focal point switches through CSS custom properties (`src/styles/media.css`, loaded by the site and the composer).
  - **Phone images count as used everywhere images are tracked:**
    - canvas and site data (`compositionMedia`);
    - release assets, so files are kept while released;
    - references (delete and undo protection);
    - content-transfer ID remapping;
    - the alt-text quality check.
- **Tests:**
  - Unit `per-use-images.test.ts`:
    - schema (new, old and invalid props);
    - `<picture>` output;
    - every walker;
    - the phone image's description check;
    - path reading.
  - e2e `per-use-images.spec.ts`:
    - click and keyboard focal point;
    - choose a phone image, then save;
    - stored props;
    - the draft page shows the wide image at `25% 80%` on desktop and the tall image on a 390px screen.
- **Verified in the running app:** desktop and mobile screenshots of the fields.
- **Found while verifying (pre-existing, fixed in the next branch):** images not yet released appear broken in the composer canvas and the workspace preview. The image optimizer fetches them without the editor's session, and gets 403.

## 1.0.0 — 1.0 Phase 4: large images are shrunk to fit the upload limit

Branch `feature/1.0-phase4-large-uploads`, stacked on the Replace image branch (#61).

- **Verified problem:** hosted sites refuse request bodies over 4.5 MB (Vercel), so phone photos failed to upload with an unhelpful error. No screen said what the limit was.
- **Owner decision:** shrink oversized images in the browser rather than upload straight to storage. The full-size original of a shrunk image isn't kept.
- **Now:**
  - **The helper.** `fitUpload` (`src/lib/fit-upload.ts`) leaves files of 4 MB or less untouched (headroom under 4.5 MB for the rest of the request).
  - **Bigger images are redrawn:** at most 4096px on the long edge (EXIF orientation applied, metadata such as GPS dropped), at quality 0.9 then 0.82, then 80% smaller each round until they fit. JPEG stays JPEG; PNG, WebP and AVIF become WebP, which keeps transparency.
  - **Used everywhere a person uploads:**
    - the composer picker's **Upload new image**;
    - **Replace image**;
    - Media's own upload field, on create and in **Bulk Upload**. A watcher in the Media form shrinks the chosen file, and Save waits through Payload's upload status.
  - **The limits are stated** beside each upload control. A host's 413 response becomes a clear message.
- **Tests:**
  - Unit `fit-upload.test.ts`: pass-through rules and limit text.
  - e2e `large-uploads.spec.ts`:
    - a 12-megapixel noisy JPEG from the picker is stored under 4 MB, at most 4096px across;
    - a 4500px PNG from the Media create form is stored as WebP, under 4 MB, at most 4096px across;
    - a Bulk Upload file is stored under 4 MB.
- **Verified in the running app:** desktop and mobile screenshots of the create form after shrinking (14.8 MB to 4.0 MB).

## 1.0.0 — 1.0 Phase 4: Replace image keeps unsaved edits

Branch `feature/1.0-phase4-replace-image`, stacked on the media list branch (#60).

- **Verified problem:** **Choose a new image…** (`src/editor/MediaActions.tsx`) uploaded the file, then reloaded the page. Edits on the media screen that weren't saved yet (description, caption, context, decorative, focal point) were silently lost.
- **Now:**
  - When the form has unsaved changes, they are saved first through the form's own `submit()`, with its validation, toasts and hooks, as **Save** would.
  - If that save fails, nothing is replaced, and the message says to fix what is highlighted.
  - The panel text says unsaved changes are saved first.
- **Tests:** e2e `replace-image.spec.ts`: edit the caption without saving, replace the file, then check that the reloaded page and the stored record keep the caption and show the new 64×48 file.

## 1.0.0 — 1.0 Phase 4: the media list searches descriptions and filters missing ones

Branch `feature/1.0-phase4-media-alt-search`, stacked on the focal points branch (#59).

- **Verified problem:** the Media list searched file names only (`useAsTitle`) and showed no descriptions. Finding images without alt text meant building a filter by hand. The composer's picker already searched descriptions (#48).
- **Now:**
  - **Search.** `listSearchableFields: ['alt', 'caption', 'filename']`, so search finds images by description, caption or file name.
  - **Columns.** The default columns are file name, Image description, Description source (`altSource`) and Updated.
  - **Filters.** `MediaFilters` (`beforeListTable`, `src/editor/MediaFilters.tsx`) links to **Needs a description** and **Written by AI: check it**, each with its count. They use the existing `altSource` status, which the server keeps (src/cms/hooks/media.ts).
  - No schema change; the drift check is clean.
- **Tests:** e2e `media-descriptions.spec.ts`:
  - the columns;
  - search by description;
  - the **Needs a description** filter (with a count and `aria-current`) shows only an image whose description was cleared.
- **Verified in the running app:** desktop and mobile screenshots.

## 1.0.0 — 1.0 Phase 4: focal points reach every image

Branch `feature/1.0-phase4-focal-points`, stacked on the translation branch (#58).

- **Verified problem:** Media has Payload's focal point (`focalX`, `focalY`), but nothing rendered it. Section images, content images, the composer canvas and the picker thumbnails all cropped from the centre. The composer didn't even load the values.
- **Now:**
  - `focalPosition` (`src/lib/focal.ts`) turns a focal point into a CSS `object-position`, clamped to 0–100%, with a centre default.
  - Applied to `MediaImage` (every Design OS section) and `ContentImage` (case studies, services, posts).
  - Also applied to the media picker's grid and chosen-image thumbnails, which crop.
  - The composer now selects `focalX` and `focalY`, and the picker passes them on when you choose an image.
  - `MediaImage` is exported for bespoke site sections. Its new `cover` option fills a sized box, cropping around the focal point (docs/SECTIONS.md).
  - Design OS's own placeholder styles don't crop images. Crops belong to each site's bespoke design, which now honours the focal point.
- **Tests:**
  - Unit `focal.test.ts`:
    - clamping and defaults;
    - `MediaImage` natural and `cover` output.
  - e2e `focal-points.spec.ts`: a focal point set on a library image reaches the draft page and the composer canvas as `object-position: 20% 80%`. The original focal point is restored afterwards.
- **Verified in the running app:** a desktop screenshot of the picker.

## 1.0.0 — 1.0 Phase 4: the composer marks translations behind the main language

Branch `feature/1.0-phase4-translation-behind`, stacked on the Preview page branch (#57). This completes the roadmap's **Composer** list.

- **Verified problem:** Payload keeps one `updatedAt` for all languages of a record, so nothing could tell that English changed after the French translation was saved.
- **Now:**
  - **The field.** `languageEdits` (`src/cms/fields/language-edits.ts`) is a hidden, non-localised JSON field on Pages and Blocks, e.g. `{ en: "…", fr: "…" }`.
  - **The hook.** A `beforeChange` hook rebuilds it from the stored copy, never from the request. It stamps the language being saved only when that language's translated fields (localised fields, found by walking the collection config) actually changed, compared regardless of key order.
  - **Every write path stamps it:** composer, admin, REST and the AI bridge.
  - **Why not a localised date:** it would read back the English value through Payload's fallback.
  - **`isBehind`** (`src/lib/locales.ts`): a language is behind when the main language's time is later than its own, or it has none.
  - **In the composer:** a behind language gets a dot and "(behind English)" for screen readers. While editing it, a **Behind English** chip shows. The save route returns the new `languageEdits`, so saving the translation clears the marker at once.
  - **Migration** `20261216_130215_language_edits`: new nullable `jsonb` columns on `pages`, `_pages_v`, `blocks` and `_blocks_v` (expand-only). Existing records have no times until next edited, so nothing is marked behind until English changes.
- **Tests:**
  - Unit `language-edits.test.ts`:
    - translated keys of Pages and Blocks;
    - stamping only on translated changes;
    - request values ignored;
    - `isBehind`.
  - e2e `translation-behind.spec.ts`, with French switched on in Site Settings and restored afterwards:
    - up to date;
    - behind after an English change;
    - the chip while editing French;
    - saving French clears it;
    - a slug-only change stamps nothing.
  - The drift check finds no schema changes.
- **Verified in the running app:** desktop and mobile screenshots of the marker.

## 1.0.0 — 1.0 Phase 4: a "Preview page" button in the composer

Branch `feature/1.0-phase4-preview-button`, stacked on the one header branch (#56).

- **Verified problem:** the composer linked only to the released Preview and Live copies ("Not in Preview yet" for a new page). To see a draft as visitors would, an editor had to save, go back to the page settings and use the admin's preview. No path in the composer saved first.
- **Now:**
  - **Preview page** (pages only, in the header beside Save) opens a named tab at once, so pop-up blockers allow it. It saves unsaved changes, then points the tab at `/api/preview`, the existing signed-in draft preview at `/workspace-preview/…`.
  - Later clicks reuse the tab. If the save is refused, the tab closes and the status says why. A blocked tab is reported.
  - `/api/preview` takes an optional `locale`, so a translation previews at `/workspace-preview/<locale>/…`.
  - `save()` now reports whether it saved.
  - The idle hint is shorter, so the bar stays on one line at 1280px.
- **Tests:** e2e `preview-page.spec.ts`:
  - an unsaved heading change is saved and shown in the new tab;
  - a French request redirects to `/workspace-preview/fr/<slug>`;
  - reusable blocks have no Preview page button.
- **Verified in the running app:** desktop and mobile screenshots of the bar and the opened preview tab.

## 1.0.0 — 1.0 Phase 4: one composer header bar, and undo for the first edit

Branch `feature/1.0-phase4-one-header`, stacked on the dark composer branch (#55).

- **Verified problems:**
  - The composer had two bars: its own (Page settings, title, Preview/Live state, status) and Puck's (panel toggles, "Page composer" and title again, undo/redo, Save).
  - Found while testing: **the first edit after opening the composer could not be undone**, by button or Ctrl/⌘ + Z.
    - The composer passed Puck a new `viewports` array on every render.
    - Puck re-runs its canvas sizing when that prop changes, and while there is one history entry it replaces it with the current state.
    - So the first edit's re-render overwrote the "before" state.
- **Now:**
  - `src/editor/ComposerHeader.tsx` replaces Puck's header through `overrides.header`. One bar holds the back link, the heading (an `h1` that reads "Page composer: title" to assistive technology), languages, the Preview/Live state and status. Then come the panel toggles (`aria-pressed`, hidden on phones, where Puck's bottom bar switches panels, as in Puck's own header), Undo, Redo and Save.
  - "Unsaved changes found" and "someone else saved" notices sit directly beneath the bar.
  - The idle hint is shorter and hidden on phones; real messages still show.
  - `viewports` is a module constant, so undo works from the first edit.
- **Tests:** e2e `composer-header.spec.ts` (desktop and mobile):
  - one header and no Puck header;
  - the heading;
  - the panel toggle hides and shows the sections panel;
  - undo restores the original text after the first edit, and redo reapplies it;
  - on phones, the toggles and idle hint are hidden.

  `platform.spec.ts` now checks the composer heading rather than the status line.

- **Verified in the running app:** desktop and mobile screenshots.

## 1.0.0 — 1.0 Phase 4: the composer follows the admin's light or dark theme

Branch `feature/1.0-phase4-dark-composer`, stacked on the validation errors branch (#54).

- **Owner decision:** the dark-mode composer follows the admin theme.
- **Verified problem:** the admin had Light, Dark and Automatic, but the composer was always light with hard-coded colours. Puck has no dark theme of its own.
- **Now:**
  - `src/app/(composer)/layout.tsx` reads Payload's `payload-theme` cookie (set when someone picks Light or Dark) and sets `data-theme` on `<html>`.
  - With no cookie (Automatic), `composer.css` follows `prefers-color-scheme`.
  - The composer's colours are tokens (`--dos-c-*`). In dark, Puck's grey and azure scales are mirrored so its panels, fields and buttons follow.
  - Puck copies the composer's `<html>` attributes and styles into the preview frame, so the dark rules exclude any document containing `#frame-root`. The preview keeps the site's colours.
  - Self-contained notices (lock, warning, status tones) keep their light-on-colour pairs, which read on both.
- **Tests:** e2e `dark-composer.spec.ts` covers chosen Dark, chosen Light on a dark system, and Automatic on a dark system, and checks the preview frame keeps the same colours in all three.
- **Verified in the running app:** dark screenshots of the add panel, fields, the formatting toolbar and the link dialog, with the admin in dark beside them.

## 1.0.0 — 1.0 Phase 4: validation errors that name the section and field

Branch `feature/1.0-phase4-validation-errors`, stacked on the add panel branch (#53).

- **Verified problems:**
  - A refused composer save showed only the first raw schema message ("Use YYYY-MM-DD.", "Enter the video ID only.") with no section or field.
  - The REST API and AI bridge returned "Invalid section configuration." with no detail at all.
- **Now** (`src/editor/registry/issues.ts`):
  - `describeIssue` follows the issue's path through the composition: into Columns slots, with list items numbered from 1.
  - It names the section ("Video section “Our showreel”") and the field. In the composer the field is named by its label (`labelsFrom(config)`), elsewhere by sentence-cased words from the key.
  - `describeIssues` adds "(and N more)".
  - Used by the composer, the composition save route, and the Pages and Blocks field validation (`describeValidity`), so API and AI writes get the same detail.
- **Tests:**
  - Unit `issues.test.ts`: labels and fallbacks, nested Columns, list numbering, counts.
  - e2e `validation-errors.spec.ts`: the REST API refusal and the composer message name the section and field.

## 1.0.0 — 1.0 Phase 4: section outlines and descriptions in the add panel

Branch `feature/1.0-phase4-add-panel`, stacked on the video links branch (#52).

- **Verified problem:** the add panel listed only section names. Each section's description existed in `sectionMeta`, but the panel didn't show it.
- **Now** (`src/editor/SectionThumbnail.tsx`, Puck's `drawerItem` override):
  - Each item shows a small outline of the section's shape, its name and its description (two lines).
  - Outlines come from a compact per-type layout of heading, text, image, button, card, figure, quote, field and map cells. They show shape, not design.
  - Site sections may give a `thumbnail` picture in their schema; otherwise they get a plain outline.
- **Tests:**
  - Unit: every Design OS section has a description and a valid outline.
  - e2e `add-panel.spec.ts`: the panel shows the outline and description, and dragging a section onto the page and saving stores it.
- **Verified in the running app:** desktop screenshots. On phones Puck keeps the panel behind the header toggle, as before.

## 1.0.0 — 1.0 Phase 4: video links and date pickers

Branch `feature/1.0-phase4-video-dates`, stacked on the field labels branch (#51).

- **Verified problems:**
  - A Video section needed the bare ID copied out of the address. A pasted address failed validation ("Enter the video ID only.").
  - The service had to be set separately.
  - Upload date was free text with a YYYY-MM-DD hint.
- **Now:**
  - `parseVideo()` (`src/lib/urls.ts`) reads YouTube addresses (watch, youtu.be, embed, nocookie, shorts, live) and Vimeo addresses (vimeo.com, player, channels). Anything else is left alone.
  - Video's `resolveData` turns a pasted address into the ID and sets the service when the field is left.
  - `dateField()` and `DateField` give a native date input with **Clear**, still storing `YYYY-MM-DD` or `''`. Video's upload date uses it.
- **Tests:**
  - Unit `video-links.test.ts`: address forms; IDs, other hosts and unsafe values are left alone.
  - e2e `video-dates.spec.ts`: paste, the ID and service change, pick a date, and the saved values are correct.

## 1.0.0 — 1.0 Phase 4: field labels and conditional fields

Branch `feature/1.0-phase4-field-labels`, stacked on the formatting toolbar branch (#50).

- **Verified problems:**
  - 19 composer fields showed their stored key as the label: `style`, `width`, `mediaPosition`, `mode`, `limit` and more.
  - Every field showed whatever the other settings were. For example, the list of posts to tick showed while the section was set to latest posts, and Order showed while posts were chosen by hand.
- **Now:**
  - Every field has a human label: "Image position", "Which posts", "How many people", "Vertical alignment" and so on.
  - `tests/unit/field-labels.test.ts` walks every field, nested ones and site sections included, and fails on a missing, lower-case or key-named label.
  - `hiddenFields` (mirroring `pick()`) hides fields through Puck's `resolveFields` (`visible: false`), keeping their values:
    - the chosen records only when choosing by hand;
    - Order only when the section picks;
    - Posts' category only for category lists.
- **Tests:**
  - Unit: labels and the conditional rules.
  - e2e `field-labels.spec.ts`: a Posts section shows and hides its fields as Which posts changes.

## 1.0.0 — 1.0 Phase 4: formatting toolbar and inline headings

Branch `feature/1.0-phase4-rich-text`, stacked on the link picker branch (#49).

- **Verified problems:**
  - Formatted text was typed as raw Markdown, with only a label to explain the syntax.
  - Nothing could be edited on the canvas itself.
- **Owner decision:** keep Markdown underneath (toolbar and inline editing, no data migration).
- **Now:**
  - Every `body()` field is a `MarkdownField`: a toolbar (bold, italic, link, subheading, bulleted and numbered lists, quote) over the textarea.
  - Shortcuts: Ctrl/⌘+B, I and K.
  - The edits (`src/editor/markdown-edit.ts`) toggle, and keep blocks separated by blank lines so the site's parser reads them.
  - **Link** opens the link picker around the selected words.
  - Read-only (locked) sections have no toolbar.
  - Shared `heading` fields use Puck's `contentEditable`, so headings can be edited on the canvas.
  - Puck's inline fields take read-only from section data, not permissions, so typing into a locked heading worked in the composer (the server still refused the save). `withSectionLocks` now draws locked sections, and anything inside locked Columns, with plain text.
  - Renderers already used headings only as element children. Video's iframe title now guards against the element.
- **Tests:**
  - Unit `markdown-edit.test.ts`: wrap and unwrap; lists, numbering and subheadings parse as the site's blocks.
  - e2e `rich-text.spec.ts`: bold, list and link from the toolbar, with the canvas updating; an inline heading edit updates the panel; the saved Markdown; a locked section's heading is plain text with no toolbar, and is editable again once unlocked.
- **Verified in the running app:** screenshots at desktop and phone sizes.

## 1.0.0 — 1.0 Phase 4: link picker and section anchors

Branch `feature/1.0-phase4-link-picker`, stacked on the image picker branch (#48).

- **Verified problems:**
  - Link destinations were free text, with nothing to choose from.
  - Sections had no anchors: they rendered no `id`, and `safeLink` refused `#name`, so a link couldn't go to a section.
- **Now:**
  - Every section has an optional **Anchor name** (`anchor`, `^[a-z][a-z0-9-]{0,47}$` or empty). It renders as the section wrapper's `id`, with `scroll-margin-top`.
  - The composer field turns typed text into a valid name and flags a name already used on the page.
  - `anchor` is reserved for site sections, like `id`, `motion` and `_v`.
  - `safeLink` accepts `#name`.
  - Link destinations (`linkDestination`, used by `link()` and Call to action) can still be typed, and are checked as you type.
  - **Choose…** lists anchors on this page, and searches pages, services, case studies and blog posts by title (newest first, work in progress included). Choosing a page with named sections offers the whole page or one of its sections.
  - Page checks: two sections with the same anchor is a blocker; a `#name` link with no matching section is a warning.
  - The image picker's dialog chrome classes are now shared (`dos-picker-*`).
- **Tests:**
  - Unit `anchors.test.ts`: naming, `safeLink`, schema, duplicate and missing-anchor findings.
  - e2e `link-picker.spec.ts`: naming a section; the canvas id; choosing another page's section, then this page's section; refusing an unsafe typed link; saving stores both; the site renders the anchor id.
- **Verified in the running app:** screenshots of the field, the dialog and the anchor field.

## 1.0.0 — 1.0 Phase 4: the composer's image picker

Branch `feature/1.0-phase4-media-picker`, stacked on the section locks branch (#47).

- **Verified problems:**
  - Images were chosen from a plain dropdown of descriptions, with no thumbnails, search, folders or upload.
  - The dropdown listed only the newest 1,000 images.
  - The composer canvas showed no images at all: its media query selected `url` without `filename`, so Payload returned `url: null`. This was confirmed against the REST API.
- **Now** (`src/editor/MediaPicker.tsx`):
  - An image field shows the chosen image's thumbnail and description, with **Choose image**/**Change image** and **Remove**. It respects read-only (locked) sections.
  - The dialog lists the whole library, newest first, 24 at a time with **Show more images**. It searches description, caption and file name, filters by folder, and uploads in place: the new image goes into the chosen folder and is selected.
  - A chosen image joins the composer's known media, so the canvas shows it at once.
  - The composer page loads only the images that the page, its reusable blocks, team, clients and posts use (with `filename`, so URLs resolve), instead of the newest 1,000.
  - `mediaField(label)` no longer needs the media list. The old second argument is still accepted, for site sections.
- **Tests:** e2e `media-picker.spec.ts`:
  - paging past the first 24;
  - search and folder filters;
  - choosing, after which the canvas shows the image;
  - upload in place, then save, which stores the new id;
  - reopening shows the image in the canvas and the field.
- **Verified in the running app:** screenshots of the field and the dialog.

## 1.0.0 — 1.0 Phase 4: section locks and Locked content

Branch `feature/1.0-phase4-section-locks`, stacked on the locks branch (#46). This completes the roadmap's **Locks** item.

- **Verified problems:**
  - A page's sections could only be locked all together, as the whole Composition field.
  - Nowhere listed what was locked across the site.
  - Unlock requests went only to the audit log, which only administrators can read.
- **Section locks:**
  - `section:<id>` keys in `protection`, beside the field states (`src/cms/section-locks.ts`).
  - `checkProtection` refuses any save that changes or removes a locked section, in every save path: the form, the composer, the AI bridge, imports and version restores. Both sides are brought up to date first (`prepareForSave`), so an older stored section version still compares as unchanged.
  - Locked Columns cover the sections inside them. Sections around a locked one can still change and move.
  - The refusal reads "The Introduction section “Keep me” is locked by ana@…".
  - Deleting a page with locked sections is refused, naming them.
  - A locked section also covers the records it shows (`src/lib/references.ts`).
- **Composer** (`src/editor/composer-locks.tsx`):
  - Puck `resolvePermissions` makes a locked section read-only: no edit, duplicate or delete. It can still move, so it stays selectable and isn't announced as disabled.
  - Sections inside locked Columns can't move either; Columns holding a locked section can't be deleted.
  - A whole-Composition lock disables every section.
  - The side panel shows who locked the selected section, with **Lock this section**, **Unlock this section** or **Ask to unlock**, following the site's unlock setting. These wait until the composer is saved. The canvas shows **🔒 Locked**.
- **Approvals API:**
  - Accepts `section:<id>` (locked or not; sections have no separate approval) and a `locale`.
  - Lists `sections` with their states, and returns the new `updatedAt`.
  - Lock rights are shared from `src/lib/lock-rights.ts`.
- **Approvals & locks** on a page lists its **Locked sections**, with Unlock or Ask to unlock.
- **Locked content** (`/admin/locked`, linked under Overview):
  - Every locked field and section on the site, who locked it and when, with a link to the record or the composer.
  - Unlock requests made since the lock was set, and a count of those waiting.
- **No schema change.**
- **Tests:**
  - e2e `section-locks.spec.ts`:
    - server refusals by name, while the sections around a locked one can change and move;
    - read-only in the composer;
    - lock and unlock in the composer without reloading, then edit and save;
    - Locked content with a request;
    - unlocking from the page's panel.
  - Unit `section-locks.test.ts`: nested sections and labels, refusals, locked Columns, composer permissions.
  - `test:ai`: an AI account can change the sections around a locked one, never the section itself.
- **Verified in the running app:** the composer, Locked content at desktop and phone sizes, and the panel.

## 1.0.0 — 1.0 Phase 4: locks on every field

Branch `feature/1.0-phase4-locks`, stacked on the scheduled publishing branch.

- **Verified problems:**
  - A lock showed only inside Approvals & locks. A locked field still looked editable, and its save was refused with "Title is locked. Ask its owner…" (with the raw field name when the config gave no label).
  - Changing a lock asked people to reload the record.
  - Locks could only be changed one field at a time.
  - Anyone who could publish could also unlock.
  - Images and fonts offered their file details (name, size, dimensions, image sizes) as lockable.
  - Deleting a record with locks said "Unlock approved fields".
- **Now** (`src/cms/protection.ts`, `src/app/api/protection/route.ts`, `src/editor/LockBadge.tsx`, `src/editor/ProtectionPanel.tsx`):
  - **Badges and read-only fields:** each lockable field's label carries an **Approved** or **Locked** badge, saying who and when. A locked field is read-only in the form.
  - **How read-only works:** field update access is false for Payload's permission check, which passes no `siblingData`. A save passes `siblingData`, so it still reaches the lock check and gets a 423 that names the field, instead of Payload silently dropping the value.
  - **No reload:** a lock change refreshes the form at once (`router.refresh()`). Changes wait until the form is saved, so no edits are lost.
  - **Whole record:** **Lock all**, **Approve all** and **Unlock all**.
  - **Who can unlock:** Site Settings → Locks → **Who can unlock**: editors and administrators (the default, the owner's decision), or administrators only. Only administrators change it.
  - **Asking:** people who can't unlock see **Ask to unlock**, recorded as an "Unlock requested" audit entry.
  - **Refusals** read "“Summary” is locked by ana@…. Ask them or an administrator to unlock it…". Field names fall back to labels the way Payload makes them. Deletion lists the locked fields.
  - **Uploads:** an upload's own file fields are never offered for locking.
- **Migration** `20261216_103503_lock_controls`, expand-only: `site_settings.unlocking` (default `editors`) and the `unlock-requested` audit kind.
- **Tests:**
  - e2e `locks.spec.ts`:
    - the badge shows, and the field turns read-only without a reload;
    - API change and delete are refused by name;
    - Lock all and Unlock all;
    - with administrators-only unlocking, an editor locks, can't unlock, asks, and can't change the setting;
    - an upload's file details aren't lockable.
  - Unit `locks.test.ts`: the permission/save distinction, the field's own access rules kept, the badge, labels, upload fields, messages.
  - `publishing.spec` updated for the new confirmation.
- **Verified in the running app:** badges and the read-only locked field at desktop and phone sizes.

## 1.0.0 — 1.0 Phase 3: whole-site scheduled publishing

Branch `feature/1.0-phase3-scheduled-publish`, stacked on the renames branch.

- **Verified problem:** the whole site could only be published by hand. Payload's document schedules only changed the workspace, and EDITOR_GUIDE.md said whole-site scheduling wasn't available.
- **Now:**
  - **Publish later**, in the status bar's Publish to Live confirmation, takes a date and time. It queues a `publishSite` Payload job (`src/lib/scheduled-publish.ts`), stored in PostgreSQL, for exactly the current Preview release.
  - When due, the job publishes that release as the person who scheduled it, through `changePublication` (one transaction, audited, IndexNow).
  - **Safeguards:**
    - The job does nothing, and says why, if Live changed after scheduling or the person can no longer publish.
    - Publishing, restoring or unpublishing by hand cancels a waiting schedule. Scheduling again replaces it.
    - The internal action can't be sent to `/api/publication`.
    - The jobs collection has no REST access. AI accounts can't schedule (test:ai).
  - **In the status bar:**
    - "vN goes live <time>", with **Cancel scheduled publish**;
    - "was due" plus a note when the scheduler hasn't run it five minutes after the time;
    - for three days, why a scheduled publish didn't happen.
  - Jobs run when `GET /api/payload-jobs/run?allQueues=true` is called with `Authorization: Bearer <CRON_SECRET>` (or by an administrator). docs/OPERATIONS.md sets out each plan:
    - Vercel Pro: a per-minute Vercel Cron.
    - Vercel Hobby: a GitHub Actions workflow to copy, every 5 minutes, off until its variable is set. Hobby rejects crons more often than daily, so none ships in `vercel.json`.
    - Other hosts: cron.
    - On every plan, `CRON_SECRET` must be set explicitly.
  - The confirm button is now **Publish now**. EDITOR_GUIDE.md is updated.
- **Migration** `20261216_102012_scheduled_publish`: adds `publishSite` to the job task enums (`ADD VALUE`, expand-only). Rolling it back removes scheduled-publish jobs first.
- **Tests:**
  - e2e `scheduled-publish.spec.ts`:
    - a time over a year ahead is refused;
    - schedule, then cancel;
    - schedule again, then "was due" and the overdue note;
    - an anonymous call to the run endpoint is refused;
    - the job runner publishes exactly that release;
    - a later restore cancels a newer schedule;
    - a job that finds Live changed does nothing and the bar says why;
    - the internal action is refused;
    - all audit entries are present.
  - test:ai: AI accounts can't schedule or create jobs.
- **Verified in the running app** (production build): the confirmation with Publish later, and the scheduled pill, at desktop and phone sizes.

## 1.0.0 — 1.0 Phase 3: renames, wording and "Code is separate"

Branch `feature/1.0-phase3-renames`, stacked on the release history branch.

- **Verified problem:**
  - The AI tools called older installer sites' preview-deployment database `preview`, the same word as the site Preview.
  - Two skills and AI_TOOLKIT.md told AI to write there (`preview` or `local`), against the contract's live-first rule.
  - Several texts still sent people to Overview to publish.
- **Now:**
  - The AI environment is `installer-preview-db` in `scripts/ai.mjs`, the MCP server and the docs. The old name still works on the command line, with a note. Existing connections keep their files (`.env.preview.local`, `.designos/ai-preview.json`).
  - The MCP write tools list `live`, then `local`. `installer-preview-db` is last and described as "only when the owner asks".
  - The designos-audit, designos-build and designos-content skills, AI_TOOLKIT.md, AI_CONNECTION.md, START_HERE.md, AI_SITE_CONTRACT.md, the import message and the code-preview note now say the same thing: write to `live`, then `local`; publish from the status bar. The contract also mentions release history.
  - **Code is separate:** one paragraph with a two-line diagram, the same in EDITOR_GUIDE.md and START_HERE.md. Content goes admin ▸ Save to Preview ▸ Publish to Live; code goes pull request ▸ read-only code preview ▸ merge. The two never move together.
- **Tests:**
  - The unit test `ai-wording.test.ts` checks every skill, subagent and doc for the old environment name and for publishing from Overview, and checks the MCP write list and the CLI alias. It was shown to fail on the old wording.
  - The renamed profile was run end to end against a disposable database (`ai:health -- installer-preview-db`, and `-- preview` with the notice). The temporary connection files were removed.

## 1.0.0 — 1.0 Phase 3: release history and rollback

Branch `feature/1.0-phase3-release-history`, stacked on the per-page awareness branch.

- **Verified problem:** saved releases were kept but couldn't be listed or used again. A bad publish couldn't be undone except by editing and publishing again. Save to Preview stopped at the first blocked record and named only its collection (`pages: Add a visible summary.`).
- **Now:**
  - **Release history on Overview** (`src/editor/ReleaseHistory.tsx`, `GET /api/publication/history`). It lists each saved version, newest first, 8 at a time, with its date and author, the Design OS version that made it, and Preview and Live markers. Snapshots are never sent.
    - **Make this the Preview** (`use-as-preview`) brings any version back to Preview.
    - **Restore Live to vN** (`restore`, confirmed) puts it back on Live: a rollback. It notifies search engines of the changed addresses, like a publish.
    - Both run in the publishing transaction and lock. They refuse when Preview or Live changed in another session (409), are audited, and are for editors and administrators only.
    - Nothing is deleted. Files stay available for every saved release (`fileInAnyRelease`), so an old version shows its images.
  - **Every blocker, named and linked:** Save to Preview checks every record and lists each one that needs fixing, with its title, a link and what to fix (`PreviewProblem` in `src/lib/releases.ts`). The status bar shows the list.
  - EDITOR_GUIDE.md is updated. **No schema change.**
- **Tests:** e2e `release-history.spec.ts`:
  - Desktop and phone: roll Live back so a new page leaves the live site, make the older and then the newer version the Preview, restore Live forward again, with the audit log entries.
  - Two pages with broken sections are both named and linked when Save to Preview refuses.
- **Verified in the running app** (production build): the history panel and its confirmation at desktop and phone sizes.

## 1.0.0 — 1.0 Phase 3: per-page awareness

Branch `feature/1.0-phase3-page-awareness`, stacked on the status bar branch.

- **Verified problem:** nothing on a page's edit screen, in lists or in the composer said whether that page was in Preview or on Live, or where to see it there. The public site had no way back to editing a page.
- **Now:**
  - **Lists** of pages, posts, case studies and services have a **Live** column showing _Changed since Live_ or _Not on Live yet_. The rows share one request (`src/editor/PageStatus.tsx`).
  - **Edit screens** have an **On the site** box. It shows where the page stands and links to **Open in Preview**, **Open on Live** and, for pages, the composer. Addresses come from the Preview and Live versions themselves, so a renamed page opens at the address each version uses. The box updates after a save and after Save to Preview or Publish.
  - The **composer** links to the page in Preview and on Live.
  - On the **public site**, Preview included, a small **edit bar** gives people signed in to the admin **Edit this page**, **Open in composer** and **Admin** (`src/components/site/EditBar.tsx`).
    - The admin leaves a mark in the browser, so visitors who never sign in make no extra request.
    - Anyone not signed in is refused (401), which clears the mark. Pages carry nothing personal, and nothing about the site's records reaches visitors.
  - **APIs:**
    - `GET /api/publication/record` answers for one record.
    - `GET /api/publication/edit-link` turns a public address into the record it shows, using that address's own version (`findByAddress` in `src/lib/site-state.ts`).
    - Both require sign-in.
  - The field is a Payload UI field (`siteStatusField`) and stores nothing. **No schema change.**
  - Leftover "save a draft" wording in the composer field and the demo content now says save. EDITOR_GUIDE.md is updated.
- **Tests:**
  - Unit `site-state.test.ts` (3 tests): Live, Preview and workspace addresses; renames; collection prefixes; languages; unknown addresses.
  - e2e `page-awareness.spec.ts` (desktop and phone) follows a new page: a list badge, then the box, then publishing, with links to the right addresses; then an edit after Live, the composer's links, and the public edit bar on Live and Preview. It also checks that a visitor with a leftover mark gets 401, no bar, and the mark cleared.
- **Verified in the running app** (production build): the list column, the edit screen box, the composer links and the public bar at desktop and phone sizes.

## 1.0.0 — 1.0 Phase 3: the status bar

Branch `feature/1.0-phase3-status-bar`, stacked on the one-Save branch.

- **Verified problem:** the only signal was one "Live · unpublished changes" label on Overview, worked out by comparing dates. It couldn't say what had changed, whether a change was waiting for Preview or for Live, or show deletions. Save to Preview and Publish to Live were only on Overview.
- **Now:**
  - **A status bar on every admin screen** (`src/editor/StatusBar.tsx`), for example _2 edits not in Preview ▸ Preview v8 (2 h ago) ▸ Live v7 (3 d ago)_.
    - It has **Save to Preview**, **View Preview**, **Publish to Live** (with a confirmation) and **View Live**.
    - Hovering over Preview or Live shows who saved or published it.
    - It refreshes on every screen change, when the window regains focus, and every 30 seconds.
    - On a phone it keeps to two rows that scroll sideways.
  - **What changed** lists each record and setting, with a link, and its changed fields with before and after values. It covers the workspace against Preview, and Preview against Live, with who saved and published each.
    - It covers every released collection and global, the site's own included: navigation, media, fonts, redirects, reorders and deletions.
    - It covers every language: one entry per record, naming the languages that changed.
    - Only short text, numbers and yes/no values are shown. Page password hashes and private fields (evidence, approvals, webhooks) never are.
  - **Three states, not one** (`src/lib/site-state.ts`): edits not in Preview; Preview not on Live; Live up to date. They come from comparing the records themselves (`src/lib/site-changes.ts`), not dates. Overview's label uses them.
    - Publish to Live is available whenever Preview differs from Live, even with edits still waiting.
  - **The workspace is captured** the way Save to Preview captures it, without that step's checks (`captureWorkspace`). It is cached until a record or setting is saved, deleted or reordered, and for at most a minute, since changes made outside Payload (a restore, a data migration) leave no mark. The bar polls only while its tab is visible.
  - **Overview's publishing panel** now explains the path and keeps **Unpublish site**. Its duplicate Save to Preview and Publish buttons are gone. Overview, the panel and the bar update one another.
  - Text in the admin that said "Overview → Save to Preview" now points to the bar. EDITOR_GUIDE.md is updated.
  - **No schema change.**
- **Tests:**
  - Unit `site-changes.test.ts` (7 tests):
    - identical sites; added, changed and removed records; a first Preview;
    - settings, with password hashes never shown;
    - a reorder reported as Position;
    - languages merged into one entry;
    - long and structured values.
  - e2e `status-bar.spec.ts` (desktop and phone) follows a new page through all three states: What changed links, field values, who saved Preview, a deletion, and publishing with an edit still waiting. On a phone the bar doesn't widen the page.
  - `publishing.spec.ts` now publishes from the bar and checks What changed for a theme setting.
- **Verified in the running app** (production build): the bar, What changed, and Overview at desktop and phone sizes.

## 1.0.0 — 1.0 Phase 3: one Save

Branch `feature/1.0-phase3-one-save`, stacked on the update-workflow fixes branch.

- **Verified problem:** pages, posts, case studies and services offered three ways to save: **Save Draft**, **Save to workspace** (Payload's Publish, relabelled), and a menu with **Schedule Publish**. They also showed a "Status: Published" label, and the list showed a status column.
  - None of these changed the site, because releases read each record's latest saved version.
  - Per-record scheduling never ran on hosted sites.
  - On a phone, **Save to workspace** was pushed off the screen (baseline screenshot).
- **Now:**
  - **One Save** (`src/editor/SaveButton.tsx`, also Ctrl/⌘ + S) makes the edit the record's current version, in every language, with field validation. It is ready without changes when a newer version was saved elsewhere (the composer or AI).
  - **Hidden:** Save Draft, Unpublish, scheduling, the status label, the list's status column, and bulk Publish/Unpublish (Payload ties these to bulk edit, so `disableBulkEdit` is on for these four collections; bulk delete remains).
  - **Content checks run at Save to Preview, not on save.** Saving no longer stops for content problems; Save to Preview already refuses blocked content. (The save-time blockers mostly duplicated field validation.) Publish dates and rename redirects work as before.
  - **Composer:** the button says **Save**, and the status reads "Saved edits go to Preview, then Live, from Overview."
  - **Renames:** Payload's "Live Preview" is now **Side-by-side view**. On the live site, the badge reads **Live site** instead of "Production workspace".
  - **No schema change.** Scheduling stays configured (its job type is in the database enum) but is unreachable.
  - EDITOR_GUIDE.md is updated.
- **Tests:**
  - e2e (`one-save.spec.ts`, desktop and phone):
    - one Save, in view on a phone, and none of the old controls;
    - a draft record is saved as current; an edit is saved with the keyboard;
    - lists offer no bulk publish or unpublish.
  - Existing e2e tests use the new labels.
  - Unit: the badge wording.
- **Verified in the running app** (production build): before and after screenshots of the page editor and list at desktop and phone sizes.

## 1.0.0 — 1.0 Phase 2: the update workflow's first real run, and what it found

Branch `feature/1.0-phase2-old-release-updater`, stacked on the ADR branch.

- **Real run on GitHub** (owner-approved, 2026-12-16). The test site was a throwaway private repository, `designos-update-test`, exported from v0.8.0, with the new workflow and update scripts copied in the way an existing site adopts them. Nothing deploys from it.
  - Three manual runs of **Design OS updates**:
    - `prepare` ran with only `contents: read`, checked v0.8.1's commit on Design OS's main branch, and uploaded the prepared update.
    - `publish` (`contents`/`pull-requests: write`) opened _Update Design OS to v0.8.1_: 15 files, no conflicts, with the one undeclared core change named.
    - A rerun with that PR still open left it alone.
  - The repository can be deleted once reviewed.
- **Found and fixed:**
  - **Older releases' updaters were run with flags they don't know.** v0.8.1's updater has no `--prepare`. Handed it, it would plan, change nothing and exit successfully, so a site would silently never update. The updater now hands over only to an updater that supports it (it checks for the hand-over marker). Releases before 1.0 are applied by the site's updater, which logs that it is doing so.
  - **`npm ci` failed in the update checks.** v0.8.1's lock file installs with npm 11 (Node 24, which site CI uses) but not npm 10 (Node 22, which the workflow used). Both update jobs now use Node 24, as does the copy offered on Overview. The current lock file installs with both, because Design OS's CI checks Node 22 and 24.
  - **Colour codes in the PR's check output.** Checks now run with `NO_COLOR`, and any remaining terminal codes are stripped from the output.
- **Tests:**
  - Installer: a release whose updater predates hand-over is applied by this updater, and its prepared update is ready to publish. It fails without the fix.
  - The failed-checks test now includes colour codes; it fails without the stripping.
  - 32 installer tests and the workflow-copy unit test pass.
- **Still to verify:** the hand-over itself has only run against local releases. It first runs on GitHub with the first release that includes it.

## 1.0.0 — 1.0 Phase 2: ADR on core as an npm package

Branch `feature/1.0-phase2-core-package-adr`, stacked on the site registries branch.

- [ADR 0001](docs/adr/0001-core-as-an-npm-package.md) evaluates publishing core as `@designos/core`. Its status is Proposed, for the owner after 1.0.
- **Conclusion:** not for 1.0.
  - Payload reads one migration folder, so core migrations in a package would bring back the snapshot problem, or leave each site generating untested migrations for core.
  - Routes and the files that aren't code would still need a file updater, so sites would have two update mechanisms.
- **Next steps the ADR lists:**
  - keep new extension points in `src/site`;
  - narrow `customisationRoots` now that site code has a home (an owner decision for existing sites);
  - treat the registry types as a public API.
- The ADR is linked from docs/ARCHITECTURE.md.

## 1.0.0 — 1.0 Phase 2: a site's own sections, collections, layout and styles

Branch `feature/1.0-phase2-site-registries`, stacked on the core/site boundary branch.

- **Verified problem:** a site's bespoke section could only be added by editing Design OS's own files: the registry schema, composer config, renderer map and data loader. The same was true of collections, globals, the header and footer, and styles. Those are core files, so every update to them conflicted.
- **Now:**
  - **Sections.** `src/site/sections/schemas.ts` lists each section's stored shape with `defineSectionSchema`. This file is pure, so the CMS configuration and the CLI tools can load it. `src/site/sections/index.ts` adds fields, renderer and optional loader with `defineSection`. Site sections join the one registry:
    - stored and validated in compositions, including inside Columns and reusable blocks;
    - listed for AI tools, checked by the content check;
    - versioned with `migrate`, rendered on the site and in the composer, with their own composer fields.
  - **Safeguards on site sections.** `checkSiteSection` refuses a clashing or non-PascalCase type, the reserved props (`id`, `motion`, `_v`), defaults that don't fit, and a version above 1 without `migrate`.
  - **Loaders.** `load({ find, findGlobal, locale, editing })` reads through the `find` it is given: the shown release on the public site, the workspace in the composer. It runs only for sections on the page. A failing loader is logged, and the page still renders.
  - **Collections and globals.** `src/site/collections.ts` and `globals.ts` go through the same protection as Design OS's: approvals and locks, audit, ordering, AI bridge and content transfer. `release: true` freezes them into site releases.
  - **Layout and styles.** `src/site/layout.tsx` can replace the header and footer, or add `beforeMain` and `afterMain` regions. Design OS's own versions moved to `src/components/site/SiteFrame.tsx`. `src/site/styles.css` loads after the core styles.
  - **Shared helpers.** Prop helpers (`src/editor/registry/props.ts`, re-exported by `define.ts`) and composer field helpers (`fields.tsx`) are shared by core and site sections.
  - **Deferred:**
    - client islands (`client?`) wait for Phase 6;
    - site migrations stay in `src/migrations/` (see the boundary entry).
- **Tests:**
  - **Unit** (`tests/unit/site-sections.test.ts`, with a mocked Awards site section at version 2):
    - validation, catalog, metadata and versions;
    - upcasting a version 1 page;
    - rendering with loaded data;
    - composer fields and categories;
    - loaders running only for sections on the page, with a failing loader logged;
    - every `checkSiteSection` refusal.
  - **Registry** (`registry.test.ts`): now covers site sections in every site. It checks both site registries list the same types, versions and props, in the same order.
  - 156 unit tests and 31 installer tests pass. Typecheck and lint pass. The drift check reports no schema changes.
- **Verified in the running app** (a production build), with a temporary Awards collection, section, layout region and stylesheet that were then removed:
  - the collection shows in the admin's Content group, and records were created through the API;
  - the composer lists Awards, previews it with loaded records, and offers its record picker;
  - after a composer save and Preview → Live, the public page shows only the chosen award, with the site's border colour and the `afterMain` region, at 1280 and 390 px;
  - the release snapshot carries the `awards` records, and the content check accepts the stored section.

## 1.0.0 — 1.0 Phase 2: updates keep to the core/site boundary

Branch `feature/1.0-phase2-site-boundary`, stacked on the Dependabot branch.

- **Verified problems:**
  - `customisationRoots` was declared in `designos-release.json`, but nothing read it.
  - Updates treated every file alike. Design OS's own `IMPLEMENTATION_STATUS.md`, roadmap and history went to sites, so a site that kept its own status file conflicted on every release.
  - A core file a site deleted on purpose came back as a conflict whenever upstream changed it.
- **Now** (`scripts/update-boundary.mjs`, applied by the updater after planning):
  - **`src/site/`** is the site's own. Updates never change or delete anything there; they only create a registry file the site doesn't have yet.
  - **Product-only files** (`IMPLEMENTATION_STATUS.md`, `site-workspace.json`, `docs/ROADMAP_1.0.md`, `docs/history/`) never travel in updates or starter exports.
  - **`designos-overrides.json`** lists `owned` and `deleted` core files (or folders ending in `/`), each with a reason. Updates leave them as they are. The update PR lists upstream changes to them to compare by hand. A malformed file stops the update before any change.
  - **Customisation roots are enforced.** The update PR names every core file the site changed outside `customisationRoots`, `src/site/`, its declared overrides and the files the updater manages itself (package files, migrations, generated types and import map, `.github`). The PR says how to fix each one. `src/site` is now a listed root.
  - **Migrations stay in `src/migrations/`** (a deliberate deviation from `src/site/migrations/`). Payload diffs each new migration against the newest snapshot in its one migration folder. The H4 work already rebuilds the index and merges snapshots for site migrations there, so they don't conflict.
- **Tests:**
  - **Installer** (`installer/test/update-boundary.test.mjs`): a real update between local releases.
    - The site's `src/site` file is kept, and a missing registry file is created.
    - The site's status file is kept.
    - An owned file is kept, and a deleted one isn't brought back; both are listed in the PR.
    - A core file updates, with no conflicts.
    - Only the undeclared change is reported, not the one inside a root.
    - It fails with the boundary disabled.
  - Malformed overrides are refused, and folder overrides, `.claude` roots and managed files are exempt.
  - 31 installer and 150 unit tests pass.
  - A starter export has no roadmap or history, and its installation record doesn't hash the generated status file.

## 1.0.0 — 1.0 Phase 0 follow-up: Dependabot, and `.github` files that never block updates

Branch `feature/1.0-phase0-dependabot`, stacked on the version-source branch.

- **Phase 0 re-verified (2026-12-16):** each item was checked against the code, and the roadmap is ticked.
  - `npm audit --omit=dev` has no high or critical advisories; 6 moderate remain in development tooling.
  - Next 16.5.1, Payload 3.96.0, Puck 0.24.3, React 19.3.1, sharp 0.35.6, undici 6.29.2, zod 4.6.7.
  - `jose` is declared, and the Blob storage package is removed.
  - Every action is pinned to a SHA.
  - CI has the Node 22, Windows, audit-gate, pinned wait-on, mobile and retry jobs (green on #4).
  - The one gap was Dependabot or Renovate.
- **Dependabot** (`.github/dependabot.yml`): weekly grouped version updates for npm (root and installer) and for GitHub Actions, in the Design OS repository only.
- **Verified problem found on the way:** a release adding any `.github` file outside `workflows/` would have broken every site's update.
  - Deploy Button sites compare against the raw release tree, so the file went into the update.
  - `publish-update.mjs` refuses any change under `.github/`.
  - **Now:** the updater treats all of `.github/` like workflows. A site only hears about files it already has, listed for a person to copy. Starter exports leave `dependabot.yml` out.
- **Tests:**
  - A new installer test: a release adding `.github/dependabot.yml` still updates a site that lacks it. It fails on the previous code.
  - 29 installer tests pass.
  - An exported starter has no `dependabot.yml`, and its versions agree.

## 1.0.0 — 1.0 Phase 2: one version source, and release notes that flag migrations

Branch `feature/1.0-phase2-version-source`, stacked on the section-versions branch.

- **Verified problem:** the version was written by hand in six places: `package.json`, the lock file, `designos-release.json`, `installer/package.json`, and `installer/release.json` (version and tag), plus the installer link in `docs/NEW_SITE.md`. Nothing checked they agreed, and release notes were written by hand with nothing pointing out migrations.
- **Now:**
  - **`scripts/version.mjs`:** `package.json` is the source. `npm run version:set -- x.y.z` writes every other copy, keeping each file's line endings. `npm run version:check` and the unit test `tests/unit/version.test.ts` (part of every `npm test`, sites included) report any copy that disagrees.
  - **`scripts/release-notes.mjs`:** `npm run release:notes [-- <from> <to>]` drafts notes from git. It lists every migration added, each marked as adding or as removing or changing data. It uses the migration's declared reason, or the classifier's finding. Destructive ones get a warning with the `DESIGNOS_CONFIRM_DESTRUCTIVE` value. It notes release-format changes, the install command and the commit list.
  - The steps are in OPERATIONS.md, "Preparing a Design OS release".
- **Tests:**
  - **Unit (4):**
    - this checkout agrees;
    - a changed installer tag is reported;
    - `version:set` updates every copy and refuses a non-version;
    - release notes on a temporary git repository flag an additive and a declared-destructive migration, and say "None" when nothing is added.
  - **On real tags:**
    - `v0.4.2..v0.5.0` flags `remove_numeric_order` as dropping a column (from SQL; it wasn't annotated then);
    - `v0.4.2..HEAD` uses its declared reason;
    - `v0.8.1..HEAD` lists the 13 additive 1.0 migrations.

## 1.0.0 — 1.0 Phase 2: section versions, and pages and releases that never go blank

Branch `feature/1.0-phase2-section-versions`, stacked on the test-update-prs branch.

- **Verified problem:**
  - The public page renderer parsed the whole composition at once. One section that didn't fit its rules (after a section change, or written outside the composer) hid every section on the page. Reusable blocks and the site audit worked the same way.
  - A release whose `formatVersion` wasn't 1 threw in `src/lib/site.ts`, so every public page errored.
  - Changing a section's props needed a database data migration over pages, versions and releases. Releases are frozen, so it couldn't be done safely.
- **Now:**
  - **Section versions** (`src/editor/registry/versions.ts`). Every section has a `version` (all 1 today) and, once past 1, `migrate(props, from)`. `upcastComposition` brings older sections up to date on read: the composer and its diagnosis and repairs, page and block rendering from the workspace and from releases, quality and site audits, `npm run sections -- validate` (the AI bridge's `validate_composition`) and `npm run check:content`. `prepareForSave` (composer save route and a `beforeValidate` hook on page and block compositions) stores the current shape and stamps `props._v`. Unstamped sections count as version 1 unless they already fit the current rules. `_v` is optional in every schema and left out of the AI section catalog.
  - **Pages never go blank.** `readComposition` (`diagnose.ts`) keeps every section that fits its rules, including the valid ones inside a Columns section. It drops the rest (unknown type, invalid settings, repeated ID, nesting, more than 60) and reports them. Pages and reusable blocks log `[designos] pages #<id>: skipped …` and show everything else.
  - **Releases.** New releases record `designosVersion` (from `designos-release.json`, which also supplies `releaseFormat`). Migration `20261216_081709_release_designos_version` adds a nullable column, so it's expand-only. `readReleaseSnapshot` (`src/lib/release-format.ts`):
    - upcasts older formats step by step (`releaseUpcasters`; none yet);
    - reads a newer format with the same shape, with a log line;
    - returns nothing (with a log line) for one it can't read. The site then shows its "Coming soon" page instead of an error.

    The content check reports only releases it can't read.

- **Tests:**
  - **Unit** (`tests/unit/section-versions.test.ts`, 10):
    - upcasting, including inside Columns;
    - current-shape sections without a version;
    - stamping on save;
    - a failing upcaster leaves the section as saved;
    - skipping and reporting bad sections, including in Columns and blocks;
    - release formats: current, newer, upcast, unreadable, failing upcaster.
  - The release test asserts `formatVersion` and `designosVersion` on a captured release.
  - **In the running app** (production build, seeded disposable database, desktop and mobile):
    - With two bad sections added to the live release, `/section-library` shows the other 9 sections and logs both.
    - A format-2 release renders all 10.
    - An unreadable release (format 7, garbage snapshot) returns 200 with "Coming soon".
    - After restoring the release, all 10 show.
  - 45 Playwright tests, every database suite and the content check pass; the drift check finds no schema changes.

## 1.0.0 — 1.0 Phase 2: update pull requests are tested

Branch `feature/1.0-phase2-test-update-prs`, stacked on the snapshot-merge branch.

- **Verified problem:** update PRs are pushed with the Actions token, so GitHub never runs the site's CI on them, and nothing checked that a site's stored content still fitted the new sections. A GitHub App token would need the owner to create an App, so the checks run inside the update and in the code Preview instead.
- **Now:**
  - **In the update job.** With `--prepare` (the workflow) and `--pr`, the updater records the update first (the patch or commit), then runs `npm ci --ignore-scripts`, `npm run typecheck` and `npm test` on the updated code. They run offline, with an unreachable database address, and stop at the first failure. Results go at the end of the PR body, with the last lines of any failure and a link to the run. A failure adds "(needs review)" to the title. Files the checks leave behind are never part of the update.
  - **`scripts/check-content.ts`** (`npm run check:content`, read-only) parses with `diagnoseComposition`:
    - every page and reusable block composition (latest drafts, every enabled language);
    - the current Live and Preview releases (format version, and each language's pages and blocks).

    It lists each problem and exits 1.

  - **Where it runs.** Code-preview builds run it after migrating their Neon branch, which is a copy of production, so an update whose sections don't fit the site's content fails its Preview, visibly on the PR. CI runs it on the seeded content.

- **Tests:**
  - **End to end:**
    - the PR body carries the check results;
    - a failing type check gives "(needs review)", its output, and skipped later checks;
    - the checks run after the update commit, and their leftovers aren't committed.
  - **On a site exported from v0.8.1:** the real checks pass offline (51 s). With a type error added, "Types check" fails with the TS error and unit tests are skipped.
  - **Content check on a disposable seeded database:** 12 compositions pass. A draft with a wrong field type, a Preview release with an unknown setting, and a Live release in an unknown format are each reported, with exit 1.
  - **Real `scripts/vercel-build.mjs` as a preview** on that database: built, migrated, then failed with the two release problems. After repair the check passes.
- **Deviation from the roadmap:** the content check's result shows as the Preview deployment's status and log on the PR, not in the PR body. The build has no token to edit the PR, and the check needs the production copy that only the Preview has.

## 1.0.0 — 1.0 Phase 2: schema snapshots and generated files merge correctly (H4)

Branch `feature/1.0-phase2-snapshot-merge`, stacked on the right-updater branch.

- **Verified problems:**
  - The updater merged a release's new snapshot onto the site's newest one, but left the site's own snapshots that sort after the release's unchanged. `migrate:create` diffs against the newest snapshot by name, so the site's next generated migration would recreate the release's tables and columns.
  - `src/payload-types.ts` and `src/app/(payload)/admin/importMap.js` went through the three-way text merge when both sides changed, which can produce wrong or broken code.
- **Now:**
  - **Snapshots.** `mergeSnapshots(base, site, release)` merges release snapshots in order onto the site's newest. It also applies the release's change (base → last release snapshot) to every site snapshot that sorts after the first release snapshot; those keep their own `id` and `prevId`.
  - **Generated files.** These two files take the release's version, then are regenerated from the site's code once the update is in place: `npm ci --ignore-scripts`, `generate:types` and `generate:importmap`. This uses a placeholder, unreachable database address and a throwaway secret, so no database is ever touched. If that fails, the site's version is kept and the release's is saved as a `.designos-upstream` copy, which blocks deploys (see above).
- **Tests:**
  - **Unit:** the late site snapshot gets the release's columns and enums and keeps its ids.
  - **End to end:** a real `upgrade()` keeps a site's later snapshot current. A generated-file conflict is regenerated over the release's version. A failed regeneration becomes a pending conflict, with the site's file kept.

    Mutation check: disabling the late-snapshot step fails both the unit and the end-to-end test.

  - **Real regeneration** on a site exported from v0.8.1 (48 s):
    - unchanged output for an unchanged site;
    - after adding an `awards` collection, the regenerated types include it. The import map only changed order.

## 1.0.0 — 1.0 Phase 2: sites run the release's own updater, checked, without write access

Branch `feature/1.0-phase2-right-updater`, stacked on the pending-conflicts branch.

- **Verified problems:**
  - The updates workflow ran the site's own old `scripts/upgrade.mjs`, with `contents: write`, in one job.
  - Releases were cloned by tag with no check.
  - Version lookups were anonymous.
  - Nothing refused a downgrade or an unknown `hashAlgorithm`.
  - A PR that couldn't be opened only logged a line, and the next run then said "already exists, nothing to do" for ever.
  - Older update PRs stayed open.
  - Workflow concurrency already existed (`designos-update`, not cancelled).
- **Now:**
  - **Release checks.** `githubReleaseCommit` asks GitHub, with the workflow token when present, for the tag's commit and requires it to be on main (compare `identical` or `ahead`). Every clone used must match that commit.
  - **The release's own updater.** After the checks, the site's updater runs the release's `scripts/upgrade.mjs` from that checked download, with the same flags. It passes `DESIGNOS_UPDATE_DELEGATED` and its temp folder so the clones are reused.
  - **Refusals.** Downgrades are refused. An installer manifest whose hash isn't `sha256-lf-text-v1`, or whose version disagrees with `designos-release.json`, stops the update.
  - **New `--prepare <folder>` mode.** It writes `update.patch` and `pr.json` and pushes nothing.
  - **`scripts/publish-update.mjs`.** It applies the patch to `designos/update-<tag>` and refuses any change under `.github/`. It then commits and pushes. If the branch already exists, it only makes sure the PR is open. It fails loudly with the GitHub setting to change when a PR can't be opened, and closes older open update PRs with a link to the new one. `--pr` uses the same code.
  - **`designos-update.yml`.** The workflow has `permissions: {}`. A `prepare` job (`contents: read`) uploads an artifact; a `publish` job (`contents: write`, `pull-requests: write`) runs only the site's own publisher. Artifact actions are pinned by SHA.
- **Tests:**
  - **End to end** (`installer/test/update-workflow.test.mjs`, local git releases):
    - prepare then publish from a fresh clone: branch contents, PR opened, only the older update PR closed;
    - an unopenable PR fails with the settings hint, and a rerun opens it without re-pushing;
    - refusals: a downgrade, an `md5` manifest, and a release whose download doesn't match its commit (tree untouched);
    - delegation runs the release's updater from `source-<tag>` with the same arguments.

    Mutation checks, each caught: disabling the commit match, and disabling delegation.

  - **Unit tests:** version order, including pre-releases, and which PRs count as superseded.
  - **Against real GitHub:** `githubReleaseCommit('v0.8.1')` returns the tag's commit, and an unmerged branch is refused.
  - **Real rehearsal:** a site exported from v0.8.0, planned to v0.8.1 by the new updater. It checked both releases, handed over to v0.8.1's updater, and planned 15 changes with no conflicts.

- **Not verified yet:** the two-job workflow hasn't run on a real site's GitHub, which needs a site repository and the owner's go-ahead. Existing sites receive the new workflow as a file to copy by hand, as for any workflow change.

## 1.0.0 — 1.0 Phase 2: unmerged update changes block deploys and are never lost

Branch `feature/1.0-phase2-pending-conflicts`, stacked on the safe-migrations branch.

- **Verified problem:** after an update PR with conflicts, `scripts/upgrade.mjs` recorded the new release's hashes as the site's baseline. If the PR was merged with the `.designos-upstream` copies unmerged, the next update saw the change as already applied, and the upstream change (perhaps a security fix) was lost for good. Nothing stopped such a site from deploying.
- **Now** (`scripts/update-conflicts.mjs`):
  - The updater records each unmerged change in `designos-conflicts.json`: path, release, old baseline, upstream hash. Workflow files that must be copied by hand are recorded the same way.
  - The next update keeps the old baseline for anything still unmerged, so it offers the change again (no auto-merge against the wrong base). Anything merged since (copy deleted, or workflow matching the release) takes the release's baseline.
  - A release that deletes a site-changed file leaves an empty copy for review.
  - Production builds stop while any `*.designos-upstream` file exists. `npm test` fails too, so every site's existing CI catches it with no workflow change. `npm run check:conflicts` lists them.
  - The update PR says the live site won't update until the changes are merged.
- **Tests:**
  - **Unit:** the repository has no copies (the guard that runs in every site); detection skips `node_modules` and `.next`; settling rules.
  - **End to end** (`installer/test/update-conflicts.test.mjs`): real `upgrade()` runs through local git releases v1 → v2 → v3.
    - A conflict left unmerged is offered again by the next update, with its original baseline.
    - A conflict merged by hand gives a clean next update and removes the manifest.
    - Reverting the fix makes the second update plan nothing for the file, which is exactly the old loss.
  - **Simulated production build:** with a copy present it exits 1 before building.

## 1.0.0 — 1.0 Phase 2: production migrations that can't break a site

Branch `feature/1.0-phase2-safe-migrations`, stacked on the AI alt-text branch. Owner decisions of 2026-12-16: Neon branch backups, stop the deploy if the backup fails, and hold destructive migrations until confirmed.

- **Verified problems:** `scripts/vercel-build.mjs` migrated before building, with no backup and no lock. A build that failed after migrating left the old code on the new schema. Nothing stopped a migration from dropping or renaming what the live code reads.
- **Now:**
  - **Build first, then migrate.** A failed build never touches the database, and new code goes live only once both steps succeed. Checked: `next build` needs no database.
  - **Lock.** Migrations run under a Postgres advisory lock (`scripts/migration-lock.mjs`). A second deployment waits, and gives up clearly after 15 minutes.
  - **Expand-only.** `src/lib/migration-safety.mjs` flags drops, renames, type changes, newly required columns without defaults, and row deletions. `npm run test:migrations` (now in both CI jobs) fails for any migration that does this without `export const destructive = { reason }`. The two pre-1.0 destructive migrations are annotated.
  - **Production checks** (`scripts/production-migrations.mjs`), only when a site's existing database has migrations to apply:
    - pending destructive migrations stop the deploy until `DESIGNOS_CONFIRM_DESTRUCTIVE` names them;
    - then the database is branched in Neon as `designos-before-<commit>-<time>`, using `NEON_API_KEY` and `NEON_PROJECT_ID`; the last 5 are kept, without compute;
    - if the settings are missing or the backup fails, the deploy stops with instructions, and `DESIGNOS_SKIP_BACKUP=<commit>` skips the backup once;
    - a new site's empty database needs neither check.
  - **Update PRs** explain the backup settings, and warn with the exact confirmation for each destructive migration in the update.
- **Tests:**
  - **Unit** (`migration-safety.test.ts`, `production-migrations.test.ts`):
    - classifier rules, including what stays allowed;
    - Neon calls against a fake API: endpoint lookup, branch from the database's own branch, pruning to 5, and errors without the key;
    - every gate path.
  - **`test:migrations`:**
    - every repository migration passes;
    - lock waiting, timeout and release on failure;
    - pending-migration detection on a real database.

    A mutation that disables the lock fails it.

  - **The real build script in simulated production:**
    - a new empty database migrates fully;
    - an existing site with a pending migration and no Neon settings stops before migrating;
    - a pending destructive migration is held, with the database unchanged.

    This run caught that a new site's first deploy would have been held.

- **Follow-up:** the installer does not ask for a Neon API key yet. Owners add it as the update PR and build log explain.

## 1.0.0 — 1.0 Phase 1: AI image descriptions stay drafts until a person confirms them

Branch `feature/1.0-phase1-ai-alt-text`, stacked on the AI-undo branch.

- **Verified bug:** `src/cms/hooks/media.ts` marked any changed description `manual` unless a server context flag was set. Descriptions written through the AI connection, on upload or update, were therefore recorded as a person's. The hook also accepted whatever `altSource` a client sent, so an AI account could send `manual`.
- **Now:**
  - **Sources.** `altSource` is decided by the hook:
    - AI accounts' descriptions are `ai-draft`, and AI accounts can never make them `manual`;
    - a person's own description is `manual`;
    - an empty description is `needs-review`;
    - imports keep their exported source.
  - **Confirming.** A person confirms an `ai-draft` as it is with **Confirm description** on the image screen (a note says AI wrote it).
  - **Labels.** The read-only field is labelled **Description source**, with readable options such as **Written by AI: check it**.
- **Tests:**
  - **`test:ai-live`:**
    - an AI upload's description is `ai-draft`;
    - the AI cannot send `manual`;
    - a person confirms one;
    - a new AI description needs checking again;
    - a person's edit is `manual`;
    - an empty description cannot be confirmed.
  - **E2E (`alt-text.spec.ts`):** the note and **Confirm description** on an AI-written image save it as confirmed.
- **Verified locally:**
  - typecheck and lint;
  - 124 unit tests;
  - all database suites;
  - no schema drift (labels only);
  - production build;
  - the full Playwright suite on a fresh database.

## 1.0.0 — 1.0 Phase 1: undoing AI additions never deletes later work or used records

Branch `feature/1.0-phase1-ai-undo`, stacked on the stale-composer branch.

- **Verified bug:** `undoAIChange` deleted any AI-added record or image outright. That included records a person had edited since, and images still shown by pages, which would then point at nothing.
- **Now:**
  - **Save times.** Each logged AI write records the `updatedAt` it produced.
  - **Edited since.** Undoing an addition is refused ("…has been changed since the AI added it…") when the record was saved after the AI's last write to it. The AI's own later edits don't count. Older log entries compare `updatedAt` with `createdAt`.
  - **Still used.** Undo is also refused while anything uses the record ("…is still used (Page → Composition)…"). `allUses` scans content records and settings in each enabled language, using the default-language title for names; saved releases are excluded because they keep their own copies.
  - **Already gone.** A record that was already deleted is just marked undone.
- **Tests:**
  - **`test:ai-live`** adds:
    - an AI addition the AI edited again can still be undone;
    - one a person renamed is refused and kept;
    - an AI-uploaded image used only in a page's French sections is refused and kept, then removed once unused.

    Mutations disabling either guard fail it.

  - **E2E (`ai-live.spec.ts`):** after a person renames an AI-added client, Undo on Overview shows the refusal and the client remains.

- **Verified locally:**
  - typecheck and lint;
  - unit tests;
  - all database suites;
  - production build;
  - the full Playwright suite on a fresh database.

## 1.0.0 — 1.0 Phase 1: stale composer saves keep everyone's work

Branch `feature/1.0-phase1-stale-composer`, stacked on the composition-repair branch.

- **Verified bugs:**
  1. A composer save after someone else's returned "This changed in another window. Reload before saving." Reloading lost the person's changes.
  2. There was no copy of unsaved changes.
  3. Page settings opened before a composer save sent back the older sections and approvals. Reproduced in the browser: the save was refused as "Only the approval controls can change field locks.", and without that guard the older sections would have been written back.
- **Now:**
  - **Conflicts.** The 409 carries the newer version. The composer keeps the person's changes on screen and offers **Keep mine (replace theirs)** (saves against the newer version) or **Load theirs (discard mine)**. A newer version that needs repair opens the repair screen.
  - **Browser backup.** Unsaved changes are kept in `localStorage`, one copy per record and language, with the version they were based on. Reopening offers **Restore my changes** / **Discard them**. Restored changes still check for a newer version before saving. The copy is removed on save or discard and ignored after a week.
  - **Record forms.** A REST save from a form opened at an older version keeps the latest draft's sections and approvals (`keepWhatTheFormCannotEdit`). Everything the form edits is still saved. Other writers and version restores are unaffected.
- **Tests:**
  - **Unit (`stale-edits.test.ts`):**
    - the stale-form rule, including no change for an up-to-date form, in-process writes, restores and saves without a version;
    - backup keys, expiry and clearing;
    - comparison ignoring key order and Puck's empty zones.

    A mutation that disables the rule fails it.

  - **E2E (`stale-composer.spec.ts`):**
    - Page settings saved after a composer save keep the new sections. The test fails on the old code.
    - Keep mine replaces the newer save.
    - The backup survives a reload and is restored; its save raises the conflict again, and Load theirs replaces it.
    - A normal save afterwards leaves no backup behind.

- **Verified locally:**
  - typecheck and lint;
  - 124 unit tests;
  - all database suites;
  - production build;
  - the full Playwright suite on a fresh database.

## 1.0.0 — 1.0 Phase 1: invalid compositions are repaired, never opened empty

Branch `feature/1.0-phase1-composition-repair`, stacked on the composer-links branch.

- **Verified bug:** `src/app/(composer)/editor/[id]/page.tsx` opened any composition that failed validation as `emptyComposition`, so pressing Save replaced the page's sections with nothing. That includes a page where only one section broke after an update, import or restored version.
- **Now:**
  - **Opening.** The composer opens only a valid composition, or an empty one when nothing is stored. An invalid one shows a repair screen instead.
  - **The repair screen** names each failing section ("Section 2 of 3: Introduction “Our approach”") with its problems ("style: Invalid option…", "Unknown setting: colour", "Unknown section type “Carousel”").
    - **Repair** resets only the invalid settings to the type's starting values, including inside Columns, when that makes the section valid.
    - **Remove this section** takes out just that one.
    - **Repair the structure** handles whole-page problems without touching sections.
    - **In a reusable block,** a nested block can only be removed.
  - **Saving.** Changes apply to a working copy, listed with **Undo my changes**, and are saved as a draft, through the stale-checked endpoint, only once everything is valid. The composer then opens.
  - **The record screen** says "N sections need repair" instead of "No valid sections yet".
- **Tests:**
  - **Unit (`composition-diagnosis.test.ts`):**
    - empty versus invalid;
    - failing sections are named, with repairable or not;
    - repair changes only the invalid setting and never the stored value;
    - unknown settings and sections inside Columns are repaired;
    - structure repair keeps every section;
    - a nested reusable block can only be removed.
  - **E2E (`composition-repair.spec.ts`):** a page is broken in the database as an old version would be. Then:
    - the record screen and the composer show the repair screen, not an empty composer;
    - the unknown section offers only removal;
    - after Repair and Remove, Save opens the composer, and the stored sections are the untouched one plus the repaired one.
- **Verified locally:**
  - typecheck and lint;
  - 120 unit tests;
  - production build;
  - the full Playwright suite on a fresh database;
  - a screenshot of the repair screen.

## 1.0.0 — 1.0 Phase 1: composer links open the right record

Branch `feature/1.0-phase1-composer-links`, stacked on the enquiry-retention branch.

- **Verified bug:** the "Open page composer" link on a reusable block's screen went to `/editor/<id>` with no collection. The composer treats that as a page, so it opened (and could save over) the page with the same ID. It also ignored the language being edited.
- **Fix:**
  - blocks link to `/editor/<id>?collection=blocks&locale=<language>` and pages to `/editor/<id>?locale=<language>`;
  - the link says "Open block composer" on blocks.
- **Test (E2E `composer-links.spec.ts`):**
  - the demo block's link names the block collection and language, and opens that block (its title, and "Block settings");
  - a page's link carries the language.

  The test fails on the old link.

- **Verified locally:**
  - typecheck and lint;
  - production build;
  - the full Playwright suite on a fresh database.

## 1.0.0 — 1.0 Phase 1: enquiry retention and deletion

Branch `feature/1.0-phase1-enquiry-retention`, stacked on the AI-key-expiry branch.

- **Before:**
  - enquiries were kept for ever unless someone deleted them one by one;
  - only administrators could delete them;
  - nothing helped with a person's request to delete their data.
- **Now** (the owner's decisions of 2026-12-15):
  - **Period.** Enquiries are removed after the period in **Site Settings → Enquiries**: 12 months by default, or 3, 6, 24, 36 months, or until deleted. Only administrators can change it, never editors or AI accounts.
  - **When.** Removal happens when an enquiry arrives and when staff open Overview, at most hourly. Each removal is in the audit log without contents or addresses.
  - **Existing sites** switch to 12 months too, but nothing is removed until 30 days after the update. Overview tells administrators how many enquiries will go and on what date, with a link to choose a period.
  - **Deletion on request.** **Delete a person's enquiries** above the list lets staff find every enquiry from an address, then delete them all after seeing the number. It matches the email field in any case, or a whole answer, never a longer address. The audit log records how many, not the address.
  - **Editors** can now delete enquiries too.
- **Migration:**
  - adds the retention setting (default 12 months) and the notice date to Site Settings (and its versions);
  - an existing site's notice date is 30 days after the update;
  - no enquiry is touched by the migration.
- **Tests:**
  - **Unit:** the cut-off for each period; "keep" and unknown values keep everything.
  - **`test:security` section 20 (real database):**
    - "keep" removes nothing, and nothing goes during the notice, which Overview counts;
    - after the notice, 12 months removes the 13-month-old enquiry and keeps the 11-month-old one, and 6 months removes it at once;
    - the removal is audited without addresses;
    - editors and AI accounts cannot change the period, and nobody can set the notice date;
    - deletion on request: refused when not signed in or as an AI account; a bad address gets 400; the count comes first and finding deletes nothing;
    - both matching enquiries are deleted (any case, and as an answer), and `jim` + the address is kept;
    - the audit entry names no address, and an editor can do it;
    - an AI account cannot delete a single enquiry and an editor can.

    With the notice guard removed, the section fails.

  - **E2E (`enquiries.spec.ts`):** a visitor's enquiry is found from the list panel ("No enquiries use that address" for another address), found again without deleting, then deleted.

- **Verified locally:**
  - lint and typecheck;
  - unit tests;
  - every database suite on a fresh database;
  - no schema drift;
  - production build;
  - the full Playwright suite on a fresh database;
  - screenshots of the Overview notice and the list panel.

## 1.0.0 — 1.0 Phase 1: AI connection key expiry

Branch `feature/1.0-phase1-ai-key-expiry`, stacked on the security-alerts branch.

- **Before:** an approved AI connection key worked until someone disconnected it.
- **Now** (the owner's decision of 2026-12-15):
  - **Lifetime.** The key lasts 90 days from approval or renewal. Expired keys, and keys without a date, sign in nobody.
  - **Reminders** start 14 days before:
    - Overview → AI editing shows "stops working in N days", with **Renew for 90 days** for administrators ("ask an administrator" for editors);
    - every administrator is emailed once, the next time the AI uses the key;
    - the AI tool's status carries a `warning` to pass on.
  - **Renewal** is one click, also after expiry. The same key keeps working, and the renewal is in the audit log.
  - **When expired,** the panel says "Expired". The AI tool's error says the key may have expired and an administrator can renew it.
  - **The date** is set only by the server: not through the API, not by an administrator's edit.
- **Migration:**
  - adds `ai_key_expires_at` and `ai_key_reminded` to `users`, and an audit-log action;
  - gives a key that works today 90 days, so connected sites keep working after the update.
- **Tests:**
  - **Unit:** 90 days; renewal asked from 14 days; expiry on the date; no date means expired.
  - **`test:security` section 19 (real database):**
    - a key without a date is refused, and the migration step makes it work for about 90 days;
    - an administrator cannot change the date through the API;
    - 10 days before: renewal asked, and exactly one reminder email over two uses;
    - an expired key is refused;
    - renewal makes the same key work for 90 days and resets the reminder;
    - disconnecting stops the key and leaves nothing to renew.

    With the guard's expiry check removed, the section fails.

  - **`test:ai-live`:** an approved key lasts 90 days.
  - **E2E (`ai-live.spec.ts`):**
    - the panel shows the expiry date;
    - 10 days before, it asks for renewal and the AI tool's status warns;
    - an expired key is refused with the renewal hint, and the panel says "Expired";
    - **Renew for 90 days** makes the same key work again, with no warning.

- **Verified locally:**
  - lint and typecheck;
  - unit tests;
  - every database suite on a fresh database;
  - no schema drift;
  - production build;
  - the full Playwright suite on a fresh database.

## 1.0.0 — 1.0 Phase 1: security alerts

Branch `feature/1.0-phase1-security-alerts`, stacked on the sessions branch.

- **Before:** AI connections emailed every administrator, but only when email was set up. New administrators were not announced, and AI connection changes were not in the audit log.
- **Now:**
  - **New administrators.** Someone created as, or promoted to, administrator is a security alert, except the site's first administrator. Every administrator, the new one included, is emailed who did it, with a link to the account.
  - **AI connections.** A new AI connection is a security alert too, with the same email as before.
  - **Overview.** Alerts are marked in the audit log and shown to administrators (not editors) on Overview for 14 days, under "Check these changes were expected". Sites without email still see them there.
  - **Audit log.** It also records refused AI connection requests, disconnections, and AI edits being allowed or turned off.
- **Migration:** adds four audit-log action values and an `alert` column (indexed) to `audit_log`. Nothing existing changes.
- **Tests:**
  - **`test:security` section 18:**
    - a promotion emails every administrator once, the new one included, naming who did it, and is recorded once as an alert that appears on Overview;
    - a new editor, a rename and a demotion are not alerts;
    - an administrator created by the server is an alert;
    - after 14 days it leaves Overview.
  - **`test:ai-live`:** the approval is an audit-log alert shown on Overview, and the refused request is recorded.
  - **E2E (`security-alerts.spec.ts`):** an administrator's Overview lists a new administrator (not a new editor) and links to the alerts in the audit log; an editor's Overview has no alerts.
- **Verified locally:**
  - lint and typecheck;
  - unit tests;
  - every database suite on a fresh database;
  - no schema drift;
  - production build;
  - the full Playwright suite on a fresh database;
  - a screenshot of Overview.

## 1.0.0 — 1.0 Phase 1: signed-in sessions

Branch `feature/1.0-phase1-sessions`, stacked on the audit-log branch.

- **Before:**
  - nobody could see where an account was signed in;
  - nobody could end one session without resetting two-step sign-in;
  - the admin's own logout ended only the current browser.
- **Now:**
  - **The list.** The account screen lists every signed-in session: the device ("Edge on Windows", "Safari on iPhone", "A script or app"), when and how it signed in (password, Google or setup), and the network address on hosted sites.
  - **Signing out.** Each session can be signed out, or all but this one, or all of them. Signing yourself out here also clears this browser's cookies.
  - **Administrators** see and sign out anyone's sessions on that person's account. AI accounts have no sessions here.
  - **Effect.** Signing out deletes Payload's session row, so the token stops working at once.
  - **Audit.** Each sign-out is recorded in the audit log.
- **Migration:**
  - adds the `session_details` table (closed to the API);
  - adds two audit-log action values;
  - adds a column on Payload's locked-documents relations table.

  Nothing existing changes. Sessions from before the update show as "Unknown device".

- **Tests:**
  - **Unit:** device names; reading the session ID from a token.
  - **`test:security` section 17 (real database):**
    - three sign-ins are listed newest first, named, with this device marked;
    - another editor can neither list nor end someone's sessions, and nobody can list an AI account's;
    - ending one session removes it and its details at once;
    - an ended session cannot be ended twice;
    - "everywhere else" keeps only this one;
    - an administrator ends the rest;
    - ending your own current session clears the cookie;
    - every sign-out is in the audit log.
  - **E2E (`sessions.spec.ts`):**
    - an editor signed in by a script and in a browser sees both;
    - "Sign out everywhere else" stops the script's session at once;
    - an administrator signs the editor out everywhere from their account, and the browser is sent to sign-in;
    - both are in the audit log.
- **Verified locally:**
  - lint and typecheck;
  - unit tests;
  - every database suite on a fresh database;
  - no schema drift;
  - production build;
  - the full Playwright suite on a fresh database;
  - a screenshot of the panel.

## 1.0.0 — 1.0 Phase 1: audit log

Branch `feature/1.0-phase1-audit-log`, stacked on the breached-password branch.

- **Before:** nothing recorded who signed in, published, approved, changed roles, imported or deleted, apart from "changed by" on the current release.
- **Now:** **Administration → Audit log** holds one entry per security-relevant action, with who, when and (on hosted sites) from which network address:
  - **Sign-ins.** Password sign-ins, refused sign-ins (with the address tried), two-step codes entered or refused, setup, new recovery codes, Google sign-ins and refused Google accounts.
  - **Accounts.** Creation, role changes, password changes and email-link resets, two-step resets.
  - **Publishing.** Saving a Preview, publishing, unpublishing.
  - **Sign-offs.** Approvals, locks and their removal (the controls, not the automatic stamp an edit adds), "claims checked" ticks and fact verification or rejection.
  - **Imports and deletions.** Each import's start and end (planning alone records nothing), demo-content removal, and every record a person or AI connection deletes.
  - **Protected.** Administrators read it; editors and AI accounts cannot. Nobody can create, change or delete entries through the API or the admin. An entry made inside a change that fails is rolled back with it.
  - **Retention.** 12 months (the period the owner chose for enquiries), pruned automatically.
  - **Privacy.** Summaries never hold secrets or enquiry contents; enquiries are named by number. Addresses are recorded only when the hosting platform vouches for them.
  - **Content transfer** never moves the log between sites. Imports gained `begin` and `end` steps for it, which change nothing.
- **Migration:** adds the `audit_log` table (and its enum) and a column on Payload's locked-documents relations table. Nothing existing changes.
- **Tests:**
  - **`test:security` section 16 (real database):**
    - only administrators read the log;
    - nobody creates, changes or deletes entries through the API;
    - account creation, role and password changes, and sign-ins are recorded with who and the network address;
    - deletions by a person are recorded with the title, and deletions by the server are not;
    - "claims checked" and fact verification are recorded;
    - saving a Preview is recorded, and a refused publication leaves nothing;
    - an entry in a rolled-back transaction is not kept;
    - only entries older than 12 months are pruned.

    With read access opened to everyone, the section fails.

  - **`test:transfer`:** an import records exactly a start and an end entry.
  - **E2E (`audit-log.spec.ts`):**
    - the administrator's own sign-in and second step are recorded;
    - a refused API sign-in is recorded;
    - removing an approval, approving, locking and unlocking a field are each recorded;
    - deleting a page and creating an account are recorded;
    - an editor gets 403;
    - forging an entry gets 403;
    - the admin screen lists entries with no way to add one.

- **Verified locally:**
  - lint and typecheck;
  - unit tests;
  - every database suite on a fresh database;
  - production build;
  - the full Playwright suite on a fresh database;
  - screenshots of the list and entry screens.

## 1.0.0 — 1.0 Phase 1: breached-password check

Branch `feature/1.0-phase1-breached-passwords`, stacked on the two-step sign-in branch. The owner decided on 2026-12-15: use Have I Been Pwned's range API; if it cannot be reached, allow the password and log it.

- **Before:** any password of 12 or more characters was accepted, including ones on every attacker's list.
- **Now:**
  - **Refused with the reason.** A new password found in known breaches is refused wherever a person sets one: account creation, password change and reset (API and admin), `/setup` and `BOOTSTRAP_PASSWORD`. The admin and `/setup` show why.
  - **Privacy.** Only the first five characters of the SHA-1 hash are sent, with padding asked for. The password never leaves the server.
  - **Never a lock-out.** If the service fails or takes over 4 seconds, the password is allowed and a warning is logged.
  - **Scripts** creating accounts through the local API are not checked unless they opt in.
  - **A breached `BOOTSTRAP_PASSWORD`** creates no account, and the log says why.
- **Migration:** none.
- **Tests:**
  - **Unit:** the hash, reading counts (decoys ignored), that only the prefix is sent with padding, and that an unreachable or failing service answers "unknown".
  - **`test:security` section 15 (real database, a fake range server):** a breached password is refused through the API with the message; only the prefix is sent; other passwords pass; local scripts are not checked; the `/setup` path is; a service that is down allows the password. With the refusal switched off, the section fails.
  - **E2E (`security.spec.ts`), against the real service** (skipped if unreachable): creating an account with a breached password gets 400; a person changing their own password to a breached one in the admin sees the reason, and the old password still works.
- **Verified locally:**
  - lint and typecheck;
  - 108 unit tests;
  - every database suite on a fresh database;
  - production build;
  - the full Playwright suite on a fresh database;
  - `/setup` on an empty database: a breached password shows the reason, a strong one creates the owner and goes to two-step setup.

## 1.0.0 — 1.0 Phase 1: two-step sign-in

Branch `feature/1.0-phase1-two-factor`, stacked on the CSP branch. The first of Phase 1's missing security features. The owner decided on 2026-12-15: authenticator codes, required for every person who signs in with a password.

- **Before:** a password alone signed anyone in.
- **Now:**
  - **No code, no session.** After a password sign-in, Payload's session counts for nothing until a code from an authenticator app is entered. `requireSecondFactor` wraps Payload's session check; startup fails if a Payload update renames it. The check needs a signed cookie naming that exact session. Staff pages send the browser to `/two-factor`.
  - **First sign-in** shows a QR code and the key, confirms one code, then shows ten one-time recovery codes once.
  - **Google and AI accounts.** Google sign-in sessions count at once, because Google asks for its own second step. AI connection accounts are exempt.
  - **Storage.** Secrets are encrypted (AES-256-GCM, purpose key) and recovery codes are stored as keyed hashes. Neither is readable or writable through the API.
  - **Each code counts once,** even when sent twice at the same moment: the SQL update that accepts it is also the check.
  - **Throttling:** attempts are limited per account and per address.
  - **Recovery.** A person can make new recovery codes after a recent sign-in. Administrators reset a lost phone from the account screen, which ends that person's sessions. `npm run two-factor:reset -- <email>` is the break-glass for the last administrator.
  - **After `/setup`** the new owner goes straight to `/two-factor`.
  - **Packages:** `qrcode` 1.5.4 (MIT, server-side SVG). The lockfile was updated with npm 10, as before.
- **Migration:** adds five nullable columns to `users`. Nothing existing changes, and existing people set up two-step sign-in at their next password sign-in.
- **Tests:**
  - **Unit:**
    - RFC 6238's reference codes;
    - base32;
    - the drift window and replay refusal;
    - encryption and tamper refusal;
    - recovery codes;
    - the session marker (wrong session, account or signature refused);
    - safe return paths;
    - the proxy redirect.
  - **`test:security` section 14 (real database):**
    - a password session alone is signed out;
    - a marker works only for its own session;
    - AI accounts are exempt;
    - setup keeps one secret across reloads;
    - simultaneous duplicate codes, setups and recovery codes count once;
    - stored values are encrypted or hashed, hidden from the account itself, and cannot be written or switched off through the API;
    - a reset ends sessions.
  - **E2E (`two-factor.spec.ts`):**
    - setup from first sign-in, with no CSP violations;
    - a pending session gets 403 from the API and is redirected from staff pages;
    - wrong and reused codes and recovery codes are refused;
    - recovery-code sign-in works;
    - a non-administrator cannot reset;
    - the administrator's reset from the account screen ends the person's sessions and starts setup afresh;
    - signing out before the code removes the session on the server.
  - **Browser tests** now sign in through the shared `tests/e2e/auth.ts`, with the seeded account's test secret `SEED_TOTP_SECRET`, reusing one session.
- **Verified locally:**
  - lint and typecheck;
  - 104 unit tests;
  - every database suite on a fresh database;
  - production build;
  - the full Playwright suite (35 tests) on a fresh database;
  - the break-glass command;
  - screenshots of the setup page, the recovery codes and the account panel;
  - the account screen with no hydration error (its date now has one fixed format, the same on the server and in the browser).

## 1.0.0 — 1.0 Phase 1: nonce-based Content Security Policy, opt-in HSTS preload

Branch `feature/1.0-phase1-csp`, stacked on the Blob keys branch. This completes the Phase 1 low-severity list.

- **Before:** the policy was only `frame-ancestors`, `object-src`, `base-uri` and `form-action`. It did not restrict scripts at all.
- **Now:**
  - `src/proxy.ts` gives every page (website, Preview, composer, admin) a fresh 128-bit nonce and a full policy from `src/lib/csp.ts`.
  - `script-src` is `'nonce-…' 'strict-dynamic'`, plus the two hashes of Payload's admin theme script. It allows `unsafe-eval` in development only.
  - A client cannot supply the nonce or the policy: the proxy deletes both request headers first.
  - Analytics and Turnstile `<Script>`s get the nonce from the server.
  - API responses keep the baseline policy.
  - Styles allow inline; images, frames and connections allow `https:`, for owner-chosen embeds and analytics. Monaco and Puck load styles and fonts from their CDNs.
- **HSTS preload:** opt-in per site with `HSTS_PRELOAD=true`; the owner decided this on 2026-12-15. DEPLOY.md and OPERATIONS.md warn that preload covers every subdomain and is slow to undo.
- **Permissions-Policy:** `interest-cohort` is dropped (browsers reported it as an error).
- **Contract:** AI_SITE_CONTRACT.md rule 17: scripts in bespoke code must use the nonce.
- **Tests:**
  - **Unit** (`tests/unit/csp.test.ts`):
    - the policy's directives;
    - nonces are unique;
    - the admin hashes are recomputed from Payload's own component, so an update that changes the script fails here;
    - the proxy gives each page a fresh nonce, ignores a forged one, and leaves API routes alone.
  - **E2E:**
    - each request gets a new nonce;
    - the home, contact, admin and composer pages have no policy violations;
    - a script injected into the server's HTML without the nonce does not run.
  - **Browser scan:** website, Preview, workspace preview, admin pages, the composer and an enquiry with Monaco's JSON editor showed no violations, and Monaco rendered.
  - **Old code:** its policy had no `script-src` or `default-src`, so the injected script would run there.
- **Verified locally:**
  - lint and typecheck;
  - 88 unit tests;
  - every database suite on a fresh database;
  - production build;
  - the full Playwright suite (33 tests) runs under the new policy.

## 1.0.0 — 1.0 Phase 1: unguessable Blob file addresses

Branch `feature/1.0-phase1-blob-keys`, stacked on the hardening branch.

- **Problem:** Blob stores are public, and files were stored at `<filename>`. Anyone who knew the store's address could guess and fetch images and fonts that no release shows yet.
- **Change:** every upload's files now go into a random folder (`_objectKey`, 32 hex characters).
  - The server chooses it on upload and when a file is replaced. A client cannot choose or change it; the hook overrides whatever is sent.
  - Visitors cannot read it (staff-only field), public pages drop it from release snapshots, and content exports leave it out (imports ignore it).
  - Deletes use the plugin's resolved path. Serving looks up the folder from the record, or from the newest release for a file only releases still show.
  - Files stored earlier keep their addresses: no data or storage migration.
- **Also found and fixed:**
  - **A released record's newer file was public.** Visitors could load a released record's replaced, not-yet-released file: the file route fell back to "any file of a released record". The route now serves only files that a current release shows.
  - **Automatic alt text never worked with Blob.** It fetched the record's `url`, which is the site's own `/api/media/file/…` route and not a Blob address.
  - **Content export failed on Blob sites for unreleased images.** It fetched files through the public route, which refuses them. Both features now read straight from storage.
- **Tests:**
  - **`test:storage`** now runs uploads end to end against a stand-in Blob service:
    - the folder is random and server-chosen, and edits keep it;
    - visitors cannot read the folder;
    - files are stored, served, read for export and alt text, replaced and deleted in their folders;
    - a released record's new file stays private;
    - a file only a release shows survives deleting its record and is still served.
  - **Failing on the old code:** the whole test fails there ("the server chooses a random folder"). Reverting each fix alone also fails it:
    - access: "a released record's new, unreleased file is private";
    - delete path: "the unreleased file is deleted";
    - serving: "the site serves the file from its folder";
    - field read rule: "visitors cannot read the folder";
    - export: "could not be found".
  - **Unit:** folder assignment, deletes in folders, URL building.
  - **E2E:** visitors get no folder from the media API, and cannot load an unreleased upload.
- **Verified locally:**
  - lint and typecheck;
  - 84 unit tests;
  - every database suite on a fresh database;
  - `migrate:create` reports no schema changes, with Blob on and off;
  - production build and 32 Playwright tests on a fresh database.

## 1.0.0 — 1.0 Phase 1: smaller hardening

Branch `feature/1.0-phase1-hardening`, stacked on the secrets branch. Eight of the ten low-severity items. Random Blob keys and the nonce-based CSP get their own PRs.

- **Release reads.** Site releases keep page-password hashes for the site's own checks. Every read through the API now has them removed, for people and for the AI connection (`withoutPagePasswords`).
- **Webhooks.** A new `X-DesignOS-Signature-256: t=<unix>,v1=<HMAC of "t.body">` header lets receivers refuse old or replayed deliveries. The body-only `X-DesignOS-Signature` is still sent for existing receivers. Verification is documented in OPERATIONS.
- **Page-password redirect.** A Referer of `https://site//evil.example/x` sent visitors to `evil.example`. The old code built the return address with `new URL(path, base)`. The return path is now set on the site's own address, and an off-site Referer is ignored, for the channel too (`pageAccessReturn`).
- **Enquiries.** Field-level access makes everything except status and notes unchangeable.
- **Re-authentication.** Over HTTP, changing an email address or password needs a session that started in the last 15 minutes; Payload keeps a session's start time across refreshes. The admin UI shows the message.
- **Login answers.** A sign-in refused by `PASSWORD_SIGN_IN` now gets the same 401 as a wrong password. Before, it got a distinct 403, which revealed which addresses are administrators. A reset request for such an account succeeds silently and sends nothing. Throttling now runs before the policy check, so refused accounts are throttled too.
- **GraphQL** is disabled. No route was mounted; this is now explicit.
- **`/.well-known/security.txt`** lists `SECURITY_CONTACT`, or the Live Site Settings email. A site with neither returns 404.
- **Tests:**
  - Unit (`tests/unit/hardening.test.ts`): webhook signatures; `security.txt`; hash stripping in every language; the return path.
  - `test:security` section 13. Reverting any one fix makes it fail, as checked for releases, enquiries and Users.
  - E2E: release API and Referer checks in the protected-page test; enquiry edits; email and password changes right after sign-in; the same answer for a wrong password and an unknown address; `security.txt` and GraphQL.
- **Verified locally:**
  - All database suites on a fresh database; 80 unit tests; production build; 31 Playwright tests.
  - In the admin UI: changing a password straight after signing in works. After the session was aged by 20 minutes in the database, the account screen showed "For your safety, sign out and sign in again…".

## 1.0.0 — 1.0 Phase 1: a site secret that survives credential changes

Branch `feature/1.0-phase1-secrets`, stacked on the lockouts branch.

- **The gap (confirmed).** Without an explicit `PAYLOAD_SECRET`, as on every Deploy Button site, the secret was a hash of the database address, password included. Rotating the Neon password silently signed everyone out, broke the AI connection's key and reset page-password cookies. Purpose-specific keys were ad-hoc `secret|purpose` strings.
- **Fix:**
  - `src/lib/site-secret.ts`, loaded by `payload.config.ts` (top-level `await`) before anything reads the secret.
    - An explicit `PAYLOAD_SECRET` wins.
    - Otherwise the secret is kept in `designos_secrets`. A new site stores 64 random bytes. An existing site (one that has accounts) stores the value it derived before, so updating signs nobody out and the AI key keeps working. Concurrent first starts agree (`ON CONFLICT DO NOTHING`).
    - Code previews sign with an HKDF-derived secret of their own.
  - `src/lib/keys.ts` `purposeKey()` (HKDF) now signs and keys page passwords, Google sign-in state, Preview share links, the AI key sealed during connection, and the sender and login throttles.
  - `/api/auth/google` loads the CMS first, so the secret is present.
  - `env-defaults.mjs` no longer derives `PAYLOAD_SECRET`. `CRON_SECRET` is unchanged.
  - Rotation is documented in docs/OPERATIONS.md#secrets.
- **Upgrade note:** after updating, visitors re-enter page passwords once, and a Google sign-in or AI connection request in progress during the update must be started again. Sessions and the AI connection are kept.
- **Tests:**
  - Unit tests: purpose keys; the legacy value is unchanged; code-preview secrets.
  - `test:security` section 12, on a scratch database and the test database:
    - a new site gets a random secret;
    - a changed address keeps it;
    - a code preview differs;
    - an explicit secret wins;
    - an existing site keeps its legacy value.
- **Verified locally:**
  - All database suites pass on a fresh database; production build succeeds (top-level `await` in the config builds).
  - The production server runs with no `PAYLOAD_SECRET` and stores the legacy value. A session made then still works after restarting with a different database address.
  - Playwright passes (below).

## 1.0.0 — 1.0 Phase 1: throttling instead of lockout, stronger setup

Branch `feature/1.0-phase1-lockouts`, stacked on the Preview access branch.

- **The gaps (confirmed).**
  - Five wrong passwords from anyone locked an account for ten minutes. The Google callback refused locked accounts, so anyone who knew an email address could keep its owner out entirely.
  - `/setup` accepted an 8-character code, with per-address limits only.
- **Fix:**
  - **No hard lockout.** `maxLoginAttempts: 0`. The `loginAttempts`/`lockUntil` columns are kept as hidden retired fields, so no column is dropped.
  - **Throttling** over HTTP: 60 per address per 15 minutes, 10 per address and account per 15 minutes, and 30 per account per hour across addresses. The account key is a salted hash of the address typed, so unknown accounts are throttled alike.
  - **Google sign-in** no longer checks the lock.
  - **Overview** recommends `PASSWORD_SIGN_IN=admins` to administrators once Google is set up.
  - **Setup code:** 16+ characters with at least 8 distinct ones (`src/lib/setup-code.ts`). A too-short code shows a fresh random suggestion. Attempts are capped at 30 an hour across all addresses as well as per address.
  - **Deploy Button and docs** ask for 16+ random characters.
- **Tests:**
  - `test:security` section 11 checks the following:
    - Six wrong passwords leave the account usable. It fails on the previous code with "This user is locked".
    - Throttling over HTTP: ten tries per address and account; the same address can still use another account, and the account can still sign in from another address.
    - Thirty tries an hour across addresses.
    - Unknown accounts are throttled the same way.
  - Unit tests for the setup-code rule.
- **Verified locally:** all database suites on a fresh database; `migrate:create` reports no drift; 71 unit tests; production build; 24 desktop and 4 mobile Playwright tests.
- **Not covered by an automated test:** the Google callback, which needs a Google account. The change there removes one check.

## 1.0.0 — 1.0 Phase 1: private Preview with share links

Branch `feature/1.0-phase1-preview-access`, stacked on the AI connection branch. Owner decisions (2026-12-15): Preview is private by default, existing sites included, and share links last 7 days by default.

- **The gap (confirmed).** `/preview`, and every file only the Preview release used, were public on the live domain. On Vercel, those files were also served with `Cache-Control: public, max-age=31536000`.
- **Fix:**
  - **Who can see Preview.** People signed in to the admin, and visitors holding a valid share link. An administrator can make Preview public. Everyone else is sent to `/preview-access`, which offers sign-in and returns them to the page they asked for (only `/preview…` paths are followed).
  - **Share links** (`/preview?share=…`): an HMAC token carrying an expiry and a revocation epoch, keyed per purpose with HKDF from `PAYLOAD_SECRET`. Staff make them for 1, 7 or 30 days on Overview → **Who can see Preview**. The proxy stores the link in an httpOnly cookie and strips it from the address. **Revoke all share links** (administrators) bumps the epoch, so every earlier link stops working at once.
  - **Files.** Files only Preview shows are served under the same rule (`releasedAsset` → `previewOpen`). Live files keep long public caching. Any other file is served `private, no-store`.
  - **Migration** `20261215_200000_preview_access` adds `publication.preview_access` (default `private`) and `preview_share_epoch`. It is additive.
- **Upgrade note for existing sites:** Preview becomes private when the site updates. `/preview` links already sent to clients ask them to sign in. Send a share link instead, or make Preview public on Overview.
- **Tests:**
  - Unit tests for tokens: expiry, revocation, forgery, the site secret, cookie parsing.
  - `test:releases`: a Preview-only image is refused without a link and served with a valid one. It is refused with a forged, expired or revoked link, and served once Preview is public. The existing released-file checks now act as a visitor with a share link.
  - A browser test covers the private notice, opening a share link and navigating, revoke-all, and public Preview. The publishing test now reads Preview signed in, and checks that an anonymous visitor is sent to the notice.
- **Verified locally:** all database suites on a fresh database; 70 unit tests; production build; 24 desktop and 4 mobile Playwright tests on a fresh database.

## 1.0.0 — 1.0 Phase 1: AI connection approval that can't be phished by a link

Branch `feature/1.0-phase1-ai-connect`, stacked on the reference-locks branch.

- **The gap (confirmed).** `npm run ai:connect` printed `/connect-ai?code=…`. Anyone could start a request and send that link to an administrator. One click on **Connect** handed the sender a key with the live AI account's access. The page showed no requester details and no warning that the current connection would be replaced, and other administrators were not told.
- **Fix:**
  - The link is now plain `/connect-ai`, and a code in a link is ignored, with a note saying so. The administrator types the code their own tool shows. Lookups are limited to 20 per administrator per 15 minutes.
  - Before deciding, the administrator sees the tool's name, where it came from (the IP as reported by the host, and the user agent), how long ago it was requested, and a warning when it replaces the current connection.
  - On approval, every administrator is emailed (or it is logged without SMTP) with who approved, the requester details and how to disconnect.
  - A migration adds `ip` and `user_agent` to `designos_ai_connect`. It is additive. On a host without a trusted proxy the IP is not stored and shows "Not known on this server".
- **Tests:**
  - `test:ai-live` checks the review details, the replacement warning on a second request, and the notification email (its recipients are every administrator; it names the approver, the tool, the address and how to disconnect).
  - The AI-live browser test checks that a code in a link is not filled in, that a wrong code is refused, and that typing the code (in any case) shows the details before **Connect**.
- **Verified locally:** all database suites on a fresh database; `migrate:create` reports no drift; production build; 23 desktop and 4 mobile Playwright tests.

## 1.0.0 — 1.0 Phase 1: locks cover the records locked content shows

Branch `feature/1.0-phase1-reference-locks`, stacked on the approvals branch.

- **The gap (confirmed).** A lock covered a field's own value only. A page whose composition was locked still showed images, reusable blocks, forms, team members, services, projects, clients and facts by ID. Any of those records could be changed by an AI account, or deleted outright, which changed or broke the locked page.
- **Fix:** `src/lib/references.ts` finds the locked fields, anywhere on the site, that show a given record. It follows upload and relationship fields, section compositions (media objects and `…Id`/`…Ids` props, matched to collections in the same way as content transfer) and rich text.
  - For an **AI** update, `protectCollection` refuses the change with a 423 that names the locked content.
  - For a **delete by anyone**, it refuses with a 423 until that content is unlocked or the record is removed from it.
  - **People can still edit**, and the Approvals & locks panel says **Shown by locked content** with a link to each locked page and field.
  - Only records shown inline count. Pages, posts and categories that locked content merely links to are not frozen, so locking the navigation does not freeze the site.
- **Tests:**
  - Unit tests for reference finding (`tests/unit/references.test.ts`).
  - `test:security` section 10 covers a locked page showing an image and a team member. AI edits to both are refused; an AI edit to a linked page is allowed; a person can edit the member but cannot delete it; after unlocking, the AI can edit it again. It fails on the previous code.
  - A browser test checks that the notice and its link appear, and that a delete is refused.
- **Verified locally:** all database suites on a fresh database; 66 unit tests; production build; 23 desktop and 4 mobile Playwright tests on a fresh database.
- **Cost:** each AI update or delete of one of these records reads the protection of every protected record, then the full record only where something is locked. That is fine at the current site sizes. A reverse index can replace it if sites grow large.

## 1.0.0 — 1.0 Phase 1: sign-offs reset when AI changes what they vouch for

Branch `feature/1.0-phase1-approvals`, stacked on the AI bridge branch.

- **The gap (confirmed).** AI accounts cannot set `verification`, `verifiedAt` or `claimsReviewed` (human-only fields), but they could change the content those sign-offs vouch for. A fact verified as "founded in 2004" could be rewritten to "1994" and stay **Verified**. A page whose claims a person had checked kept "A person has checked factual claims" after the AI rewrote its copy.
- **Fix:** `src/cms/approvals.ts` runs on every protected collection after the lock checks, when an AI account updates a record.
  - On an Approved Fact, a change to its statement, category, source note, source link, or linked client, project or service returns it to Pending and clears its verified date. Notes and review dates do not count.
  - On any record with claims review, a change to its content clears `claimsReviewed` and sets `aiAssisted`, so Site health asks for a human review (a warning, not a publish blocker). Ordering, approvals, evidence links and status do not count.
  - A person's own edit keeps their sign-off, because they are the reviewer.
- **Tests:**
  - `test:security` covers AI notes (no reset), an AI-changed statement (reset), a human re-verify and a human edit (kept), AI reordering (no reset) and AI-changed copy (claims reset, marked AI-assisted). It fails on the previous code.
  - The AI-live browser test checks that an AI edit marks the record AI-assisted and unreviewed.
- **Verified locally:** all database suites on a fresh database; production build; 22 desktop and 4 mobile Playwright tests.

## 1.0.0 — 1.0 Phase 1: every AI change goes through the bridge

Branch `feature/1.0-phase1-ai-writes`, stacked on the API keys branch.

- **The hole (confirmed).** The live AI key could change content through Payload REST or GraphQL, version restore, duplicate, `/api/composition` or `/api/pages/new`. Those writes skipped the freshness check (`expectedUpdatedAt`), so a person's newer edit could be overwritten. They were also missing from **Changes by AI** and could not be undone.
- **Enforced in hooks.**
  - The bridge (`src/lib/ai-live/request.ts`) marks its calls with a symbol in the request context (`src/cms/ai-bridge.ts`). No HTTP client can forge it.
  - Every content collection and global (`requireWritable` in `src/cms/protection.ts`) and media folders refuse create, update, delete and restore by an AI account without that mark. The refusal is a 403 that names the bridge.
- **One transaction per write.**
  - Each bridge write runs in its own transaction under the content lock that publishing and every save already use.
  - The freshness check, the write and its change-log entry commit or roll back together.
  - A person's save can no longer land between the check and the write.
- **Idempotent requests.**
  - Writes may carry a `requestId`; `npm run ai:request` and the MCP tools always send one.
  - A repeat of a request that already succeeded returns the record as it is now and applies nothing twice.
  - The live client now retries network errors, timeouts and 502/503/504 up to twice with the same `requestId`.
  - Migration `20261215_180000_ai_request_ids` (additive, idempotent) adds `designos_ai_changes.request_id` with a unique index per connection.
- **Tests:**
  - `test:security` covers six direct-write routes: update, create, duplicate, version restore, global update and folder create. It confirmed they are open without the enforcement.
  - It also checks that the bridged write works and is logged once, that a repeated update and a repeated create each apply once, and that a refused stale write leaves no log entry.
  - The AI-live browser test sends a direct REST `PATCH` with the real approved key and expects a 403.
  - `test:ai`, `test:releases` and `test:ai-live` now mark their AI-permission calls as bridge calls, so they keep testing locks and permissions rather than the new refusal.
- **Verified locally:**
  - typecheck and lint;
  - unit tests;
  - all database suites on a fresh database;
  - production build;
  - 22 desktop and 4 mobile Playwright tests, including the live AI connect, approve, edit and undo flow.

## 1.0.0 — 1.0 Phase 1: API keys only for the live AI connection

Security fix, high severity (confirmed against the code). Branch `feature/1.0-phase1-security`.

- **The hole.** Any signed-in person could `PATCH /api/users/<their id>` with `{"apiKey": "..."}`. Payload's key fields allow anyone with admin access, and the Users guard only looked at `enableAPIKey`, so the account silently gained a permanent API key: it survived password changes and was invisible in the admin.
- **The fix:**
  - The key fields (`apiKey`, `enableAPIKey`, `apiKeyIndex`, `hasAPIKey`) cannot be created, changed or read through the API or the admin. Only the server's AI connection code (`src/lib/ai-live`) issues and revokes the key.
  - A `beforeChange` guard also refuses a key for any account other than the live AI connection, even from server code.
  - Key sign-in itself (`src/cms/auth/api-key-guard.ts`, installed in `onInit`) accepts only `role: ai` with `aiConnection: live`. It fails closed if a Payload update renames the built-in strategy.
  - Changing the live AI account to another role revokes its key at once.
- **Migration** `20261215_170000_api_keys_ai_only` (data only, idempotent): removes any API key held by an account other than the live AI connection. `migrate:create` reports no schema changes.
- **Tests:**
  - New `npm run test:security`. It reproduces the exploit, which it confirmed fails on the previous code. It also covers admin-issued and server-issued keys, unreadable key fields, refusal and clearing of leftover keys, keeping the live key, and revocation on demotion.
  - New `tests/e2e/security.spec.ts` sends the same exploit over HTTP to the running app.
  - CI runs both.
- **Verified locally:**
  - typecheck and lint;
  - 62 unit tests;
  - test:security, test:ai-live, test:ai, test:integration and test:releases;
  - production build;
  - 22 desktop and 4 mobile Playwright tests;
  - the account screen renders normally, without API key controls.
- **Data-loss fix (same PR): released files survive bulk deletes.**
  - **Seen in CI:** `test:releases` failed once on Node 24 with "released file … is kept".
  - **Cause:** Payload deletes a bulk operation's records concurrently (unless the database adapter is in single-transaction mode). The files each record had to keep for its releases were stashed in one shared list on the request. The first record's `afterDelete` restored that list and then cleared it, before Payload had removed the second record's file, so the second file was lost. On a site, the Live or Preview release would then show a broken image.
  - **Fix:** kept files are held per record (`collection:id`) in `src/cms/protection.ts`, for deletes and file replacements alike.
  - **Test:** `test:releases` now replays the exact interleaving through the real hooks. It deterministically fails on the old code ("concurrent delete keeps released file 2") and passes on the new.

## 1.0.0 — 1.0 Phase 0: patched dependencies and stronger CI

Work toward Design OS 1.0 is tracked in docs/ROADMAP_1.0.md (from the 2026-12-15 audit). Phase 0 is on branch `feature/1.0-phase0-baseline`.

- **Security upgrades.** `npm audit` reported 3 critical and 10 high advisories, mostly in the pinned core: Next 16.3.5 (remote code execution in image optimisation and `next/og`, SSRF, cache poisoning, a draft-mode leak) and Payload 3.89.0 (remote code execution through first-register, API-key disclosure, access-control bypasses, weak password hashing, SVG sanitisation). Now on Next 16.5.1, Payload 3.96.0 (all `@payloadcms/*`), Puck 0.24.3 (stored XSS fix in rich text), React 19.3.1, sharp 0.35.6, undici 6.29.2, zod 4.6.7 and nodemailer 10 (via Payload). `happy-dom` and a nested `zod` are fixed with npm `overrides` (docs/OPERATIONS.md → Dependency audit). Production dependencies now have no high or critical advisories; only the known moderate esbuild advisory in drizzle-kit's migration tooling remains.
- **Node.** Payload 3.94+ needs Node `^22.23.5 || ^24.22.3 || >=26.13.1`. `package.json`, `installer/package.json` and the installer's start-up check now use that range (installer tests check they agree).
- **Migration** `20261215_155413_payload_3_96` (additive and idempotent): `users.reset_password_requested_at` (Payload's forgot-password throttle) and parent-ID indexes on localized tables. Verified on a fresh database and on the long-lived local database; `migrate:create` afterwards reports no schema changes.
- **Migration** `20261215_173540_storage_object_key` (additive and idempotent) adds `media._objectkey` and `fonts._objectkey`.
  - **The bug:** Payload 3.96's Blob storage plugin adds a stored `_objectKey` field, but only when Blob is configured. Local development, where migrations are generated, never saw it. On every hosted site using Blob storage, every media and font query would have failed (`column media._objectkey does not exist`).
  - **The fix:** the field is now declared on both upload collections everywhere (`src/cms/fields/storage.ts`), so one schema applies locally and on hosting.
  - **The check:** `npm run test:storage` loads the configuration with Blob turned on and reads every upload collection. It fails on the previous code. `migrate:create` reports no changes with Blob on or off.
- **Data-loss fix, backported from the Phase 1 API keys PR** so this branch is green on its own. Bulk-deleting released images could lose a file the Live or Preview release still shows. Payload deletes a bulk operation's records concurrently, and all records shared one list of files to keep. Kept files are now held per record (`src/cms/protection.ts`). `test:releases` replays the interleaving deterministically and fails on the old code. CI on Linux failed this check on this branch.
- **Payload behaviour changes absorbed:** scheduled-publish jobs now take `user: { relationTo, value }` (integration test updated); API keys are no longer readable after creation (the AI connection generates and seals its own key, so it is unaffected); `jose` is now a declared dependency; the unused `@payloadcms/storage-vercel-blob` is removed.
- **Fixed tests:** the Blob OIDC unit test timed out on Windows cold imports (vitest `testTimeout` 30 s); an installer test failed on Node 26 because `parseEnv` returns a null-prototype object. The seed now finds its demo image by marker, not exact filename: when an earlier local database left `demo-swatch.png` in `media/`, the new upload became `demo-swatch-1.png`, the demo pages lost their image and `test:releases` failed locally.
- **Developer safety:** the AI-live browser test used to delete `.designos/ai-live.json`, a developer's real connection. The connection file path can now be set with `DESIGNOS_AI_LIVE_FILE`, and the test uses a temporary file.
- **CI:**
  - Linux on Node 22 and 24 (sites run Node 24 only);
  - a Windows job (unit, installer and every database suite) in the Design OS repository;
  - `npm audit --omit=dev --audit-level=high` gate;
  - actions pinned to commit SHAs (also in the updates workflow, which gained a concurrency guard);
  - pinned `wait-on`;
  - Playwright `mobile` project (Pixel 7) for public-page tests tagged `@mobile`;
  - one retry in CI, with flaky tests reported.
  - The Design OS repository also runs CodeQL, plus a weekly **Dependency audit** that opens an issue when a high advisory appears. Both are guarded to this repository, so sites never receive them.
- **Verified locally (Windows, Node 26.15, embedded PostgreSQL 18):**
  - typecheck and lint;
  - 62 unit tests and 17 installer tests;
  - migrate and seed on a fresh database, plus the integration, releases, ordering, transfer, AI and AI-live suites;
  - production build;
  - 21 desktop and 4 mobile Playwright tests against the production build (Edge).

## 0.8.1 — Delete images freely; Previous / Next on edit screens

- **Deleting:** people can delete images and fonts that a site release uses, singly or in bulk (Payload's list bulk delete previously failed with "An unknown error has occurred", and single deletes with "This file is retained by a site release"). The release keeps its files: the Blob adapter never deletes a released filename, local storage restores them after the delete, and visitors still load them by filename while a current release shows them. AI accounts still can't delete. A locked brand field still blocks changing or deleting its asset (now checked per record, so bulk edits and bulk deletes work). `protectReleasedAsset` became `protectBrandAsset`. A new upload never takes a filename a release still shows or another record uses (it gets `-1`, `-2`…), so Blob never overwrites a released file.
- **Previous / Next:** `src/editor/RecordNav.tsx` adds ‹ Previous, _n of N_ and Next › before the document controls on every collection's edit screen. A `beforeList` component remembers the list's query (search, filters, sort) per tab; with none, the saved list sort or collection default is used, and the whole list when the record isn't in the remembered filter.
- **Tests:** `test:releases` (bulk delete of released images keeps and serves their files; AI refused), e2e `media.spec.ts` (bulk delete in the list, Previous / Next).

## 0.8.0 — Replace image and media folders

- **Replace image:** Media → an image → _Replace image_ → **Choose a new image…** uploads a new file onto the same record, so everything that uses it picks it up at the next Save to Preview. Replacing a file is no longer refused when a release uses the record; deleting such a record still is (`test:releases`).
- **Retention:** Payload gives the new upload a new name (a same-named file becomes `name-1.png`), and the old file and sizes stay. On Vercel Blob the storage adapter (`src/cms/storage/vercel-blob-oidc.ts`, now used for both token and OIDC stores in place of `@payloadcms/storage-vercel-blob`) skips deleting any filename found in a site release snapshot. Local storage reads those files before the update and writes them back afterwards. Visitors may load a file by name when the current Live or Preview release shows it (`publicAssetFilenames`). Files no release uses are deleted as before; releases are never deleted, so their files stay.
- **Folders:** Payload folders are on for Media (`folders: true`, collection `payload-folders`, migration `media_folders`). People and AI contributors (while AI editing is allowed) can create, rename and move; only people delete; code previews are read-only. Deleting a folder moves its images to the top level. Content bundles include folders and remap `folder` references.
- **The 0.7.4 restore context** (`designosRestoreFile`) is gone: a repair is now an ordinary replacement under the record's own filename.
- **Tests:** `test:releases` (replacement, kept files, filename access, folders), `test:transfer` (nested folders), `test:ai-live` (AI creates and renames a folder), unit (Blob adapter never deletes released files), e2e `media.spec.ts` (Replace image button, Browse by folder).

## 0.7.4 — Repair restores files held by a release

On rhp-website the 0.7.2/0.7.3 repair was refused for 224 images with "This file is retained by a site release", because a Preview had been saved after the first import. Release retention correctly blocks replacing a released file, but here the file was missing and the repair puts back the same file.

- **Permission:** a repair now restores the file under the record's own filename (`overwriteExistingFiles`, with the original name), so every size keeps its name. A restore context (`designosRestoreFile`) lets this one write past the retention check, and only after the import confirms the stored file is missing. Any other replacement of a released file is still refused (`test:releases`).
- **Checks:** a repair that would land under a different name is reported, and a file already present is left alone.
- **Verified:** locally with a retaining Preview release, and through real Blob storage, where the original and both sizes came back under the same names with "Update records this site already has" unticked.

## 0.7.3 — Deployable again

0.7.2 built but failed at "Deploying outputs" on Vercel with `ENOENT … .next/lock`. Its new storage check called `path.resolve(process.cwd(), …)` in code the import route loads.

- **Cause:** Next's output file tracing treats `process.cwd()` as "the whole project", so the route's function bundle listed 13,229 files (docs, media and `.next` itself). Vercel then tried to copy the `.next/lock` file, which had already been removed.
- **Fix:** route code no longer uses `process.cwd()`. Local paths are relative, and the shared AI request logic receives upload bytes from its callers. The image-description route was fixed the same way.
- **Result:** bundles are about 413 files.
- **Regression test:** a unit test fails if any file under `src/` (except the export CLI module) calls `process.cwd()`.

## 0.7.2 — Content import uploads every file

A real import into rhp-website (Vercel Blob over OIDC) created all 229 media records, but only the first few files reached storage, and the import reported success.

- **Cause:** the import passed one shared `context` object to every Payload save. `@payloadcms/plugin-cloud-storage` keeps the upload's file on `req.context._payloadCloudStorage` and only sets it once, so later uploads were skipped without an error. Reproduced through real Blob storage: a normal upload stored 3 of 3 files, the import stored 1 of 3.
- **Fix:** each save now gets its own context; after the fix the import stores 3 of 3.
- **Check:** each file step confirms the file is in storage (`storedFileExists`: Blob by token or OIDC, or local) and reports a problem if it isn't.
- **Repair:** the plan finds matched file records whose stored file is missing (`missingFiles`), and the import re-uploads them onto the existing record. Verified through real Blob storage: the original file and its sizes were restored with no duplicate record.
- **Keep existing:** a new option, **Update records this site already has** (untick it), adds only new records and repairs files, leaving existing records, and edits made on the site, unchanged.
- **Ordering:** the ordering step prepares keys in one request and saves them five records per request. It previously re-saved every record in one request, which hit Vercel's 60-second limit with 47 case studies.

## 0.7.1 — Updates keep sites' own migrations

Delivering 0.7.0 to rhp-website, which has six bespoke migrations, exposed two update problems:

- **The migration list:** both sides appended to `src/migrations/index.ts`, so it conflicted.
- **The schema snapshot:** the release's new snapshot (`20261001_162112_ai_live_editing.json`) knew only Design OS's 116 tables, not the site's 157. As the newest snapshot, it would make the site's next `migrate:create` try to recreate its own tables. Shown on the real site code: drizzle immediately asked about renaming the site's `case_studies_locales.brief`.

`scripts/upgrade.mjs` now handles both:

- **`migrationIndex`:** rebuilds `index.ts` from the migration files present, in order.
- **`mergeSnapshot`:** applies a release's snapshot change (base → next) to the site's latest snapshot whenever the site has migrations of its own.

Verified on the rhp-website update: 23 migrations ran on a fresh database, and a following `migrate:create` reported "No schema changes detected". Sites get this from the update after they install 0.7.1. rhp-website received this updater in its 0.7.0 update pull request.

## 0.7.0 — Live AI editing

Requested 2026-10-01. Routing an AI's content changes through bundle uploads was impractical for frequent iteration, so the AI now works in the live workspace as drafts, behind the owner's Save to Preview / Publish to Live gate.

- **Connection (`src/lib/ai-live/connect.ts`):** `npm run ai:connect -- live <site>` starts a device-style request.
  - The owner approves it at `/connect-ai?code=…`, signed in as an administrator.
  - The tool then collects a key once. The key is held AES-GCM sealed in `designos_ai_connect` until collected, and requests expire after 15 minutes.
  - The key belongs to the single "AI — live site" account (`role: ai`, `aiConnection: live`) through Payload's `useAPIKey`. API keys are refused for non-AI users.
  - Approving again replaces the key; Disconnect revokes it. No database credentials leave the site.
- **Write switch:** `readOnlyAI` now also treats an AI account as read-only once its `aiWriteUntil` has passed. Overview → AI editing allows edits for 1 or 7 days (`/api/ai/admin`, administrators). The account starts read-only. Code previews stay read-only regardless.
- **Requests (`src/lib/ai-live/request.ts`, shared with the local bridge):** live updates require `expectedUpdatedAt` from a prior read and are refused with 409 if the record or global was saved since.
  - Every live write is logged in `designos_ai_changes` with the changed fields' before and after values.
  - Uploads go through multipart, up to 4 MB on Vercel.
- **Review (`src/lib/ai-live/changes.ts`):** Overview lists the AI's changes since the last Preview.
  - Undo restores only the fields whose current value is still the AI's, so later human edits are kept. Undoing an addition deletes the record as the person.
- **Bridge:**
  - `scripts/ai-live.mjs` implements the `live` environment for `ai:check`, `ai:context`, `ai:health` and `ai:request`, and for the MCP tools (`cms_write` gains `expectedUpdatedAt`).
  - Database profiles remain for installer sites.
  - `/connect-ai` is reserved in routing.
- **Verified:**
  - `test:ai-live` (database): one-time key, decline, read-only by default, time-limited writes, stale-write refusal, locks, change log, undo keeping later human edits, undo of additions, no publishing, read-only code previews, expiry and disconnect.
  - Browser test: the real `ai:connect` command, approval page, Overview switch, a CLI update, Undo in the panel, turning off, disconnecting.
  - Existing `test:ai` passes on the shared request logic.

## 0.6.1 — Updates merge customised files

Every release changes `package.json` (at least its version), and sites add their own packages, so every update pull request flagged `package.json` and `package-lock.json` as conflicts. Releasing 0.6.0 to rhp-website showed it: those two plus `EDITOR_GUIDE.md` needed manual merging.

The updater (`scripts/upgrade.mjs`) now resolves these against the baseline release's file:

- **`package.json`:** merged entry by entry (`mergePackageJson`). Upstream changes apply, site additions stay, and only an entry both sides changed differently is a conflict.
- **`package-lock.json`:** regenerated with `npm install --package-lock-only`.
- **Other text files:** three-way merged (`git merge-file`) when the edits don't overlap.

Workflow files a site doesn't have are ignored in every mode, not only PR mode. On a clone of rhp-website's `main`, a 0.5.1 → 0.6.0 update went from 3 conflicts to 0, with every site package locked. Sites get this behaviour from the update after they install 0.6.1.

The transfer test's record creation is loosely typed, so it compiles on sites whose collections add required fields. This failed rhp-website's 0.6.0 preview build.

## 0.6.0 — Content transfer

Requested 2026-10-01. Content built while designing (in the local database) had no supported route to the live site, and the AI's production connection is read-only by design.

- **Export:** `npm run content:export` writes a zip bundle (`src/lib/content-transfer/`).
  - It contains every collection except users, AI usage, enquiries, releases and the publication pointer; every enabled language; the navigation, site settings, theme and search strategy; and the original upload files.
  - Demo records are skipped unless `--include-demo` is passed.
  - Approvals and secrets (webhook secrets, page passwords, Google IDs) never leave the source.
  - The manifest carries a source identity: a hash of the database host and name, never credentials.
- **Import:** **Overview → Import content** (administrators; refused on code previews) runs in the browser step by step through `/api/content-import`, so no request nears Vercel's limits.
  - **Plan:** shows new versus updated records. Matching uses earlier imports from the same source (`designos_import_map`) first, then the web address, the unique title, or an image's filename plus dimensions (images are re-processed on upload, so sizes differ).
  - **Order of writes:** files first, then records in dependency order, then cyclic references linked in a second pass, then translations (skipped where a record has no translated title), settings, the custom order and optional demo removal.
  - **Link rewriting:** uses the destination's own field schema, so bespoke collections work. It covers relationship and upload fields (including polymorphic ones), groups, arrays, blocks, tabs, Lexical uploads and internal links, section `mediaRef`s, and section props named `<collection>Id(s)`.
  - **Unmatched links:** an unresolved reference is removed and reported, never left pointing at an unrelated record. Numeric props whose names match no collection are reported for checking by hand.
  - **Approvals:** imported values are not stamped as approved (`designosImport` context).
- **Verified:**
  - Unit tests: 59, including remapping and the zip round trip.
  - `test:transfer` (database): linked records with upload, relationship, group, rich-text, section and cyclic references; translations; order; no pre-approval; reruns without duplicates, including same-named records; selective demo removal; the publication pointer refused.
  - Browser test: imports through the dialog.
- **Real-data rehearsal:** the rhp-website design branch's local database (392 records, 229 images, 20 MB) was exported and imported into a fresh scratch database built from that site's code.
  - Result: 0 errors, 0 unresolved links, all 392 records identical field by field with every link mapped to the right record, and the order kept.
  - A second import created nothing and reused all 229 images.
  - A Save to Preview release then captured the site. This needed a placeholder summary for one draft case study whose summary is empty at the source.

## 0.5.1 — Code preview banner on the sign-in page

Payload's admin `header` slot only renders after sign-in, so the code preview banner was missing from the sign-in page, which is the first screen on a code preview. It is now also in `beforeLogin` (checked at desktop and phone widths).

Releasing 0.5.0 also confirmed on the rhp-website update pull request that the Neon preview branch received both ordering migrations and that the code preview banner links to the live admin. That site's 0.4.1 updater wrongly listed `.github/workflows/ci.yml` (absent from Deploy Button repositories) as a conflict. 0.5.0's updater ignores workflow files a site doesn't have.

## 0.5.0 — Orderable collections, read-only code previews

**One place to work (requested 2026-10-01).** Owners edit, preview and publish only at the live address (`/admin` → Save to Preview → Publish to Live). Code changes go live by merging their pull request.

- **Read-only code previews:** Vercel Preview builds of a site run on a throwaway Neon branch, so they are now read-only (`src/lib/code-preview.ts`).
  - **Writes:** protected collection and global writes throw, even with access overridden, and access returns false so the admin renders read-only.
  - **Also blocked:** publishing, account creation and deletion, and `/setup`.
  - **Dashboard:** hides New page, quick actions and publishing.
- **Banner:** a fixed-colour **Code preview** banner on the site, admin, composer and setup links to the live `/admin` (`VERCEL_PROJECT_PRODUCTION_URL`). The environment badge reads "Code preview · read-only".
- **Opt-out:** the product repository's demo deliberately lives in Vercel's Preview environment. It sets `DESIGNOS_PREVIEW_EDITING=allow` (added to the company-design-os Preview environment) to stay editable.
- **Unaffected:** the local AI bridge runs outside Vercel. It already refuses a "preview" database that equals production, which is the case on Deploy Button sites.
- **Verified:** the release regression test confirms that page, global and overridden-access writes and publishing are refused, and that the opt-out allows writes. A local server in code-preview mode showed the banner on the site, admin, edit screen and setup, a read-only edit screen, and a 403 with instructions for API saves.

### Orderable collections

Requested 2026-10-01: a way to order CMS collections, with date and title options and a custom order entered by hand or by drag and drop.

- **Custom order:** pages, services, case studies, team, blog posts, categories and clients use Payload's `orderable` (a fractional `_order` key). Their admin lists open in that order with drag handles; drags go through Payload's `/reorder` endpoint, which checks edit access and respects drafts.
- **Position:** a virtual sidebar field on each record (`src/cms/fields/ordering.ts`) shows the record's place and moves it when a new number is typed. AI writes can set `position` too. `_order` and `position` are not lockable, so records with locked fields can still be moved.
- **Listing order:** a Site Settings group chooses custom, newest, oldest, A–Z or Z–A for each listed collection. The defaults (posts newest, clients A–Z, others custom) keep current behaviour. List sections (`SelectedProjects`, `Services`, `Team`, `Logos`, `Posts`) take an optional `order` that overrides it. Hand-picked records keep their chosen order, and `latest` means newest. All site listings (index pages, team, blog, categories, sections) use `src/lib/ordering.ts`.
- **Migrations:**
  - `20260930_230214_custom_order` adds the keys and settings, and converts each collection's existing numeric order (then ID; clients by name) into keys, including draft versions.
  - `20260930_230410_remove_numeric_order` then drops the old `order` columns.
  - Verified locally: every collection kept its order exactly.
- **Older releases:** releases captured before 0.5 carry the old numeric `order`, which the custom sort falls back to. Custom keys are compared by character code, never by locale.
- **Verified:** typecheck, lint, 55 unit tests, the new `test:ordering`, releases, integration and AI regression tests, the production build, and 16 browser tests. The new browser test drags a row in the admin list, types a Position and checks Site Settings.

## 0.4.2 — Preview database safety check

Code previews trust `DESIGNOS_PREVIEW_DATA=branch`, but that setting can be added while Neon preview branching is off. The first Deploy Button site had exactly that. In that state a preview would migrate and edit the live database.

Production builds now record a fingerprint of their database server in `designos_database_identity`. A Neon branch copies that row but runs on a different server, so a preview build that still matches the live fingerprint stops before migrating, with instructions (`scripts/database-identity.mjs`). Verified against local Postgres: with no record, the preview is allowed; on the same server it is blocked; on a different server it is allowed.

## 0.4.1 — Blob stores connected by the Deploy Button

The first real Deploy Button run failed with "Hosted media requires persistent Blob storage." Vercel now connects new Blob stores with `BLOB_STORE_ID` and the deployment's OIDC identity, and no longer adds `BLOB_READ_WRITE_TOKEN`. Payload's adapter (including 3.90) only accepts tokens.

`src/cms/storage/vercel-blob-oidc.ts` is a small adapter covering the same public-file behaviour using OIDC credentials, on `@vercel/blob` 2.8. Token-based stores (the demo, installer sites) keep Payload's adapter unchanged. Locally pulled OIDC tokens are development-scoped, so they are rejected by Blob stores connected to Preview and Production only. Verification is therefore on a real deployment.

## 0.4.0 release record — 2026-09-30

Published v0.4.0 with the installer asset. Development moved to `main` (now the default branch). The `stable` branch points at the v0.4.0 tag and is what the README's Deploy Button clones. PRs #1, #2 and #3 were merged by fast-forward, with CI green on the final commit.

The product repository's Vercel project has no Production environment, so its "Ignored Build Step" skips Production builds from `main`. Branch pushes still build Previews.

The demo database (Vercel Preview environment) was updated:

- A private snapshot was taken first.
- The three pending migrations were applied.
- All 90 moved text values match the snapshot.
- The idempotent seed added the new demo post, form, block and layout page.

`designos-preview-rockinghorse.vercel.app` now serves v0.4.0. With no Live release, the public site is still "Coming soon". The saved Preview release, the blog and the new sign-in page render. The new demo content appears in Preview after the next Preview release from the admin.
