# Operations and recovery

## Environment isolation

Application releases include both the public website and Payload admin. Test code changes on a feature-branch Preview, review the checks, merge it; the production deployment migrates the Production database during its build (unless `DESIGNOS_AUTO_MIGRATE=false`; the Design OS product repository itself migrates only with `DESIGNOS_AUTO_MIGRATE=true`) and then serves the reviewed code. A Production build stops while an update's conflict copies are unresolved (`npm run check:conflicts`), and a code Preview checks that the code reads all of the copied content (`scripts/check-content.ts`), so an update whose sections don't fit the site's content fails its Preview. Do not merely assign the production domain to a Preview instance connected to preview data.

The code release does not transfer CMS records or Blob objects. After launch, routine content work belongs in the Production CMS with draft/preview/publish for versioned documents. All forms save to the workspace. The Production CMS creates a frozen whole-site Preview, then explicitly publishes that reviewed release to Live. Globals no longer change Live immediately. For initial launch, move content with the built-in transfer: `npm run content:export` in the database it was built in, then **Overview → Import content** on the live site, as an administrator. It recreates records and files with every reference remapped to the new IDs, lands everything in the workspace (nothing is published or pre-approved), and is safe to repeat. It never transfers accounts, enquiries, releases or the Preview/Live pointer. Provision production users separately. Vercel limits each uploaded file in an import to 4 MB. Never overwrite a populated Production database with a Preview snapshot as part of a routine release.

Separate preview and production PostgreSQL databases, database users, Blob stores, Payload secrets, cron secrets and optional AI provider credentials. Never copy production connection strings into local/preview settings. The app rejects known environment-label mismatches; operators must also verify the actual resource identities.

Use deployment protection for hosted previews. Never disable it to simplify testing. Preview noindex/crawler blocking is defense in depth, not authentication. Uploaded media is intended for public website delivery: do not upload confidential material to this public media library.

## Recovery plan

Before a production launch, enable managed PostgreSQL point-in-time recovery with the chosen provider and confirm the retention period meets company requirements. Recommended baseline: 7-day PITR plus daily encrypted logical backups retained for 30 days, stored separately from the live account. Design OS makes those daily backups itself once they are set up (see Backups below). This policy is a launch prerequisite, not a claim that backups have already been configured.

Blob paths are `<random folder>/<filename>`; the folder is the record's `_objectKey`, and files stored before 1.0 sit at the top level. To find a file, look up its record (or, for a deleted record, the release that shows it). The nightly backup copies media files to the backup store and keeps them, including files later deleted from the site (see Backups below); their metadata is in the database backup. A database restore alone does not restore deleted Blob objects: copy them back from the backup store. Restrict destructive storage permissions to administrators.

To recover: restore database and media into a new isolated environment, apply any forward migrations required by the selected code revision, run admin/public/media smoke tests, then change environment bindings under a maintenance window. Keep the original resources intact until validation completes.

Payload versions recover previous content edits. Restore and review a version, then publish. Deleted-record recovery requires backups. Code rollback uses the prior known-good Vercel deployment. Do not roll code back across an incompatible schema change: prefer a forward fix, or restore a matching database snapshot and media backup into new resources. Generated DOWN migrations can drop data; run them only on disposable test databases unless an explicitly reviewed recovery plan calls for them.

## Scheduled publishing

