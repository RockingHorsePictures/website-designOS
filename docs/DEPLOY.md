# Install, set up and update your website

This takes about fifteen minutes and needs no software on your computer: just a free [GitHub](https://github.com) account and a [Vercel](https://vercel.com) account. (Company websites need Vercel's Pro plan; the free Hobby plan is for personal, non-commercial sites.)

## 1. Deploy

Click **Deploy with Vercel** in the [README](../README.md). The button installs the latest stable release. Vercel will:

1. Copy Design OS into a new private repository in your GitHub account.
2. Create a hosting project.
3. Add a **Neon Postgres** database and a **Blob** store for images. Accept both when asked. In the Neon step, keep **Preview** switched on. Every proposed change to your site's code (for example an update) is built as a private test copy called a _code preview_, and this gives each one its own copy of the database, so testing never touches your live site.
4. Ask for **DESIGNOS_SETUP_CODE**. Use 16 or more random characters, for example from your password manager. (If you forget, the setup page suggests one.) You'll type it once in step 3; it stops anyone else claiming your new site first, and wrong guesses are limited.

The first deployment prepares the database and builds the site. Your address shows **Coming soon** until you publish. It answers with 503 (temporarily unavailable), so search engines wait instead of indexing it.

## 2. Finish two settings

1. **Separate test data.** Without this, code previews (including update pull requests) stop with a message instead of building. That's safe, but you couldn't review updates.
   1. At [vercel.com](https://vercel.com), open your project and click **Environment Variables** in the left sidebar.
   2. In the form at the top: **Key** `DESIGNOS_PREVIEW_DATA`, **Value** `branch`. Under **Environments**, tick **Preview** only (untick Production and Development). Click **Save**.
   3. **Do this before step 2, or together with it:** switch on Neon's preview branching. Without it, previews use your live database, so the setting above would let previews change live data. The Deploy Button doesn't always switch it on.
      - In your project's left sidebar, click **Storage**, then click your Neon database (its name starts with `neon-`).
      - In the database's left sidebar, click **Projects**. On your project's row, click the **⋮** menu at the far right and choose **Update Project Connection**.
      - In the **Configure** window, under **Create Database Branch For Deployment**, tick **Preview** only. Leave **Production** unticked, or every live deploy would start from a fresh database copy. Leave everything else unchanged, and click **Save Changes**.
   4. As a safety net, every code preview checks that it isn't using the live database, when it is built and again when it starts. If it is, or if its database has no record of the live site (Production has never been deployed, or was last deployed before Design OS 0.4.2), it stops before changing anything and says how to fix it: usually, redeploy Production once.
2. **Allow automatic updates.** In GitHub, open your new repository → **Settings** → **Actions** → **General** → tick **Allow GitHub Actions to create and approve pull requests** → **Save**. After step 3, also click **Turn on automatic updates** on your admin Overview, and set up one-click updates when Overview first offers an update (see [Updates](#updates)). Vercel's copy of Design OS leaves out GitHub's workflow folder, so this opens GitHub with the update workflow filled in. Click **Commit changes**.

## 3. Create your administrator

Open `https://<your-site>.vercel.app/setup`. Enter the setup code, your company name, your name and email, and choose how you'll sign in. You'll land in your workspace at `/admin`. The setup page stops working once an administrator exists.

## 4. Optional: Sign in with Google

1. In [Google Cloud Console](https://console.cloud.google.com/apis/credentials), create an **OAuth client ID** of type **Web application**.
2. Under **Authorised redirect URIs**, add `https://<your-domain>/api/auth/google/callback` (one line per address you use, including the `.vercel.app` one).
3. In Vercel, add `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` (Production), then redeploy (**Deployments** → latest → **Redeploy**).
4. Optional: `GOOGLE_ALLOWED_DOMAIN=yourcompany.com` allows only your Google Workspace accounts.

Only people you invite (**Overview → Invite a teammate**) can sign in; Google never creates accounts by itself. Once everyone uses Google, set `PASSWORD_SIGN_IN=admins`. Passwords then work only for administrators, as a fallback if Google is unavailable. Overview reminds administrators until it is set. `off` turns passwords off entirely.

Wrong passwords never lock an account. Repeated guesses are slowed instead: ten tries per account from one network, and thirty an hour across networks. Sign in with Google is never blocked by them.

## 5. Email

Password resets, invitations and enquiry notifications need an email service. Any SMTP provider works: your email host, Resend, Postmark, Amazon SES and others. Add these in Vercel (Production):

| Variable            | Example (Resend)                                                                                                                  |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `SMTP_HOST`         | `smtp.resend.com`                                                                                                                 |
| `SMTP_PORT`         | `587`                                                                                                                             |
| `SMTP_USER`         | `resend`                                                                                                                          |
| `SMTP_PASSWORD`     | your API key                                                                                                                      |
| `SMTP_FROM`         | `website@yourcompany.com` (a verified sender)                                                                                     |
| `SMTP_FROM_NAME`    | `Acme website` (optional)                                                                                                         |
| `FORM_NOTIFY_EMAIL` | where enquiries go (optional): the contact form's, before the Site Settings email; other forms', when the form names no addresses |

Without email, enquiries are still stored under **Enquiries** in the admin.

## 6. Your domain

Vercel → project → **Settings → Domains** → add your domain and follow the DNS instructions. Then set `NEXT_PUBLIC_SERVER_URL=https://yourdomain.com` (Production), add the domain to your Google redirect URIs if you use Google sign-in, and redeploy.

## Spam protection (optional)

Forms already use a hidden trap field and rate limits. For stronger protection, create a free [Cloudflare Turnstile](https://www.cloudflare.com/products/turnstile/) widget for your domain and add `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` in Vercel. Every form then shows a quick check that visitors rarely notice.

## Updates

Every day your repository's **Design OS updates** Action checks for a new release and, if there is one, prepares it as a pull request and tests it. An administrator then installs it from the admin Overview with one click (below). It checks that the release is a commit on Design OS's main branch and runs that release's own updater without write access. A second step opens the pull request and closes any older update pull request it replaces. If GitHub doesn't let the Action open pull requests, the run fails and says so: allow it in **Settings → Actions → General → Allow GitHub Actions to create and approve pull requests**, then run it again. What each pull request does:

- Before opening the pull request, the update job installs the updated code and runs its type check and unit tests; the results are at the end of the pull request (❌ marks it "needs review"). Vercel then builds a code preview of the updated site on its own database copy. The build checks that every page and reusable block, and your current Live and Preview, still fit the updated sections, and fails (listing what wouldn't show as saved) if not. Open the preview from the pull request and look around. It's read-only and shows a **Code preview** banner, because nothing saved there would be kept. Content is always edited at your live address's `/admin`.
- **Install** it from Overview (or merge the pull request yourself) to update your live site. The database is backed up and then updated during that deployment.
- Files you (or your AI) customised are never overwritten. When an update changed one of them too, it's merged automatically where possible: `package.json` entry by entry (your packages stay), the lock file regenerated, and text files where the edits don't overlap. Database migrations a site added itself are kept too: the migration list is rebuilt, and new schema snapshots are merged with the site's own tables, including the site's own snapshots made after the release's. When an update upgrades Payload and your site has its own migrations, the pull request asks you to run `npm run check:schema` after merging: a newer Payload can expect more of your own tables, such as an index. The generated `payload-types.ts` and admin import map are regenerated from your code rather than merged, and left for review only if that fails. Only genuinely overlapping edits are left for review: the pull request lists them and saves the new version beside yours as `<file>.designos-upstream`. Ask Claude Code to "merge the Design OS update conflicts" before merging. Until they're merged and the `.designos-upstream` files deleted, the pull request's tests fail and your live site isn't updated (it keeps running as it is). If you merge it anyway, the next update offers those changes again, so a fix is never lost.

**Installing from Overview.** Administrators see the update on the admin Overview: being prepared, being tested, ready, or needing attention (and why). When it's ready, **See the preview** opens the tested copy and **Install update** installs it. **Check now** asks GitHub to look for a release straight away. Nobody else sees the panel, and AI connections can't install.

The first time, Overview asks for an **update key**: a GitHub fine-grained token for your site's repository alone. **Open GitHub's form** fills it in (Actions: read and write, so it can start the updates workflow; Pull requests, Commit statuses and Deployments: read-only, so Overview can show the update's progress). Under **Repository access**, choose **Only select repositories** and pick your site's repository, then **Generate token**, copy it, and paste it into Overview. The site checks the key before saving it, stores it encrypted, and never shows it again. The key can't change code: **Install update** starts the workflow's install job, and that job, with GitHub's own short-lived token, checks the update again (no conflicts, tests and preview passed, nothing that removes data, nothing changed since) and merges the pull request. Overview reminds you before the key expires; paste a new one then. Each saved, removed or used key is in the audit log and in the security alerts.

Updates that conflict with your changes, fail their tests or remove data are never installed from Overview: their pull request says what to do. If your repository protects its main branch (required reviews, for example), GitHub refuses the merge, and Overview links to the run that says so: merge the pull request yourself.

**Sites from before 1.0.1** have an older updates workflow without the install job. After the 1.0.1 update is merged, Overview shows one more step: **Copy the new workflow**, **Open it in GitHub**, select everything in the file, paste, and **Commit changes**. GitHub doesn't let automated updates change workflow files, so this step is by hand.

To check without Overview, open **Actions → Design OS updates → Run workflow**.

**Database backups before updates.** Before a production deployment changes the database, it saves a copy as a Neon branch named `designos-before-<commit>-<time>`. The last 5 are kept. This needs two settings in Vercel → your project → **Settings → Environment Variables** (Production):

- **`NEON_API_KEY`**: in Neon (Vercel → Storage → your database → **Open in Neon**), go to **Account settings → API keys** and create one.
- **`NEON_PROJECT_ID`**: Neon → your project → **Settings**. Vercel's Neon integration may already have added it.

Without them, a deployment that changes the database stops before changing anything, and your live site keeps running as it is. The build log says what to add. To restore, open the backup branch in Neon and use **Restore** (or reset your main branch from it).

**Updates that remove data.** Rarely, an update must remove or change stored data. Its pull request says so, and the production deployment stops before changing anything until you confirm. Check the backup, then add `DESIGNOS_CONFIRM_DESTRUCTIVE` with the migration names the pull request gives, and redeploy. Remove the setting afterwards.

## Work on the site with Claude Code

For design and development you'll need [Node.js](https://nodejs.org) 22.23.5 or later in 22, 24.22.3 or later in 24, or 26.13.1 or later, [Git](https://git-scm.com) and [Claude Code](https://claude.com/claude-code) on your computer. Then:

```sh
git clone https://github.com/<you>/<your-site>.git
cd <your-site>
npm ci
npm run ai:connect -- live https://<your-site>   # you approve it in the admin
cp .env.example .env                 # optional: local database for trying new sections (README → Develop locally)
npm run db:local                     # keep running in its own terminal
npm run migrate && npm run seed      # neutral demo content, local only
```

Open the folder in Claude Code and approve the `design-os` tools ([AI_TOOLKIT.md](AI_TOOLKIT.md)). Claude reads your live site's content and approvals and works on code in a branch, whose code preview you review before merging. When you want it to edit content too, switch on **Overview → AI editing** (for a day or a week). Its changes then appear in your workspace as drafts, listed under **Changes by AI** with Undo, and nothing is visible until you **Save to Preview**. No database credentials are needed on your computer.

**Moving a large batch of content built locally** (for example everything made while designing a new site). Ask Claude to run `npm run content:export`. It saves a `.zip` bundle in `.designos/` with the pages, records, settings and images. Then, on your live site, sign in as an administrator, choose **Overview → Import content** and pick the bundle. You'll see what will be added and updated before anything changes. Everything lands in your workspace: review it, then **Save to Preview** and **Publish to Live**. You can import an updated bundle again later. It updates what the first import created instead of duplicating it.

## Languages

Add languages in **Site Settings → Additional languages**. Translated pages appear at `/<code>/…` (for example `/fr/about`); untranslated fields show your main language. The main language is English unless you set `DESIGNOS_DEFAULT_LOCALE` (for example `fr`) **before** your first deployment.

## Other ways to install

- **Guided local installer** (creates everything from your computer; needs Node.js 22, 24 or 26 (see above) and Git): [NEW_SITE.md](NEW_SITE.md).
- **Clean starter export** for developers: also in [NEW_SITE.md](NEW_SITE.md).
- **Manual hosting setup**: [OPERATIONS.md](OPERATIONS.md#manual-deployment-without-the-deploy-button-or-installer).

## Settings reference

| Variable                                                               | When                     | Purpose                                                                                                                                                                                                                       |
| ---------------------------------------------------------------------- | ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DESIGNOS_SETUP_CODE`                                                  | Required on hosted sites | Protects the one-time `/setup` page: 16+ random characters                                                                                                                                                                    |
| `DATABASE_URL`, `BLOB_STORE_ID` (or `BLOB_READ_WRITE_TOKEN`)           | Added by Vercel          | Database and image storage                                                                                                                                                                                                    |
| `DESIGNOS_PREVIEW_DATA=branch`                                         | Preview only (step 2)    | Confirms code previews use separate database copies                                                                                                                                                                           |
| `NEXT_PUBLIC_SERVER_URL`                                               | With a custom domain     | Your site's address for links, sitemaps and sign-in                                                                                                                                                                           |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`                             | Optional                 | Sign in with Google                                                                                                                                                                                                           |
| `GOOGLE_ALLOWED_DOMAIN`                                                | Recommended with Google  | Only accounts on your Google Workspace domain can sign in (invitations are still required)                                                                                                                                    |
| `PASSWORD_SIGN_IN`                                                     | Optional                 | `all` (default), `admins` or `off`                                                                                                                                                                                            |
| `TRUSTED_PROXY=1`                                                      | Self-hosting only        | Trust `X-Forwarded-For` from your own proxy for rate limits. Not needed on Vercel; without it, self-hosted sites share one rate-limit bucket                                                                                  |
| `SMTP_*`, `FORM_NOTIFY_EMAIL`                                          | Recommended              | Email                                                                                                                                                                                                                         |
| `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`                           | Optional                 | Stronger spam protection                                                                                                                                                                                                      |
| `HSTS_PRELOAD`                                                         | Optional                 | `true` adds `preload` to HSTS, so the domain may be submitted to browsers' HTTPS-only lists. Every subdomain must then use HTTPS, including ones hosted elsewhere, and removal takes months                                   |
| `SECURITY_CONTACT`                                                     | Optional                 | Where people report security problems (`/.well-known/security.txt`); defaults to the Site Settings email                                                                                                                      |
| `DESIGNOS_DEFAULT_LOCALE`                                              | Before first deploy      | Main content language (default `en`)                                                                                                                                                                                          |
| `PAYLOAD_SECRET`, `CRON_SECRET`                                        | Leave blank              | Created automatically (the site secret is kept in your database; see docs/OPERATIONS.md#secrets); set only if a developer asks you to                                                                                         |
| `DATABASE_POOL_MAX`                                                    | Leave blank              | Database connections each server instance keeps (5 on Vercel, 10 elsewhere)                                                                                                                                                   |
| `DESIGNOS_AUTO_MIGRATE=false`                                          | Leave blank              | Only if a developer manages database changes by hand                                                                                                                                                                          |
| `GOOGLE_SITE_VERIFICATION`, `BING_SITE_VERIFICATION`, `INDEXNOW_KEY`   | Optional                 | Search engine tools (verification codes can also go in Site Settings). `INDEXNOW_KEY`: 8 to 128 letters, digits or dashes (a UUID works); served at `/<key>.txt`                                                              |
| `GOOGLE_SEARCH_CONSOLE_CREDENTIALS`, `GOOGLE_SEARCH_CONSOLE_PROPERTY`  | Optional                 | Search Console data on Overview: a service account's JSON key (add its email in Search Console as a Restricted user); the property if it isn't the site's address, e.g. `sc-domain:example.com`. See OPERATIONS → Search data |
| `BING_WEBMASTER_API_KEY`, `BING_WEBMASTER_SITE`                        | Optional                 | Bing Webmaster Tools data on Overview (Settings → API access in Bing); the site if it isn't the site's address                                                                                                                |
| `AI_ENABLED`, `AI_PROVIDER=anthropic`, `ANTHROPIC_API_KEY`, `AI_MODEL` | Optional                 | Automatic image descriptions through Anthropic's API. `AI_MODEL` defaults to `claude-opus-5-5` ([ARCHITECTURE.md](ARCHITECTURE.md#media-and-optional-ai))                                                                     |
| `AI_DAILY_BUDGET_USD`, `AI_MONTHLY_BUDGET_USD`, `AI_DAILY_LIMIT`       | Optional                 | Spend caps (default $2 a day and $20 a month) and calls a day (default 30). When one is reached AI pauses; editing by hand carries on                                                                                         |
| `AI_BASE_URL`, `AI_API_KEY`                                            | Optional                 | Instead of Anthropic: your own AI service implementing the HTTPS contract                                                                                                                                                     |

## Good to know

- **Password-protected pages** hide their text, title and description from visitors without the password and from search engines. Images placed on them are served like any released image, so anyone with an image's exact address can open it. Don't use page passwords for confidential images or documents.
