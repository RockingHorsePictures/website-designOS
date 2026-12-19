# Implemented architecture

## Scope

Design OS only: V5 Phases 1, 2, 2B and 3. No final company website design is included.

## Data and rendering

Version 0.2 introduces immutable JSON Site Releases and singleton Publication pointers. Snapshot creation runs in a repeatable-read transaction; publication and asset-retention operations use transaction-scoped advisory locks. Publishing checks the reviewed Preview ID; concurrent/stale operations fail rather than replacing an unseen version. Public rendering resolves relationships from the selected snapshot, including metadata, redirects, navigation, font metadata and crawler settings. Referenced source workspace edits do not change snapshot content. Asset replacement/deletion is rejected once an asset belongs to a release. Releases currently have conservative unlimited retention; a future retention workflow must verify references and backups before removing any assets.

The public URL renders Live; /preview renders the fixed Preview, privately by default (people signed in, or an expiring HMAC share link kept in an httpOnly cookie and revocable all at once; `src/lib/preview-access.ts`), and files only Preview shows follow the same rule; /workspace-preview requires an authenticated draft session to render mutable working drafts. The proxy overwrites the internal view header so callers cannot spoof it. The same deployment owns /admin and both content channels. A separate Vercel Preview deployment still has an isolated test database and must never be bound to the real Production database.

Protection metadata is stored alongside content and globals. Saved schema defaults, explicit human approval and locked states are distinct. CMS hooks reject locked writes and unauthorized policy changes, even with local API access overrides. A dedicated policy route uses a server-only approval marker and optimistic record timestamps. AI accounts cannot approve, unlock, delete, verify facts or publish. These controls are not a sandbox against an infrastructure administrator editing code or issuing direct SQL; the repository contract governs privileged coding agents.

- One TypeScript Next.js App Router app contains the public proof frontend and Payload `/admin` plus REST API.
- PostgreSQL stores users, content, drafts, version history, relationships, globals, jobs, redirects and AI budget counters.
- Payload collections: Pages, Case Studies, Services, Team Members, Media, Clients, Approved Facts, Redirects. Hidden AI Usage records enforce optional provider budgets.
- Globals: Navigation, Site Settings, Theme, Search Strategy and internal Publication channel pointers. Site Releases store immutable content snapshots; they keep page-password hashes for the site's own checks, and every read through the API (people and the AI connection) has them removed. GraphQL is disabled: the REST and local APIs are the only interfaces.
- **Content Security Policy:**
  - Pages rendered per request (Preview, workspace previews, search, the composer, admin, sign-in): `src/proxy.ts` gives each a fresh nonce and a policy whose `script-src` is `'nonce-…' 'strict-dynamic'` (`src/lib/csp.ts`). Next.js adds the nonce to its own scripts. `<Script>` components (analytics, Turnstile) receive it from the server, and the scripts they load are trusted through them. An injected script without the nonce never runs.
  - Cached Live pages have no nonce. The header allows script files only (`'self' https:`, never inline code), and the page's own `<meta>` policy narrows them to this site and the services it uses: Turnstile and the chosen analytics provider (`liveScriptSources`). Browsers enforce both, so an injected inline script never runs, and neither does a script from any other host.
  - Payload's admin adds one inline theme script; its two forms are allowed by hash, and a unit test recomputes them from Payload.
  - Styles allow inline (theme tokens, the admin); images, frames and connections allow any `https:` address (owner-chosen embeds, posters and analytics). Monaco and Puck load styles and fonts from their CDNs.
  - API responses keep a baseline policy (next.config.mjs).
  - Nonces need dynamic rendering. So that Live pages can be cached at the CDN (Phase 5, owner decision), pages have no inline scripts:
    - `experimental.externalBrowserRuntime` sends React's and Next.js's page data as `<template>` elements, read by a script file.
    - `experimental.sri` gives every Next.js script an integrity hash.
    - The only inline `<script>` left is structured data (`application/ld+json`), which browsers never run. An e2e test checks this.
    - The runtime flag puts the app directory on React's experimental channel, so the whole e2e suite runs against it.
    - Payload is a server-external package (one copy for every bundle).
    - Request markers in `req.context` use `Symbol.for`, so every copy of a module recognises them.