**Publish later** (in the status bar's Publish to Live confirmation) puts the current Preview on Live at a chosen time (`src/lib/scheduled-publish.ts`).

- **What it does:** it queues a `publishSite` job, stored in PostgreSQL. When the job is due and something runs the site's jobs, it publishes exactly the Preview release that was scheduled, as the person who scheduled it, in the normal publishing transaction (audited, search engines notified).
- **What stops it:**
  - It does nothing if Live changed after scheduling, or if that person can no longer publish.
  - Publishing, restoring or unpublishing by hand cancels a waiting schedule.
  - Scheduling again replaces it.
- **What people see:** the status bar shows the schedule with **Cancel scheduled publish**. If the time passes by more than 5 minutes and the job hasn't run, the bar says the scheduler may not be set up. If a scheduled publish didn't happen, the bar says why for three days. The audit log keeps every step.
- **Older document schedules:** scheduled document changes, from older versions, only update the workspace. They never release the site.
- **Optimise:** Overview → Optimise needs the runtime AI (`AI_ENABLED`, see docs/ARCHITECTURE.md, "Media and optional AI"). Each fix is one AI request within the daily call limit and the spend caps. A run pauses when a cap is reached and continues on **Continue**. Runs are kept in `designos_optimise_runs`; their changes are in Changes by AI like any AI change.
- **Search data:** the daily check also fetches Google Search Console and Bing Webmaster Tools, once they're connected in hosting (both optional, read-only). Overview → **Search** then shows clicks and impressions, top searches, indexing and the searches no page serves yet.
  - **Google:**
    1. In Google Cloud, enable the _Google Search Console API_, create a service account and download a JSON key.
    2. Put the whole key in `GOOGLE_SEARCH_CONSOLE_CREDENTIALS` (as is, or base64).
    3. In Search Console → Settings → Users and permissions, add the service account's email with **Restricted** permission.
    4. If the property is a domain property, set `GOOGLE_SEARCH_CONSOLE_PROPERTY=sc-domain:example.com`. Otherwise it is the site's address with a trailing slash.
    - Each day the check asks Google about up to 20 pages, oldest first (Google allows 2,000 a day).
  - **Bing:** in Bing Webmaster Tools → Settings → API access, create an API key and put it in `BING_WEBMASTER_API_KEY`. Set `BING_WEBMASTER_SITE` only if the verified site isn't the site's address.
  - **When something is wrong:** if Google or Bing refuses, Overview says what to do (for example, which email to add to Search Console). The rest of the check still runs.
  - **Never shown:** the keys never appear on Overview or in any response.
- **Visits and page speed:** Live measures page speed and visits from AI assistants by itself (`/api/measure`, no cookies, no consent needed), shown on Overview. Turn it off in Site Settings → Analytics & cookies. Counts are kept 400 days; the daily check removes older ones.
- **Daily Site health check:** every day at 05:00 UTC the same scheduler runs the Site health check (`src/lib/health-runs.ts`). It checks the workspace, crawls Live as visitors see it (up to 100 pages within a minute), and keeps the result for about 13 months as history and trends on Overview. New alerts reach editors and administrators in the bell. Editors and administrators can also run it by hand from Overview, at most once a minute. Until something runs the jobs, Overview says no checks have run yet.
- **Scheduled sections:** a section can show only from or until a moment. Each time Live changes, a job is queued for every future start or end in it (the soonest 50, within a year). That job renders the cached Live pages again then. Without a scheduler they catch up within the hour, at Live's hourly regeneration.

**Something must run the jobs.** It calls `GET /api/payload-jobs/run?allQueues=true` with `Authorization: Bearer <CRON_SECRET>`; administrators may call it too, and anyone else is refused. Set `CRON_SECRET` explicitly (a long random value) in the hosting's Production environment. If it isn't set, the site derives one that a scheduler can't know. Local development (`SITE_ENV=local`) runs jobs every minute by itself.

| Hosting                  | How to run the jobs                                                                                                                                                                           | When it publishes                                                                  |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Vercel Pro or Enterprise | Add `"crons": [{ "path": "/api/payload-jobs/run?allQueues=true", "schedule": "* * * * *" }]` to the site's `vercel.json`. Vercel Cron sends `CRON_SECRET` itself and runs only in Production. | Within a minute or so                                                              |
| Vercel Hobby             | Vercel Cron runs at most daily here, and a deployment with a more frequent cron fails, so use the GitHub workflow below (or any cron service that can send the header).                       | Usually within 5–15 minutes; GitHub can run scheduled workflows late at busy times |
| Other hosting            | A system cron or the platform's scheduler running the same request every minute.                                                                                                              | As often as it runs                                                                |

For Vercel Hobby, save this as `.github/workflows/scheduled-jobs.yml` in the website's repository. Then add the repository variable `DESIGNOS_SITE_URL` (for example `https://www.example.com`) and the repository secret `CRON_SECRET`, with the same value as in Vercel. Until the variable is set, the workflow doesn't run.

```yaml
name: Scheduled jobs
# Runs this site's timed jobs, such as scheduled publishing (docs/OPERATIONS.md).
on:
  schedule:
    - cron: '*/5 * * * *'
  workflow_dispatch:
permissions: {}
jobs:
  run:
    if: vars.DESIGNOS_SITE_URL != ''
    runs-on: ubuntu-latest
    timeout-minutes: 5
    steps:
      - name: Run due jobs
        env:
          SITE_URL: ${{ vars.DESIGNOS_SITE_URL }}
          CRON_SECRET: ${{ secrets.CRON_SECRET }}
        run: |
          test -n "$CRON_SECRET" || { echo 'Add the CRON_SECRET repository secret.'; exit 1; }
          curl --fail-with-body -sS --max-time 120 -A designos-scheduler \
            -H "Authorization: Bearer $CRON_SECRET" \
            "${SITE_URL%/}/api/payload-jobs/run?allQueues=true"
```

GitHub turns off scheduled workflows in a public repository after 60 days without commits; re-enable it on the Actions tab. Before relying on it, schedule a test publish a few minutes ahead and check that it happens.

## Search onboarding / legacy URL inventory

Before later content migration, create a CSV inventory with: `old_url,title,content_type,new_slug,action,source_note,approved`. Inventory the supplied site's sitemap and linked public URLs; review important URLs using first-party traffic/search data when available. This foundation intentionally does not contain an unrestricted remote crawler/importer.

For each URL, preserve its path or create a reviewed internal Redirects record. Import content into the matching structured collection, attach evidence/source notes and keep it as draft. Verify titles, summaries, canonical destinations, media/alt text, relationships and redirects. Test a sample of preserved, redirected and removed URLs for 200/308/404, then inspect sitemap/robots. Inferred facts stay unverified until a company user confirms them.

## Email and enquiries

Set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` and optionally `SMTP_FROM_NAME` per environment to enable password-reset email and enquiry notifications (any SMTP provider, for example your email host, Resend, Postmark or SES). Notifications go to `FORM_NOTIFY_EMAIL`, or the Site Settings email when that is empty. Without SMTP, enquiries are still stored under **Enquiries** and email content is only logged. Test by submitting a Contact section form after each deployment configuration change.

Enquiries are personal data. Only admin/editor accounts can read them (AI accounts cannot). They are not part of site releases or AI context exports. Define a retention period with the owner and delete old enquiries; include the table in backups and data-subject requests. The form stores a salted hash of the sender's network address for rate limiting only (five messages per ten minutes), never the address itself. Only an enquiry's status and internal notes can be changed; what the visitor sent and how it was delivered are fixed.

**Checking webhook deliveries.** Each delivery carries `X-DesignOS-Signature-256: t=<unix seconds>,v1=<hex>`. The `v1` value is the HMAC-SHA256, keyed with the form's webhook secret, of `<t>.<raw body>`. Recompute it and compare in constant time. Then refuse a delivery when `t` is more than 5 minutes from your clock, so a captured request can't be replayed. The older `X-DesignOS-Signature: sha256=<hex>` (body only, no time) is still sent for receivers set up before 1.0; move them to the new header.

```js
const [t, v1] = header.split(',').map((part) => part.split('=')[1])
const expected = crypto.createHmac('sha256', secret).update(`${t}.${rawBody}`).digest('hex')
const valid =
  Math.abs(Date.now() / 1000 - Number(t)) < 300 &&
  crypto.timingSafeEqual(Buffer.from(v1), Buffer.from(expected))
```

**Reporting security problems.** `/.well-known/security.txt` (RFC 9116) names `SECURITY_CONTACT` (an email address or `https://` URL), or the Live Site Settings email when that is unset. A site with neither publishes no file.

## Credentials and accounts

Secrets remain in ignored local environment files and encrypted hosting variables. Do not paste them into issue trackers or docs. Remove temporary bootstrap credentials after first hosted login. Rotate secrets if exposed. Password reset email requires SMTP (above); otherwise an administrator resets passwords.

**Two-step sign-in.** Everyone who signs in with a password sets up an authenticator app at their next sign-in, and enters its code from then on. Google sign-in uses Google's own two-step check instead. Someone who has lost their phone:

- signs in with one of their recovery codes (choose "Lost your phone?" on the code screen), then sets up the new phone: an administrator resets them, or they make new codes from their account screen;
- or asks an administrator, who opens their account and chooses **Reset two-step sign-in**. This signs them out everywhere; they set it up again at their next sign-in.

**Enquiry retention.** Enquiries are removed automatically after the period in **Site Settings → Enquiries** (12 months unless an administrator changes it). Removal happens when an enquiry arrives or staff open Overview, at most hourly. A site that existed before this feature removes nothing for 30 days after the update, and Overview tells administrators how many will go. For a request to delete someone's data, use **Delete a person's enquiries** above the enquiries list. Notification emails and webhooks already sent elsewhere are outside the site: delete those copies there too.

**AI connection keys** last 90 days. From 14 days before, administrators see a reminder on Overview and are emailed once, when the AI next uses the key. **Renew for 90 days** keeps the same key working. An expired key returns "not valid any more" to the AI tool until someone renews it.

**Security alerts.** A new administrator (except the first) or a new AI connection emails every administrator and shows on administrators' Overview for 14 days. Without email (`SMTP_HOST`), Overview and the server log still show it. An unexpected alert means: remove the access, sign the account out everywhere, and read the audit log around that time.

**Signed-in sessions.** If an account may have been taken over, open it in **Users** and choose **Sign this person out everywhere**: every session stops at once. Then reset its password, and its two-step sign-in if the authenticator may be lost too. People can do the same for themselves on their account screen.

**Audit log.** Administrators see who signed in (and who was refused), published, approved or locked content, changed accounts and roles, imported and deleted in **Administration → Audit log**. Nobody can edit or delete entries, and they are kept for 12 months. To investigate a suspected break-in, filter by **Who** or **Action**; network addresses appear on hosted sites.

**Breached passwords.** A password that has appeared in a known data breach is refused when someone sets it, with the reason. Only a fragment of the password's hash is sent to Have I Been Pwned; the password never leaves the site. If that service is down, passwords are allowed and the server logs `Breached-password check unavailable`. A breached `BOOTSTRAP_PASSWORD` creates no account (the log says why): use `/setup` or choose another.

If the only administrator has lost both their phone and their recovery codes, someone with the site's database address runs `npm run two-factor:reset -- their@email` (the same access migrations need).

**HSTS preload.** Production sites always send HSTS for two years, including subdomains. To join browsers' preload lists, first confirm that every subdomain of the domain (mail, intranet, older sites, other hosts) works over HTTPS. Then set `HSTS_PRELOAD=true`, redeploy, and submit the domain at hstspreload.org. Leaving the list takes months: remove the variable, then request removal there.

**Third-party scripts.** The Content Security Policy runs only scripts that carry the page's nonce, or that such scripts load. To add a script (a chat widget, a booking tool), load it with `next/script` and pass the nonce from the server (see AI_SITE_CONTRACT.md). Never paste an inline `<script>` snippet. If a browser console shows "Refused to …" or a "Content Security Policy" error, the script was added without the nonce.

## Secrets

**The site secret (`PAYLOAD_SECRET`)** signs sessions. It also encrypts and indexes the AI connection's key, and every purpose-specific key is derived from it with HKDF (`src/lib/keys.ts`): page-password cookies, Google sign-in state, Preview share links, the AI key while connecting, throttling hashes, and the encryption of two-step secrets and recovery codes. It comes from one of two places:

- **An explicit `PAYLOAD_SECRET`** (installer sites and local development set one per environment). This always wins.
- **Otherwise, the site's own database** (table `designos_secrets`, `src/lib/site-secret.ts`). The first start creates it: a new site gets 48 random bytes (64 base64url characters). A site created before 1.0, which derived its secret from the database address, keeps that same value, so updating signs nobody out. From then on, changing the database password or address has no effect. A code preview (a copy of the database) signs with its own secret derived from the stored one, so nothing it signs is accepted by the live site.

**Keep the previous secret when you rotate.** Two-step sign-in stores each person's authenticator secret encrypted, and their recovery codes as keyed hashes, with keys derived from the site secret. The previous secret is kept for reading those only: it signs nothing, so everything it signed still stops working. Each authenticator secret is encrypted again with the new key at its owner's next sign-in (`src/lib/keys.ts` `readKeys`). Without the previous secret, nobody with two-step sign-in can sign in.

**Rotate the site secret** if it may have been exposed:

1. Explicit secret: in the hosting settings for Production, set `PAYLOAD_SECRET_PREVIOUS` to the current value, then set a new `PAYLOAD_SECRET` (32+ random characters). Stored secret: in the database console, keep the current value and then replace it:

   ```sql
   INSERT INTO designos_secrets (name, value) SELECT 'payload-previous', value FROM designos_secrets WHERE name = 'payload'
     ON CONFLICT (name) DO UPDATE SET value = EXCLUDED.value;
   UPDATE designos_secrets SET value = replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '') WHERE name = 'payload';
   ```

2. Redeploy, so every running instance picks it up.
3. Expect these effects:
   - everyone is signed out. Two-step sign-in keeps working, so people sign in as usual;
   - the AI connection must be connected again (`npm run ai:connect -- live <site>`);
   - visitors re-enter page passwords;
   - Preview share links stop working, so make new ones;
   - sign-ins and AI connection requests that were in progress must be started again.
4. If the secret may have been exposed, ask everyone to choose **Make new recovery codes** on their account. Recovery codes are keyed hashes and can't be redone without the codes, so old ones work only while the previous secret is kept. Once everyone has signed in and made new codes, remove the previous secret (`PAYLOAD_SECRET_PREVIOUS`, or the `payload-previous` row).

**If the previous secret was lost**, people see "Your two-step sign-in can't be checked since the site's secret was changed". An administrator who can still sign in, for example with Google, chooses **Reset two-step sign-in** on each account. If nobody can, run `npm run users:reset-two-factor -- --email person@example.com` with the site's database address (as for `npm run backup:restore`). It resets that person's two-step sign-in and ends their sessions, so they set it up again at their next sign-in. The audit log records it as an alert.

A code preview reads with the live site's stored secret as well as its own, since its copy of the database was encrypted with it. It still signs only with its own secret.

**Rotate database credentials** (Neon) whenever you need to. With a stored or explicit site secret, nothing else changes. `CRON_SECRET`, if you haven't set one, is derived from the database address and changes with it, so set it explicitly if a scheduler uses it.

## Backups

Every night at 03:30 UTC the site backs itself up into a separate, private Vercel Blob store (`src/lib/backup/`; owner decision 2026-12-17). The jobs scheduler runs it (see Scheduled publishing above), like the daily Site health check.

- **What is backed up:**
  - **The whole database.** It is taken from one consistent snapshot, compressed, and encrypted to your public key, as `db/daily/<date>.dosbk`. The first backup of each month is also kept as `db/monthly/<month>.dosbk`.
  - **Media files** from the site's own Blob store that aren't copied yet, under `media/`. Up to 500 a night, so a large library catches up over a few nights.
- **What is kept:** the newest 30 daily and 12 monthly database backups; older ones are removed. Media copies are kept, including files later deleted from the site.
- **Who can read them:**
  - **The site can't.** It holds only the public key, so it can write backups but not read them.
  - **The private key stays with you, offline.** Anyone with the backup store alone can't read them.
  - **Without the private key no backup can be restored.** Keep two copies, for example in a password manager and on an encrypted drive.
- **Status:** the site's status (`/api/status`) reports the last good backup and whether the latest one failed, and the fleet opens an issue when there has been none for two days.

**To set up:**

1. Run `npm run backup:keys` on your own computer. It writes the private key to `designos-backup-private-key.txt`, readable only by you and never printed, and prints the public key. Move the private-key file somewhere safe and offline.
2. In Vercel, create a new Blob store with **Private** access, for this site's backups only. Don't connect it to the project, because that would replace the site's own `BLOB_READ_WRITE_TOKEN`. Copy its read-write token.
3. In the site's Production environment, set:
   - `DESIGNOS_BACKUP_BLOB_TOKEN` to that token (a secret);
   - `DESIGNOS_BACKUP_PUBLIC_KEY` to the public key.

   Then redeploy.

4. The next night's run makes the first backup. To check it sooner, an administrator can run the jobs (`/api/payload-jobs/run?allQueues=true`) after 03:30 UTC.

**Restore drill.** Do this after setting up, and then every few months. It restores into a new database and never touches the live site.

1. Make a new, empty database, for example a Neon branch with no data, or a new Neon database.
2. Set `DATABASE_URL` to it, then run `npm run migrate`. Use the Design OS version the backup was made with, or a later one: the drill says if it needs a later one.
3. Check the backup opens:

   ```
   DESIGNOS_BACKUP_BLOB_TOKEN=<backup store token> npm run backup:restore -- --key-file <private key file> --check
   ```

   It opens the newest daily backup. To choose one, add `--from db/daily/2026-12-18.dosbk`, or use `--file <a downloaded copy>`.

4. Restore it: run the same command without `--check`.

The drill refuses:

- a database that holds the live site's record;
- a database that already has content;
- a backup that was changed, cut off, or encrypted to another key.

Everything is restored in one transaction, so a failed restore leaves the database as it was. To recover for real, point a new deployment at the restored database. Copy the media back from the backup store's `media/` folder to the same paths in the site's Blob store.

## Server errors

When the site's server fails a request, it records the error in the site's own database (`src/instrumentation.ts`, `src/lib/error-log.ts`; owner decision 2026-12-17). This covers a page that fails to render, an API route that throws, or a form or button action that fails.

- **Where to see them:** Overview → **Server errors**, for editors and administrators, lists the last 7 days.
  - Each group shows what failed, where, how often, and when it last happened.
  - Errors are grouped by fault: varying numbers, addresses and ids are masked, so one fault is one row however often it happens.
  - New errors, and errors marked fixed that come back, reach editors and administrators in the bell.
- **Mark fixed:** use it once a fix is live. The group leaves the open list, and comes back with a notification if the error happens again.
- **What is kept:** the error's type, message (up to 500 characters), the first 12 lines of its stack, the path without its query, the method and the route. Nothing about the visitor is kept: no cookies, headers, query strings or addresses. Groups not seen for 90 days are removed by the daily check.
- **Sentry (optional):** set `SENTRY_DSN` to a Sentry project's DSN to also send each error there, with the same details and the deployment's commit as its release. Recording never waits more than a few seconds for either, and never changes what the visitor sees.

## Fleet

To keep an eye on several Design OS sites, set up a fleet repository (`fleet/README.md` in the Design OS repository; owner decision 2026-12-17).

- **Uptime and status.** Every 10 minutes it checks each site's `/api/status`:
  - Anyone gets only `{"ok": true}`, or 503 when the site cannot reach its database. That is enough for any uptime monitor.
  - A request signed with the fleet's key gets the site's Design OS version, commit, deployment, database, applied and pending migrations, whether a release is Live, and its latest health check. The answer is signed by the site.
  - Each site needs `DESIGNOS_FLEET_PUBLIC_KEY`, which is the fleet's public key, not a secret. The site signs with a key derived from its own signing secret, so rotating that secret changes the key, and the fleet asks you to confirm the new one.
- **Problems** open a GitHub issue per site in the fleet repository and close it when fixed: down, database, unsigned, key changed, pending migrations, no recent or failing health check, no recent backup, or an older Design OS. The fleet repository's status page lists every site, with its open update pull requests and last Production deployment.
- **Urgent updates.** The fleet's **Fleet update** workflow starts every site's Design OS update workflow at once, which prepares and tests the update. Each site's administrators still install it, from their Overview.

The fleet can only read status and start update workflows; it cannot change a site.

## Dependency audit

**Lockfile.** Regenerate `package-lock.json` with npm 10 (`npx --yes npm@10 install --package-lock-only --ignore-scripts`). Node 22 ships npm 10, which rejects a lockfile written by npm 11 or 12 (their optional-peer handling differs) with "`npm ci` can only install packages when your package.json and package-lock.json are in sync". A lockfile from npm 10 is accepted by npm 10, 11 and 12. CI's Node 22 job catches a mismatch.

CI fails when `npm audit --omit=dev --audit-level=high` reports anything, and in the Design OS repository a weekly **Dependency audit** workflow opens an issue when a new high or critical advisory appears, so a patched release can go out to every site. CodeQL also scans the code on every pull request.

Two transitive advisories are fixed with npm `overrides` in package.json, because their parents pin vulnerable versions: `happy-dom` 21.0.4 (used by Lexical and Puck's rich-text HTML conversion) and `zod` 4.6.7 inside `@vercel/cli-config` (pulled in by `@vercel/blob` → `@vercel/oidc`). Remove each override once its parent depends on a fixed version.

The remaining audit chain is moderate: Payload's migration tooling → drizzle-kit → deprecated esbuild-kit → esbuild 0.18 (a development-server advisory). The app never runs the esbuild-kit development server. Keep migration tooling confined to trusted environments and update when Payload/Drizzle replace the dependency. ESLint 9 is retained for Next plugin peer compatibility.

## Preparing a Design OS release

The version lives in `package.json`. `npm run version:set -- x.y.z` writes it everywhere else that records it:

- the lock file;
- `designos-release.json`;
- `installer/package.json`;
- `installer/release.json` (its version and tag);
- the installer link in `docs/NEW_SITE.md`.

`npm test` (`tests/unit/version.test.ts`) fails while any copy disagrees, and `npm run version:check` lists them.

Review the AI crawler lists for every release. After the version changes, `tests/unit/crawlers.test.ts` fails until the review is done. To review:

1. Check the vendors' pages listed in `crawlerReview.sources` (`src/lib/search/crawlers.ts`) for new, renamed or retired user agents.
2. File each in the right group: answer engines or training. Both groups are separate from ordinary search engines, which follow the `*` group.
3. Set `crawlerReview` to the new version and today's date.

Every site's robots.txt follows these lists once it updates.

`npm run release:notes` drafts the notes since the latest tag (or `-- <from> <to>`). It lists every migration the release adds, each marked as adding to the database or as **removing or changing stored data**. Destructive ones get a warning with the `DESIGNOS_CONFIRM_DESTRUCTIVE` value. A release-format change is noted too. Write the owner-facing summary at the top. Tagging, publishing a release and moving `stable` need the owner's approval.

## Release verification record

Record actual database and storage identifiers, deployment URLs, migration run, admin login, upload/redeploy persistence, draft/public separation, scheduled job execution, rollback exercise and the person approving promotion. Do not mark Phase 3 hosted acceptance complete based on configuration files alone.

## Manual deployment (without the Deploy Button or installer)

Default topology is GitHub → Vercel with separate managed PostgreSQL and Blob stores for Preview and Production. Production deploys from `main`; feature branches deploy to Preview. Never merge a preview branch just to inspect it.

1. Push the repository to a private GitHub repository and import it into Vercel as Next.js (the build command comes from `vercel.json`: `npm run vercel-build`).
2. Provision separate PostgreSQL databases (Neon recommended, with preview branches) and Blob stores for Preview and Production. Never reuse a production connection in preview.
3. Configure `.env.example` keys per environment. Hosted defaults derive `SITE_ENV`/`DATABASE_ENV` from Vercel's environment and `CRON_SECRET` from the database credentials (`src/lib/env-defaults.mjs`); `PAYLOAD_SECRET` is kept in the site's database (see Secrets); explicit values always win. Preview requires `DESIGNOS_PREVIEW_DATA=branch` (or explicit `DATABASE_ENV=preview`) so it can never run against production data.
4. Migrations run during each deployment's build, after `next build` succeeds, against that deployment's own database (`scripts/vercel-build.mjs`). Set `DESIGNOS_AUTO_MIGRATE=false` to run `npm run migrate` from a controlled terminal instead.
   - **Only expand-only migrations.** During a production build the previous deployment keeps serving, and a failed deploy leaves it in place, so migrations must be expand-only (see Migrations below).
   - **One at a time.** Migrations run under a Postgres advisory lock, so two deployments never migrate at once. A waiting build gives up after 15 minutes with a clear message.
   - **Production checks before migrating.** In production, when a site's database has migrations to apply, the build first:
     - stops for any pending migration that declares itself `destructive`, until `DESIGNOS_CONFIRM_DESTRUCTIVE` lists its name;
     - backs the database up to a Neon branch `designos-before-<commit>-<time>`. This needs `NEON_API_KEY` and `NEON_PROJECT_ID`; the last 5 are kept, and the branches have no compute.

     If the backup can't be made, the deployment stops and the live site is unchanged. `DESIGNOS_SKIP_BACKUP=<first 7+ characters of the commit>` skips it for that commit only. A new site's first deployment (an empty database) needs neither check.

5. Create the first administrator at `/setup` (with `DESIGNOS_SETUP_CODE`), or temporarily with `BOOTSTRAP_EMAIL` and `BOOTSTRAP_PASSWORD` (16+ characters), removed after first start.
6. Test a Preview: sign in, upload an image, save and publish a test page, redeploy, and confirm the upload persists. Preview must send noindex headers.
7. Timed jobs (scheduled publishing): set `CRON_SECRET` and a scheduler for your plan, as in [Scheduled publishing](#scheduled-publishing). Test before relying on it.

Keep `.vercelignore`: the Vercel CLI does not apply every Git exclusion when uploading local source. Vercel's Hobby plan is for non-commercial use; company websites need a Pro team.

## Migrations

Schema push is **off by default** everywhere. After changing schemas: `npm run generate:types`, then `npm run payload -- migrate:create descriptive_name`; inspect and commit the migration and snapshot, and test it against a disposable database. A hand-written migration needs a snapshot too: generate one after it, keep the snapshot, and make its statements idempotent. Then `npm run check:schema` (also in CI) passes. Without one, the next migration a site generates repeats the hand-written change and fails. `DB_PUSH=true` is a local-only development shortcut and must never be used with hosted data. When a generated migration drops columns that hold content, add statements that copy the data first (see `src/migrations/20260930_000113_localization.ts`). If migration generation asks "created or renamed?" questions, split the change so each migration only adds or only removes columns.

Migrations are **expand-only** (`src/lib/migration-safety.mjs`; `npm run test:migrations` checks every file in CI):

- **Allowed:** adding tables, nullable or defaulted columns, enum values and indexes; dropping indexes or constraints; copying data.
- **Not allowed:** dropping, renaming or retyping tables, columns or types; making a column required; deleting rows.

Remove a column in a later release, once no deployed code reads it. A migration that must be destructive exports `export const destructive = { reason: '…' }`. Update pull requests then warn about it, and production holds it for a backup and a person's confirmation. The two pre-1.0 destructive migrations (0.4's localization, 0.5's ordering) are annotated.

## Local development on Windows

Sandboxed execution may prevent Node from resolving the current OS account; run the local database and Payload tools in a normal terminal. Keep `npm run db:local` running in its own terminal window: if the process that started PostgreSQL goes away, the server can stop accepting connections; stop it and start it again.