- **Cookie consent** (Phase 5, `src/lib/consent.ts`, `ConsentBanner` and `Analytics` in `src/components/site/SiteChrome.tsx`): categories Necessary (always on), Analytics and Marketing. `consentItems(settings)` lists the services that need consent as `<category>:<service>` (today `analytics:ga4`; script slots will add theirs). The answer is kept in the visitor's `localStorage` (`designos-consent`) with the services it covered; a service not in that list asks again, while wording changes and removals do not. Until hydration the answer is unknown, so cached pages carry no banner and no tracking. Google's tag loads only after Analytics is allowed, starts with every Consent Mode v2 signal denied (`ad_*` follow Marketing), and receives updates when the visitor changes their mind; withdrawing also removes `_ga` cookies.
- **Script slots** (Phase 5, `src/lib/site-scripts.ts`, Site Settings → Scripts): administrators (field access `adminField`; editors' changes are ignored, AI is refused) keep an allowlist of https origins and a list of scripts, each a file on one of those origins (checked on save and again at render), with a kind (Necessary, Analytics, Marketing), a load timing and optional pages. `SiteScripts` loads site-wide ones from the layout and page ones from `ContentView`, with `next/script` and the request's nonce on pages rendered per request; cached Live pages add the allowlist to their `<meta>` script policy (`liveScriptSources`). Analytics and Marketing scripts are consent items (`<kind>:<address>`), so adding one asks visitors again; they load once allowed, and withdrawing reloads the page without them. They run on Live and Preview, never in workspace previews.
- **Interface text** (Phase 5, `src/lib/interface-text/`): fixed visitor-facing words live in one dictionary, English in `english.ts` and Design OS's translations in `translations/<code>.json` (every supported language, same keys and `{…}` slots, enforced by a unit test). Site Settings' non-localised `interfaceText` JSON holds the owner's replacements per language (`{ fr: { search: '…' } }`, plus `_reviewed`), so one language's wording never falls back into another; each replacement is checked on save (known phrase, ≤300 characters, no `<` or `>`, same slots). `interfaceText(locale, overrides)` resolves replacement → built-in → English. Server code reads `siteText()` from the release being shown; the layout passes only `clientTextKeys` to `InterfaceTextProvider` for client components; the coming-soon page and the form API resolve the same dictionary from the address's language. Site health recommends a fluent review for each extra language until it is marked reviewed.
- **Public site routes** (Phase 5): the proxy rewrites every site address to one of two route trees, which share their layout and pages (`src/public-site/`):
  - `src/app/(site)/site/[locale]`: Live pages, rendered once and cached (Next.js ISR; at Vercel's CDN). `dynamic = 'error'` fails any of them that reads the request. Publishing, restoring, unpublishing and scheduled publishes call `revalidatePath('/', 'layout')` (`refreshLivePages` in `src/lib/releases.ts`), so the next visit renders from the new release. `revalidate = 3600` is only a safety net. If the database is down, cached pages keep being served, even by a newly started server.
  - `src/app/(draft)/draft/[view]/[locale]`: rendered per request, with a nonce. Preview and workspace previews, search, later pages of a listing (`?page=`), the blog feed, and Live pages for a visitor who has entered a page password (a `designos-page-*` cookie).
  - `siteRoute()` in `src/proxy.ts` makes the choice; unit tests cover each case. Internal addresses (`/site/…`, `/draft/…`) are never reachable directly: the proxy treats them as ordinary page addresses.
  - Pages take the view and language from their route (`enterSite`), not from request headers, and render their own header and footer (`PageFrame`), so language links know the page's address.
- **Coming soon and errors:**
  - While no release is Live, the proxy sends Live addresses to `/api/coming-soon`: 503 with `Retry-After`, so search engines keep what they indexed. The proxy asks `/api/site-state`. Each server remembers a Live answer for 15 seconds and asks every time while nothing is Live, so a first publish shows at once. If the check fails, pages are served as usual and the site layout shows Coming soon itself.
  - A page that fails to render shows `src/public-site/error.tsx` inside the site's layout and theme. A failing layout (for example, the database down for a page never cached) shows `src/app/global-error.tsx`. Both offer a retry and the log reference, never the error itself.
- **HSTS:** production sends `max-age=63072000; includeSubDomains`, plus `preload` only when the owner sets `HSTS_PRELOAD=true`.
- Capabilities are structured service subrecords initially. Sectors are planning context in Search Strategy. Dedicated taxonomies can be added later if real content justifies them.
- Public routes read immutable site release snapshots through siteCMS(). Workspace collections and globals require authentication. Live pages are cached and refreshed when Live changes (see Public site routes); Preview and workspace views are rendered per request, so successful publication appears with no deployment or cache-invalidation race. React request memoization deduplicates page/metadata reads. Snapshot queries (`src/lib/snapshot-query.ts`) refuse operators and options they cannot honour instead of returning unfiltered data. The site layout sets `metadataBase` (the site's address), a `%s | Company` title template for pages that don't compose a full title (those give it as `absolute`), and a viewport whose `theme-color` and `color-scheme` follow the theme's page colour.
- Case study, service and page URLs are derived from their slugs. Reserved infrastructure/index paths cannot be used as page slugs. Missing documents return 404; stored internal redirects return 308.

## Editor and preview

Theme colours and the scale reach the public site as one generated stylesheet (`themeCSS`, in the `designos.tokens` cascade layer, before `designos.base`; a site's CSS is unlayered): validated hex colours, light and (with Colour modes "Light and dark") dark under `prefers-color-scheme` and `[data-color-mode]`, set before first paint by `public/designos/color-mode.js` from the visitor's switch; plus code-defined scale tokens (`src/design-system/scale.ts`, overridden in `src/site/tokens.ts`, names and values checked). The composer and share images get the same tokens inline (`tokenStyle`). Theme typography uses a stable approved-font registry and CSS variables shared by the public layout, Puck preview root and live admin sample. Inter, Source Sans 3 and Lora are self-hosted through pinned Fontsource variable packages with normal/italic faces; system stacks are also available. The additive typography migration supplies the original system-font defaults to existing globals and their versions. Adding a font must update the registry, run `npm run generate:fonts` and add the enum migration. CMS values never supply raw CSS or external stylesheet URLs.

- **Only the fonts the theme uses load** (`CustomFonts`, `fontCSS` in `src/design-system/typography.ts`). No font CSS is imported globally; each page gets `@font-face` rules for the families chosen for body and headings.
  - **Bundled families:** `src/design-system/builtin-fonts.json` lists each family's files (a style and script subset each, with its `unicode-range`). `npm run generate:fonts` writes it from the installed packages; CI's `check:fonts` fails when it is out of date. `scripts/copy-fonts.mjs` copies the files to `public/_fonts/<family>-<version>/` before every build and dev server. The folder is not committed, the proxy skips it, and its files are cached for a year (the version is in the path).
  - **Preloads:** one per role, the file text needs first: the Latin upright file of a bundled family, or the uploaded upright file covering the role's weight.
  - **Fallbacks:** each family is followed by a local Arial or Times New Roman resized to its measurements (`size-adjust` and ascent, descent and line-gap overrides, as next/font does), so text keeps its size when the webfont arrives. The server measures each uploaded font with fontkit (`src/lib/font-metrics.ts`) and stores the figures with it; a client cannot set them. Fonts uploaded earlier are measured when next saved. Figures are checked again before they are written into CSS.
  - **Uploaded files on the site** use the address their release pins (`/api/release-files/<release>/fonts/<name>`), never a Blob address: browsers need CORS headers to use a font from another origin, and Blob does not promise them. Live's responses may be cached by browsers and the CDN for a year.

- Payload is the primary editing shell. Its forms support create, duplicate, draft, workspace save, schedule and version restore. Whole-site publication is a separate Overview action.
- `/editor/[id]` is an authenticated Puck composer for Pages. Twenty-nine neutral base sections (docs/SECTIONS.md) share one contract: zod schema and metadata (`src/editor/registry/schema.ts`), composer fields (`config.tsx`) and plain React renderers (`src/components/sections`) used by both the composer and the public site. Sites add bespoke sections the same way. `src/components/site/Sections.tsx` resolves referenced records and media from the selected release. Long text uses a safe Markdown subset rendered to React elements, never raw HTML.
- The JSON field is replaced with a human-readable outline and composer link. Authors do not edit JSON.
- The composer saves drafts through an authenticated same-origin endpoint and detects stale saves using the document update timestamp. It does not publish. Reopen the normal page editor for QA and publication.
- Puck previews the real shared components at 390/768/1440px. Entity fields save IDs. Structured summaries are fetched separately for preview.
- `/api/preview` checks the user's Payload session, collection and document, enables Next draft mode, then redirects to a server-derived content path. Every subsequent draft read checks authentication again. Saved changes refresh live preview via Payload's route-refresh integration. Puck changes preview immediately inside the composer.
- This initial implementation previews saved CMS drafts; arbitrary unsaved edits in standard Payload forms are not streamed into public templates.

## Search and publication

- Shared Search fields provide title, description, canonical, noindex, social image/title/description, topic, intent and questions.
- Metadata falls back to the document title/summary and Site Settings. Structured data generates Organization, WebSite, BreadcrumbList, WebPage, Service, ImageObject and eligible VideoObject entries from visible fields.
- Staging/local environments send noindex headers and deny crawling. Production sitemap excludes drafts, demo content, noindex and non-self canonicals. `/sitemap.xml` is one list while the site fits 10,000 addresses, else an index of `/sitemap/<n>.xml` pages (`src/lib/sitemap-xml.ts`, entries from `src/public-site/sitemap.ts`).
- **Nested pages** (`src/lib/page-paths.ts`): Pages have a `parent` and a virtual `path` (`about/team`) worked out from every page's slug and parent, never stored, so moving a page never rewrites its children (which may be locked or have drafts). Workspace reads fill `path` in (`src/cms/fields/page-tree.ts`, one light read per request); releases record it from the pages they capture. Slugs stay unique across pages, so the last part of an address names the page: `[...path]` finds the page by it and redirects any other prefix to the page's own path. Moving a published page records redirects for it and every page beneath (`src/cms/hooks/publishing.ts`). Always build addresses with `docPath()`.
- Search discovery is enabled by default in production; model-training crawlers are denied by default. Search Strategy can change either policy independently.
- Published slug changes create redirects. IndexNow notifications are best-effort after publication/deletion and never block editing; the key is served at the site root as `/<key>.txt` (`src/proxy.ts`), so it covers every page and robots.txt doesn't block it, and `INDEXNOW_KEY` must be 8 to 128 letters, digits or dashes. Entity graph: one Person `@id` per team member (`personId`), shared by their page, post authors and the organisation's founders and employees; the home page's Organization adds `founder`, `employee` and `knowsAbout`; addresses, local business hours and position, areas served and service kinds come from Site settings and Services (`src/cms/fields/entity.ts`); pages name their `primaryImageOfPage`, and the sitemap lists each page's content images. A Video section's VideoObject takes its poster as `thumbnailUrl` (YouTube's own thumbnail otherwise); a Vimeo video without a poster isn't listed, and the page checks say to add one.
- The pre-publish panel checks the current form's values and separates blockers, warnings and recommendations. Invalid titles/slugs/sections are also rejected on publish server-side. Factual review is advisory and requires human judgment; this is not a claim-verification engine.
- "Publish later" queues a `publishSite` job (`src/lib/scheduled-publish.ts`); Payload's per-document `schedulePublish` only updates the workspace. Local development has a minute worker; hosted jobs run on an authenticated endpoint. The Preview worker was verified through explicit invocation. Automatic timed execution requires a production scheduler; minute-level Vercel Cron requires a suitable plan and never runs on Preview deployments.

## Enquiries

Contact and Form sections post to `/api/forms/[id]` (`contact` for the built-in Contact form, or a Forms collection ID), rendered by `SiteForm`. It accepts JSON or a plain form POST (so it works without JavaScript), checks origin, a hidden trap field, a minimum fill time, Turnstile when configured and atomic per-sender and site-wide rate limits. `SiteForm` renders Turnstile itself (Cloudflare's explicit API), so the check also appears on forms reached by client navigation, is removed with the form and is renewed after a failed send (an answer is accepted once). The route validates against the released form definition, stores a Form Submission and sends optional SMTP notifications and signed webhooks (`X-DesignOS-Signature-256` signs the time with the body, for replay protection). Submissions are readable by admin/editor roles only and never enter releases or AI context.

## AI toolkit

- `scripts/ai.mjs` + `scripts/ai-client.ts`: restricted CMS bridge (connect, check, context, request, health) for `live` (the live site over HTTPS with an owner-approved key), `local`, and on older installer sites `production` (read-only) and `installer-preview-db`. Each database profile verifies its own database identity and account scope.
- `src/lib/ai-live/request.ts`: every AI read and write, local or live: read options, `describe` (`src/lib/ai-live/describe.ts`: a JSON Schema from the collection's own config, with each field's AI-writable flag from its field access, lockability and, for one record, its lock), and `batch` (up to 25 creates and updates in one transaction under the content lock, each checked and logged as a single write would be).
- `scripts/mcp.mjs`: dependency-free stdio MCP server wrapping the bridge, the section catalog/validator (`scripts/sections.ts`), site health (`src/lib/site-audit.ts`) and the crawler (`scripts/audit.ts` + `src/lib/audit/analyze.ts`). For local database profiles it keeps one `scripts/ai-client.ts serve` process per environment (`scripts/mcp-bridges.mjs`): signed in once, answering one JSON request per line, re-checking the AI account before each, replaced when code or env files change. Env files are read by `scripts/ai-env.mjs`, shared with the CLI. Other tools run the site's scripts through `scripts/mcp-run.mjs`, which stops one that takes too long and turns a failure into words; a tool that fails answers with `isError`, and a protocol mistake with a JSON-RPC error. Tests point the env folder, the live connection file and the context file at throwaway ones (`DESIGNOS_ENV_DIR`, `DESIGNOS_AI_LIVE_FILE`, `DESIGNOS_AI_CONTEXT_FILE`), so they never reach a developer's own database or connection.
- `scripts/fetch-image.mjs`: image import from an `https://` address, on the developer's computer rather than the site's server: public addresses only (each redirect checked), at most 20 MB, and only JPEG, PNG, WebP or AVIF by their bytes.
- `.claude/skills` and `.claude/agents`: Claude Code workflows and read-only specialist reviewers. See docs/AI_TOOLKIT.md.
- Discovery: robots.txt has separate groups for search engines, AI answer engines and AI training crawlers (`src/lib/search/crawlers.ts`); `/llms.txt` maps the release's indexable pages (the blog under Optional, with organisation details, contact and each language's copy) and `/llms-full.txt` gives services in full, the questions pages answer visibly (FAQ and Key answer sections) and citable facts, both in every published language through a proxy rewrite (`/fr/llms.txt`; `src/lib/llms.ts`, `src/lib/llms-data.ts`); IndexNow is notified with the changed paths when a release goes Live, not on workspace saves.

## Media and optional AI

- Brand identity is in Site Settings: main logo, inverse logo and browser icon reference the image library. The neutral header and metadata consume main logo/icon; the inverse logo is available for later design work.
- Font files are a separate authenticated upload collection with public read/file delivery, WOFF2/WOFF header and size validation, weight ranges and styles. Local files use ignored `font-files/`; hosted files use the existing persistent Blob adapter. Theme relationships select a family's faces for body/headings; shared `CustomFonts` and typography tokens render them in the website, composer and live Theme sample. Family names and file routes are derived safely, not accepted as raw CSS.
- START_HERE.md and AGENTS.md carry the AI workflow across tasks. The dashboard's handoff uses non-secret site-workspace.json repository/branch metadata. The starter exporter copies committed foundation files into a new folder and resets site-specific setup details; it does not copy data, secrets or hosting links or provision resources.

- Local media lives in ignored `media/`; Vercel requires a Blob token. Uploads preserve metadata, focal point and responsive sizes.
- **Blob files:**
  - Each upload's files go into a random folder (`_objectKey`, 32 hex characters). The server chooses it on upload and on file replacement, and nothing a client sends can choose or change it. The Blob store is public, so without this the address of an unreleased image would be guessable.
  - Visitors never see the folder: it is readable by staff only, and public pages drop it from release snapshots before rendering.
  - The site serves files through `/api/<collection>/file/<name>`. Visitors may load only files that a current Live (or open Preview) release shows. A released record's newer file stays private until a release shows it.
  - The folder is looked up from the record, or from the newest release for a file only releases still show. Server features (automatic alt text, content export) read files straight from storage.
  - Files stored before random folders keep their addresses. Vimeo stores videos; the CMS stores only references/posters/accessibility context.
- **Image addresses on the site are pinned to the release** (`releaseFiles` in `src/lib/release-cache.ts`). Font faces load from the release-pinned `/api/release-files/<release>/fonts/<name>` (the signed-in workspace uses `/api/fonts/file/<name>`); a font file is never stored again under the same name.
  - Edit Image (a new focal point or crop) stores a file again under the same name; on hosted sites it goes into a new folder. Payload's file route (`/api/media/file/<name>`) finds the folder through the workspace record, so it would serve the new file to a release that still shows the old one.
  - Pages therefore never receive that address for a released file:
    - **Preview** (and Live on a site without Blob) gets `/api/release-files/<release>/<collection>/<name>`. The route serves the file from the folder that release records, to visitors who may see that release (Live for everyone, Preview with access, any release for staff). Live's files are sent `immutable`.
    - **Live on a hosted site** gets the file's own Blob address in the release's folder (`liveFiles`), served from the Blob CDN. That reveals the folder of files Live shows, which are public anyway. A file that later leaves every release stays reachable at that address for as long as it is stored.
  - The signed-in workspace still uses Payload's route and sees the newest file.
  - Local development stores files without folders, so a re-crop there overwrites the file every release shows.
- **Images on pages:**
  - The optimizer sends AVIF or WebP.
  - Only the opening image is preloaded: the page header's image, or else the first section's (`ctx.aboveFold`).
  - Images blur up from a tiny placeholder stored with each upload (`src/cms/hooks/placeholder.ts`).
  - Sharing uses a 1200×630 crop around the focal point (the `social` image size).
- Images support editable alt text, decorative status, a per-use override, context and provenance/review status.
  - **`altSource` is decided by the media hook** (`src/cms/hooks/media.ts`), never taken from the client:
    - `manual`: written or confirmed by a person;
    - `ai-draft`: from the automatic suggestion or an AI account;
    - `needs-review`: empty;
    - `decorative`.
  - **AI accounts** can never make a description `manual`. A person confirms an `ai-draft` as it is by sending `altSource: 'manual'` (the **Confirm description** button).
  - **Imports** keep their exported source.
- `AIProvider` is server-only at runtime (`src/lib/ai/runtime.ts`). Nothing it returns is saved, approved or published without a person. With AI off, or a provider that fails, manual editing works as before. There are two providers:
  - **Anthropic** (`AI_PROVIDER=anthropic`, `src/lib/ai/anthropic.ts`): calls Anthropic's API with `@anthropic-ai/sdk` and `ANTHROPIC_API_KEY`.
    - **Model:** `AI_MODEL`, default `claude-opus-5-5` (owner decision, 2026-12-17).
    - **Request:** image descriptions ask for structured output (`{text, reason}`) at low effort, with refusal fallback (`fallbacks: "default"`) on models that support it.
    - **Caching:** the fixed instructions come first, with a cache breakpoint. They are cached once long enough for the model's minimum; prompts that add site context will be.
    - **Errors:** a refusal comes back as an empty suggestion, so a person writes the description.
  - **HTTPS contract** (`AI_BASE_URL`): any service answering `POST <AI_BASE_URL>/alt-text` with `{model,input:{image:{base64,mimeType},context,approvedFacts},rules}` and responding `{text,reason?}`. For suggestions it also answers `POST <AI_BASE_URL>/suggest` with `{model,input:{kind,instructions,context,schema,maxOutput,effort}}`, responding `{data,refused?}` where `data` matches `schema`.
- **Suggestions** (`src/lib/ai/suggest.ts` pure rules, `src/lib/ai/suggest-run.ts` server, `/api/ai-suggest`, `src/editor/Suggestions.tsx`):
  - **Kinds:** search title, search description, FAQs, internal links, structured data gaps, translation and claim check. Alt text stays with image descriptions.
  - **Who:** admins, editors and contributors.
  - **Input:** the AI gets the record's text as that person reads it, verified Approved Facts, the Search Strategy and, for links, a list of indexable records. Each suggestion cites fact IDs.
  - **Checks:** `checkSuggestion` re-checks every suggestion against the record when it is shown and again on Accept. A suggestion can only touch the fields its kind allows (`changeFor`).
  - **Accept:** writes through `runAIRequest` in live mode as the "AI — suggestions" account. It is saved as a draft with `expectedUpdatedAt`, logged in `designos_ai_changes` with the accepting person in the rationale, and undone from Overview → Changes by AI. Nothing is published.
  - **Paused or off:** with AI off the panel says so and the API answers 503; at a limit or cap it answers 429. Manual editing is unaffected.
- **Budgets** (`src/lib/ai/budget.ts`, `src/lib/ai/spend.ts`) are enforced atomically in PostgreSQL (`ai_usage`) across instances:
  - **Call limit:** `AI_DAILY_LIMIT` calls a day.
  - **Spend caps:** `AI_DAILY_BUDGET_USD` and `AI_MONTHLY_BUDGET_USD`, default $2 and $20 (owner decision), for providers that report usage (Anthropic). Spend is in millionths of a dollar, priced from `src/lib/ai/pricing.ts`. An unlisted model uses `AI_PRICE_INPUT`/`AI_PRICE_OUTPUT`, or the dearest listed rate.
  - **Per call:** the most it can cost is held against both caps before it runs. Afterwards the hold is replaced by what it cost; nothing is counted when the API answered with an error. Tokens are recorded too.
  - **At a cap:** AI pauses (uploads save without a suggestion; regeneration says the budget is used) and manual editing carries on.
- Automatic upload suggestions are best-effort. Regeneration returns a suggestion for review; it does not save or publish. Manual text is never silently replaced. Requests also have time, image-size and output-length limits.
- Provider interfaces exist for search performance, crawling, topics, web research and page performance. Full Search Intelligence UI/provider integrations belong to later phases and are not implemented here.

## Site health over time

- **Daily run** (`src/lib/health-runs.ts`): a Payload task (`checkSiteHealth`, queue `site-health`) is scheduled for 05:00 UTC through Payload's job scheduler. It runs whenever `/api/payload-jobs/run` is called, the same call as scheduled publishing. Each run:
  - checks the whole workspace (`loadSiteAudit` without a user, `src/lib/site-audit.ts`);
  - crawls Live with the audit crawler (`src/lib/audit/crawl.ts`, shared with `npm run audit`): 100 pages, 60 seconds, skipped while nothing is on Live;
  - stores the score, counts, crawl summary and alerts in `site-health-runs` (server-only access). Runs older than 400 days are removed.
- **Alerts** (`src/lib/health-alerts.ts`, pure):
  - Approved Facts past `reviewAt`;
  - broken links, both workspace links to paths that aren't pages and Live links answering 404 or 410. Each suggests a redirect to the page with the most words in common, unless the path already has a redirect;
  - images without descriptions;
  - thin records (under 150 words of their own text);
  - questions in the Search Strategy no page answers.
  - Alert keys are stable, so a run marks which alerts are new.
- **Where they show:**
  - Overview (`src/editor/HealthHistory.tsx`) shows the score, the change since the previous check, a trend of up to 60 checks (crosshair and arrow keys, with a table of recent checks), what the crawl found, and the alerts grouped by kind with links to fix them. A suggested redirect is added in one click, as the person, into the workspace; it reaches visitors with the next release.
  - New alerts appear in the bell for editors and administrators (`src/lib/notifications.ts`).
- **Run now:** `POST /api/site-health/runs` (editors and administrators, at most once a minute). History is at `GET /api/site-health/history`.

## Optimise

Overview → **Optimise** (`src/editor/Optimise.tsx`, `/api/optimise`, administrators and editors) makes safe fixes with the site's runtime AI, as one named batch of drafts. Owner decisions, 2026-12-17:

- **Planning** (`src/lib/optimise.ts`, pure, no AI) reads what the site audit reads, as the person. It plans, most useful first:
  - image descriptions for images that have none (not decorative ones);
  - search descriptions and titles outside 50–170 and 25–65 characters, or repeated;
  - FAQ answers on the page closest to each question clients ask that no page answers;
  - related links for services, case studies and posts that have none. Pages are left alone.
  - It covers indexable records only: not demo, template, private or excluded.
- **Running** (`src/lib/ai/optimise-run.ts`): a run is a row in `designos_optimise_runs` holding its plan. The page asks for one fix at a time (`action: step`), so a run fits any host's time limit and shows progress.
  - A short lease stops two tabs doing the same fix. Only one run is under way at a time.
  - Each fix re-checks the record first, and skips what a person has already fixed. It then asks for suggestions (`src/lib/ai/suggest.ts`, the same checks as the Suggest buttons) and accepts them through the AI change log as the suggestions AI account, with `expectedUpdatedAt`.
  - FAQ answers must cite an Approved Fact and match a question clients ask.
  - Image descriptions use the automatic-description call and are marked "Written by AI: check it".
  - **Up to 25** stops at 25 fixes; **everything** stops at 500.
  - When the AI's daily limit or spend cap is reached, the run pauses on that fix and continues when asked. If the AI service fails, it pauses too.
- **Reviewing:** every change carries the run's `batchId` and name (`designos_ai_batches`), and a rationale saying what was wrong.
  - **Changes by AI** shows the name, and `/admin/ai-changes?batch=<id>` lists just that batch, with **Undo all** and per-change Undo.
  - Nothing is published: the person saves a Preview and publishes.
- **Named batches** are open to the AI connection too: `batchName` on a live write (with a `batchId`) names its batch. `/designos-audit` applies its fixes this way.

## Search data

Google Search Console and Bing Webmaster Tools are fetched by the daily Site health run (`src/lib/search-run.ts`) and stored with it (`site-health-runs.search`):

- **Connections** (`src/lib/search-console.ts`, owner decision 2026-12-17):
  - **Google:** a service account. The run signs an RS256 assertion with its key and exchanges it at Google's token endpoint for a read-only `webmasters.readonly` token. There is no sign-in screen or OAuth app.
  - **Bing:** an API key.
  - Both are configured only in hosting, and neither key is ever returned to the browser.
- **Fetched** for the last 28 settled days (Search Console lags about two days):
  - Google totals, top 100 searches and pages, and sitemaps (errors, warnings, addresses);
  - URL Inspection for up to 20 indexable pages a day, never-inspected first, then the oldest, with earlier results kept;
  - Bing's searches and pages, summed from its daily rows, and its latest crawl day.
  - A refusal is stored as a plain sentence saying what to fix, and the rest of the run continues.
- **Gaps** (`src/lib/search-data.ts`, pure), from searches with at least 10 impressions on either engine, with brand searches (the company name) left out:
  - questions no page answers (`answers` from `src/lib/strategy-check.ts`) that the Search Strategy doesn't list;
  - other searches where the site averages past position 10 that aren't yet a strategy topic.
- **Shown** on Overview → **Search** (`src/editor/SearchPerformance.tsx`, from `GET /api/search-data`, signed in, not AI): connections and what to fix, totals, top searches, indexing, and the gaps.
  - **Add to Search Strategy** (`POST /api/search-data/strategy`, people who can edit) adds the line to _Questions clients ask_ or _Topics to be known for_ as that person. Nothing is added automatically.
  - Site health then tracks an added question like any other.
- **Local testing:** `SEARCH_DATA_STUB_ORIGIN` points the clients at stand-ins outside production (`npm run test:search` passes its own).

## Visits and page speed

First-party measurement on Live (`src/lib/measure.ts`, pure; `src/lib/measure-store.ts`, storage):

- **Collected:** `src/components/site/Measure.tsx` runs on Live pages only, while the Site Settings switch **Measure page speed and visits from AI assistants** is on (the default). It sends to `POST /api/measure` (same origin, `sendBeacon`, no cookies):
  - one visit per page;
  - on the first page of a visit only, the referrer and `utm_source`;
  - Core Web Vitals from `next/web-vitals` (LCP, INP, CLS, FCP, TTFB) with a phone/desktop class.
  - Visitors who send Do Not Track or Global Privacy Control aren't measured.
- **Reduced on the server:** the referrer and tag become one of ChatGPT, Perplexity, Claude, Copilot or Gemini, or nothing, and are then discarded. Paths lose their query and admin, API and preview paths count as "(other)". Each vital becomes a histogram bucket whose edges include Google's thresholds.
- **Stored as daily counts** only, in `designos_measurements` (day, path, kind, key, count), with an atomic upsert. Nothing identifies a visitor. A day holds at most 1,000 pages, so made-up addresses can't fill the table. Requests are throttled per sender (120 a minute, hashed). The daily Site health run removes counts older than 400 days.
- **Shown** on Overview → **Visits and page speed** (`src/editor/Measurements.tsx`, from `GET /api/measure`, signed in, not AI), covering the last 28 days:
  - visits from AI assistants, overall, by assistant and by page;
  - the 75th percentile of LCP, INP and CLS on phones and computers, rated Good / Needs improvement / Poor with a glyph and label;
  - pages whose 75th percentile isn't good, once they have at least 20 visits.

## Performance budgets and load

`npm run test:performance` (`tests/performance/lighthouse.spec.ts`, CI on Node 24 after the browser tests) measures Live on a production build. It runs Lighthouse 13.9.0 (the version the performance-auditor agent pins) on a phone with its standard simulated slow network.

- **Pages:** the home page, a page with every section, a service and a post.
- **Fonts:** the theme uses two bundled web fonts for the run.
- **Runs:** each page is measured three times, and the middle result counts.
- **Budgets:**

  | Measure                             | Budget       |
  | ----------------------------------- | ------------ |
  | Largest Contentful Paint            | under 2.5 s  |
  | Cumulative Layout Shift             | under 0.1    |
  | Total Blocking Time                 | under 200 ms |
  | JavaScript, compressed, all of it   | 185 KB       |
  | JavaScript beyond React and Next.js | 40 KB        |
  - "Beyond React and Next.js" means everything except the build's root files and React's streaming runtime (`.next/build-manifest.json`).
  - JavaScript counts each script's compressed body, without HTTP headers.
  - The owner set the JavaScript budgets in place of the roadmap's "about 150 kB", which React and Next.js alone (about 147 KB) leave no room for.

- **Fonts:** the upright file of each font must be preloaded. An italic loads when a page has italic text.
- **When a budget fails,** the report lists each page's largest scripts beyond React and Next.js.
- **Load smoke test** (`tests/performance/load.spec.ts`, autocannon 9.0.0, in the same command):
  - **A cached Live page:** the home page must be a cache hit. Then 20 connections for 10 seconds must have no errors, timeouts or non-2xx answers, at least 100 requests a second, and 99% within 500 ms. Locally it serves about 700 a second, 99% within 45 ms.
  - **The forms endpoint, flooded by one sender:** 10 connections for 10 seconds. Exactly 5 enquiries are kept (the per-sender limit); every other post gets 429. There are no errors or timeouts, 99% answer within 500 ms, and the site still answers afterwards.
  - The test clears the form limits and deletes its enquiries afterwards.
- **What reaches the browser.** Browser code must not import a module that brings large server-side data with it.
  - Interface text for every language (`src/lib/interface-text`) once reached every visitor through the global error page. That page now takes its look from `src/lib/coming-soon-style.ts`, which has no imports.
  - Visitors get only the phrases their page needs, already resolved, from the site layout. The composer provides English.
  - Cloudflare Turnstile (about 30 KB) loads when a form comes near the screen or a field gets focus, not with the page.

## Hosting separation

GitHub stores source and CI; Vercel runs Next/Payload; a managed PostgreSQL database stores content; Blob persists media. Each environment needs independent data, secrets and storage. `DATABASE_ENV` must match the deployment; preview refuses production-labelled data. This guard cannot detect intentionally mislabelled credentials: provisioning must supply genuinely separate resources.

See README for setup/deployment and OPERATIONS for recovery procedures and remaining external verification.

## Version 0.4 additions

- **Languages**: Payload field localization over a fixed list of supported codes (`src/lib/locales.ts`); Site Settings enables languages per site and `filterAvailableLocales` shows only those in the admin. Releases keep the main language at the top level and a complete body per extra language under `translations`, captured with fallbacks applied, so rendering is unchanged and older app versions can still read format 1. The proxy strips `/<code>/` and sets `x-designos-locale`; `siteCMS()` serves the matching body; metadata emits canonical and `hreflang` alternates; the sitemap lists every language.
- **Blog**: Posts and Categories collections, `/blog` (paginated), `/blog/category/<slug>`, `/blog/feed.xml`, BlogPosting data and a Posts section. Listings read every post once per request with only the fields they need (`select`; a release ignores it), then load the shown page in full (`src/components/site/Blog.tsx`). Post pages add reading time (`src/lib/reading-time.ts`), previous/next by date and related posts (chosen, else same category: `src/lib/blog.ts`). The feed is in date order with `content:encoded` (the body rendered by Payload's HTML converters, with links and images resolved like the page: `src/lib/rich-text-targets.ts`), `dc:creator`, `category` and an `enclosure`. Team members have a `slug` (made from the name, backfilled by migration `team_slugs`) and a page at `/team/<slug>` (ProfilePage + Person data) listing their posts. **Search**: each release body carries a `search` index made when it is saved (after the 8 MB check): its searchable records as `[collection, id]` and an inverted index of terms weighted title 6, summary 3, text 1 (`src/lib/search-index.ts`). Terms are folded (case, accents), lightly stemmed (English; plurals in French, Spanish, Portuguese, Italian and Catalan), and Chinese and Japanese are split into character pairs. Queries need every term; a term matches exactly, as the start of a longer word (4+ letters) or within one typo (two from 8 letters), and common English words are dropped. Titles, addresses and snippets come from the release's own records, so the index never repeats content. Releases without an index (older ones) get one built once per process; the signed-in workspace builds one from its drafts per search (`src/lib/site-search.ts`).
- **Forms**: a Forms collection (field builder), a Form section, and `/api/forms/[id]` for builder and Contact forms. Definitions are released; delivery settings (notifications, signed webhooks with private-address blocking, redirects) stay in the workspace and are human-only. Rate limits use an atomic Postgres upsert (`src/lib/rate-limit.ts`). Optional Cloudflare Turnstile.
- **Layout**: containers (Puck slots): Columns, and site sections that declare `slots`, nested at most three deep (`maxNesting`, `nestingProblems`; walked by `allSections`/`innerSections`/`slotsOf`), Reusable blocks (a collection plus a GlobalBlock section), page templates, motion presets, announcement bar, editable 404, password-protected pages (scrypt hashes; signed per-page cookie), generated share images (`/og`, text from the Live release only).
- **Sign-in**: Google OpenID Connect (PKCE, state, nonce, JWKS verification) for invited users, creating a native Payload session (`src/lib/auth/session.ts`), so logout and refresh behave normally. `PASSWORD_SIGN_IN` limits password login. Payload's hard lockout is off (`maxLoginAttempts: 0`; the retired `loginAttempts`/`lockUntil` columns are kept). Password guessing is throttled in `Users.beforeOperation`: 60 per address per 15 minutes, 10 per address and account per 15 minutes, and 30 per account per hour, keyed by a salted hash of the address typed. Google sign-in ignores those throttles. Every refused password sign-in (wrong password, unknown address, or an account `PASSWORD_SIGN_IN` excludes) gets the same answer, and a reset request for an excluded account succeeds silently without sending anything. Changing an email address or password over the API needs a session started in the last 15 minutes. The first administrator is created at `/setup` behind `DESIGNOS_SETUP_CODE` (16+ characters with some variety), throttled per address and capped at 30 attempts an hour across all addresses; anonymous first-user registration is blocked.
- **Access matrix** (`npm run test:access`, `tests/security/access-matrix.json`): what anonymous visitors and each role may do with every collection, global and field that has its own rule, generated from the config. A change to access fails CI until the snapshot is updated and reviewed with it. Rules that must hold whatever the snapshot says are asserted too: visitors only read; AI never deletes or changes accounts, releases, the audit log or enquiries; reviewers create and delete nothing; contributors delete nothing; only people set reviews, sign-offs, citability and verification.
- **Job schedule** (`src/cms/job-stats.ts`): Payload's own `payload-jobs-stats` global records when each scheduled task last ran, and by default anyone who can use the admin could change it, which could quietly stop scheduled publishing, backups and health checks. Only administrators read it through the API and nobody changes it there; the scheduler uses the database directly.
- **Cross-site requests** (`tests/e2e/origin-sweep.spec.ts`): every route that changes something refuses a foreign `Origin`, except Payload's REST API (a cookie counts only from the origins in `csrf`), `/api/ai/connect` (no session) and `/api/ai/request` (the AI key only). The sweep finds the routes itself, so a new route without the check fails it.
- **Two-step sign-in** (`src/lib/auth/two-factor.ts`, `src/cms/auth/two-factor-endpoints.ts`, `/two-factor`): every person who signs in with a password also enters a code from an authenticator app (TOTP, RFC 6238, `src/lib/auth/totp.ts`).
  - **Where it is enforced.** Payload's own session check is wrapped (`requireSecondFactor`, installed from `onInit`; startup fails if Payload renames the strategy). A person's session counts only with a signed `designos-2fa` cookie naming that session's ID. Until then, every API call treats the browser as signed out, and `src/proxy.ts` sends staff pages to `/two-factor?next=…`. The cookie only routes; the CMS check is what protects.
  - **Who needs it.** Google sign-in marks its session at once, because Google asks for its own second step. AI connection accounts are exempt: they sign in with their own credentials or key, under the AI limits.
  - **First sign-in.** The person scans a QR code and confirms one code. They then get ten one-time recovery codes.
  - **Across a rotation of the site secret.** Authenticator secrets are sealed (AES-256-GCM), and recovery codes keyed, with keys derived from the site secret. Reading tries the current key, then any earlier secret kept for reading (`readKeys` in `src/lib/keys.ts`): `PAYLOAD_SECRET_PREVIOUS`, the stored `payload-previous`, and in a code preview the live site's secret. A secret opened with an earlier key is sealed again with the current one at that sign-in. Nothing is signed with an earlier secret. When no key opens it, the person is told to ask an administrator, and `npm run users:reset-two-factor` covers a site where nobody can sign in.
  - **Storage.** Secrets are encrypted with AES-256-GCM and a key derived for the purpose. Recovery codes are stored as keyed hashes. These fields are hidden from the API and nobody can write them through it.
  - **Codes count once.** A code from a step at or before the last accepted one is refused, with one step of clock drift either way. The SQL update that accepts a code or recovery code is also the check that nobody used it first.
  - **Throttling.** Code attempts are limited per account and per address.
  - **Account screen.** People make new recovery codes after a recent sign-in. Administrators reset someone's setup, which ends their sessions. `npm run two-factor:reset -- <email>` is the break-glass for a site's last administrator.
- **Enquiry retention** (`src/lib/enquiry-retention.ts`):
  - **Period.** Enquiries are kept for the period an administrator sets in Site Settings → Enquiries: 12 months by default, or 3, 6, 24, 36 months, or until deleted. AI accounts and editors cannot change it.
  - **Removal.** Older ones are removed when a new enquiry arrives and when staff open Overview, at most hourly per server. Each removal is one audit-log entry, without contents or addresses.
  - **Existing sites.** Sites that existed before the update remove nothing for 30 days (`enquiryRetentionFrom`, set only by the migration). Administrators' Overview says how many will go and when.
  - **Deletion on request.** Staff (administrators and editors) delete everything one person sent from the enquiries list (`/api/form-submissions/from-person`). It matches the address in the email field, any case, or as a whole answer, never a longer address containing it. They find first, then confirm. The audit log records the count, not the address. Staff can also delete single enquiries.
- **Stale edits** (`src/editor/composer-backup.ts`, `keepWhatTheFormCannotEdit` in `src/cms/protection.ts`):
  - **Composer conflicts.** The composer saves with the version it opened at. A newer save elsewhere returns 409 with that version, and the composer offers keep mine (saving again against it) or load theirs, without a reload.
  - **The browser backup** is in `localStorage`. It holds one copy per record and language, with the version it was based on; it is written on each change and removed on save or discard, and ignored after 7 days. A restored backup saves against its own version, so newer work still raises the conflict choice.
  - **The record form** (Page settings, Block settings…) sends back every field it loaded, including the sections and `protection`, which it never edits. A REST save carrying an older `updatedAt` than the latest draft gets those two from the latest draft instead. Without that, it would put older sections back, or be refused as a change to the locks. The in-process API (AI bridge, imports, seed) and version restores are unaffected.
- **Composition repair** (`src/editor/registry/diagnose.ts`, `src/editor/CompositionRepair.tsx`):
  - **Never opened empty.** The composer opens a stored composition only when it is valid, or when nothing is stored yet. An invalid one never opens as empty, which would let Save overwrite the page.
  - **The repair screen** names each failing section, with readable problems. It offers **Repair**, which resets only the invalid settings, including inside containers at any depth, to the type's starting values and drops unknown settings, when that makes the section valid. It also offers **Remove this section**, and **Repair the structure** for whole-page problems: things stored beside the sections, and repeated section IDs.
  - **In a reusable block,** a nested reusable block can only be removed.
  - **Saving.** Choices apply to a working copy, which is saved through the usual composer endpoint, with its stale check, only once everything is valid.
  - **The record screen** says how many sections need repair, and the Page-settings form cannot save an invalid composition (the field validator).
- **Undoing AI additions** (`undoAIChange` in `src/lib/ai-live/changes.ts`, `allUses` in `src/lib/references.ts`). Each logged AI write records the `updatedAt` it produced.
  - **Refused when edited since.** Undoing an addition deletes the record, so it is refused when the record was saved after the AI's last logged write to it. Entries logged before 1.0 fall back to comparing `updatedAt` with `createdAt`.
  - **Refused while still used.** It is also refused while any content record or setting refers to the record, in any of the site's enabled languages, through relationships, uploads, rich text or section props.
  - **Not counted as uses:** saved releases, which keep their own copies of files, and logs, accounts and counters.
- **AI connection key expiry** (`src/lib/ai-live/expiry.ts`): the live AI connection's key lasts 90 days from approval or renewal.
  - **Expired keys** sign in nobody (`src/cms/auth/api-key-guard.ts`). A key without a date counts as expired; the update that introduced expiry gave working keys 90 days.
  - **Reminders** start 14 days before. Overview → AI editing asks administrators to renew, and editors to ask one. Every administrator is emailed once, the next time the AI uses the key. The AI tool's status carries a `warning` for the person.
  - **Renewal** is one click by an administrator, also after expiry. The key stays the same, it gets another 90 days, and the renewal is in the audit log.
  - **The date** is set only by the server: nobody sets it through the API.
- **Security alerts** (`src/lib/security-alerts.ts`): when someone becomes an administrator (except the site's first) or an AI tool is connected:
  - **Email.** Every administrator is emailed, the new one included, when email is set up.
  - **Overview.** The audit-log entry is marked as an alert and appears on administrators' Overview for 14 days, with a link to the audit log.

  The audit log also records AI connection requests refused, disconnections and changes to AI editing.

- **Signed-in sessions** (`src/lib/auth/sessions.ts`, `src/cms/auth/session-endpoints.ts`, `src/editor/SessionsPanel.tsx`):
  - **Where.** The account screen lists the person's sessions: the device, the time of sign-in, the method (password, Google or setup) and, on hosted sites, the network address.
  - **Signing out.** Any one session can be signed out, or all of them, or all but this one. Administrators see and sign out anyone's sessions from that person's account.
  - **How it works.** Payload's own session rows (`users_sessions`) decide whether a token works, so signing out deletes the row and the token stops at once, on every server. The `session-details` collection holds only the description, is closed to the API, and loses rows for ended sessions at the person's next sign-in.
  - **Audit.** Each sign-out is in the audit log.
- **Audit log** (`src/lib/audit`, `src/cms/collections/AuditLog.ts`; Administration → Audit log): one entry, with who, when and from where, for each security-relevant action:
  - **Sign-ins.** Password sign-ins, refused sign-ins, two-step codes (entered, refused, set up, recovery codes) and Google sign-ins.
  - **Accounts.** Accounts created, role changes, password changes and resets, and two-step resets.
  - **Publishing.** Previews saved, publishing and unpublishing.
  - **Sign-offs.** Approvals, locks and their removal (the explicit controls; an edit's automatic approval stamp is not an entry), "claims checked" ticks and fact verification.
  - **Imports and deletions.** Each import's start and end, demo-content removal, and every record a person or AI connection deletes.
  - **Who can see it.** Administrators only. Nobody can create, change or delete entries through the API. Entries written during a change join its transaction, so a change that fails leaves none.
  - **What it holds.** Summaries name records but never hold secrets or enquiry contents (enquiries are named by number). Network addresses are recorded only when the host vouches for them (`clientIP`).
  - **Retention.** Entries older than 12 months are removed, at most hourly, when a new one is written.
- **Breached passwords** (`src/lib/auth/breached-password.ts`, the Users `beforeOperation` hook): a new password found in known data breaches is refused, with the reason, wherever a person sets one: creating an account, changing or resetting a password, `/setup` and `BOOTSTRAP_PASSWORD`.
  - **What leaves the server.** Only the first five characters of the password's SHA-1 hash go to Have I Been Pwned's range API, which answers with every breached hash sharing them, padded with decoys. The password itself never leaves.
  - **Service down.** If the service cannot be reached within 4 seconds, the password is allowed and a warning is logged, so nobody is ever locked out by it.
  - **Scripts.** Accounts created by scripts through the local API are not checked unless they ask to be (`context.checkBreachedPassword`).
  - **Testing.** `PWNED_PASSWORDS_URL` points the check at another server.
- **Hosting**: `src/lib/env-defaults.mjs` derives environment labels from Vercel and `CRON_SECRET` from the site's own database credentials (`PAYLOAD_SECRET` is kept in the site's database, `src/lib/site-secret.ts`); `scripts/vercel-build.mjs` migrates each deployment's database before building; the Design OS updates Action opens update pull requests (`scripts/upgrade.mjs latest --pr`), and its install job merges one when an administrator clicks **Install update** on Overview (`scripts/install-update.mjs`; `src/lib/site-updates.ts` keeps the site's start-the-update key sealed in `designos_update_access`, outside the CMS, and both judge readiness with `src/lib/update-readiness.mjs`).
- **Assets**: releases keep only media and fonts that released content references; anonymous visitors can read only those (Live or Preview), and internal media fields are staff-only.
- **Admin**: the Overview dashboard (`src/editor/Dashboard.tsx`, `/api/dashboard`), new-page and invite dialogs, a refreshed stylesheet (`src/styles/admin-refresh.css`) and a standalone composer layout.

## Package decisions

Core versions are pinned in package.json and package-lock.json. Payload packages all use 3.96.0 (which requires Next.js 16.4.5 or later and Node 22.23.5+/24.22.3+/26.13.1+); Next.js 16.5.1 and Puck 0.24.3 were checked against official compatibility documentation and package peer requirements. React 19.3.1 and sharp 0.35.6 include current fixes. `qrcode` 1.5.4 (MIT) draws the two-step sign-in QR code on the server; the one-time codes themselves use Node's crypto, with no package. ESLint 9 is retained because the current Next.js lint plugins do not yet accept ESLint 10; revisit when their peers support it. Embedded Postgres is local development tooling only. Remaining transitive audit findings are documented in docs/OPERATIONS.md.

## Decision records

Longer architectural decisions live in `docs/adr/`. [ADR 0001](adr/0001-core-as-an-npm-package.md) evaluates publishing core as an npm package. It is not for 1.0: each site stays a full repository, with its own code in `src/site`.
