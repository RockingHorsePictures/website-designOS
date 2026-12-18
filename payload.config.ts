import { publishSiteTask } from './src/lib/scheduled-publish'
import { refreshLiveTask } from './src/lib/schedule-refresh'
import './src/lib/env'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildConfig } from 'payload'
import { breachedMessage } from './src/lib/auth/breached-password'
import { postgresAdapter } from '@payloadcms/db-postgres'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { vercelBlobStorage } from './src/cms/storage/vercel-blob-oidc'
import { rowLabels } from './src/cms/row-labels'
import sharp from 'sharp'
import { Users } from './src/cms/collections/Users'
import { Pages } from './src/cms/collections/Pages'
import { Media } from './src/cms/collections/Media'
import { Fonts } from './src/cms/collections/Fonts'
import { CaseStudies, Services, TeamMembers, Clients } from './src/cms/collections/Content'
import { ApprovedFacts, Redirects } from './src/cms/collections/Search'
import { Navigation, SiteSettings, Theme, SearchProfile } from './src/cms/globals'
import { AIUsage } from './src/cms/collections/AIUsage'
import { SiteHealthRuns } from './src/cms/collections/SiteHealthRuns'
import { healthCheckTask } from './src/lib/health-runs'
import { backupSiteTask } from './src/lib/backup/run'
import { Releases, Publication } from './src/cms/collections/Releases'
import { AuditLog } from './src/cms/collections/AuditLog'
import { SessionDetails } from './src/cms/collections/SessionDetails'
import { recordCollectionActivity, recordGlobalActivity } from './src/lib/activity'
import { auditRecords } from './src/lib/audit'
import { protectCollection, protectGlobal } from './src/cms/protection'
import { readOnlyAI } from './src/cms/access'
import { canEdit, canPublish } from './src/lib/roles'
import { codePreview } from './src/lib/code-preview'
import { FormSubmissions } from './src/cms/collections/FormSubmissions'
import { Forms } from './src/cms/collections/Forms'
import { Posts, Categories } from './src/cms/collections/Blog'
import { Blocks } from './src/cms/collections/Blocks'
import { orderable } from './src/cms/fields/ordering'
import { isOrderedCollection } from './src/lib/ordering'
import { defaultLocale, enabledLocales, supportedLocales } from './src/lib/locales'
import { nodemailerAdapter } from '@payloadcms/email-nodemailer'
import { siteOrigin } from './src/lib/urls'
import { restrictAPIKeySignIn } from './src/cms/auth/api-key-guard'
import { requireSecondFactor } from './src/lib/auth/two-factor'
import { requireAIBridge } from './src/cms/ai-bridge'
import { applySiteSecret } from './src/lib/site-secret'
import { guardPreviewDatabase } from './src/lib/database-identity.mjs'
import { siteCollections } from './src/site/collections'
import { siteGlobals } from './src/site/globals'
import { withoutReleaseFlag } from './src/lib/site-registry'
import { lockJobStats } from './src/cms/job-stats'
import { testCoverage } from './src/cms/test-coverage'

const dirname = path.dirname(fileURLToPath(import.meta.url))
// A code preview checks it is not on the live database before anything reads or writes it: again
// at start, not only at build, so a preview whose database connection changed after it was built,
// or one on a database with no record of the live site, stops here.
await guardPreviewDatabase()
// PAYLOAD_SECRET from the environment, or the one kept in this site's database.
await applySiteSecret()
if (!process.env.PAYLOAD_SECRET || process.env.PAYLOAD_SECRET.length < 32)
  throw new Error('Set PAYLOAD_SECRET to at least 32 random characters.')
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required.')
if (process.env.DATABASE_ENV === 'production' && process.env.SITE_ENV !== 'production')
  throw new Error('Non-production app cannot use production data.')
if (process.env.VERCEL_ENV === 'preview' && process.env.DATABASE_ENV !== 'preview')
  throw new Error(
    'Code previews need their own database. Enable Neon preview branches for this project, then set DESIGNOS_PREVIEW_DATA=branch for the Preview environment (see docs/DEPLOY.md).',
  )
if (
  process.env.VERCEL_ENV === 'production' &&
  (process.env.DATABASE_ENV !== 'production' || process.env.SITE_ENV !== 'production')
)
  throw new Error('Vercel production requires explicitly configured production resources.')
// Blob stores connect with a read-write token (older stores, the installer) or, when connected
// by the Deploy Button, a store ID plus the deployment's OIDC identity.
const blobToken = process.env.BLOB_READ_WRITE_TOKEN
const blobStoreID = blobToken ? undefined : process.env.BLOB_STORE_ID
if (process.env.VERCEL && !blobToken && !blobStoreID)
  throw new Error(
    'Hosted media requires persistent Blob storage. In Vercel, open Storage, create a Blob store and connect it to this project, then redeploy.',
  )

export default buildConfig({
  i18n: {
    translations: {
      en: {
        general: { livePreview: 'Side-by-side view', exitLivePreview: 'Close side-by-side view' },
        version: {
          publish: 'Save',
          publishChanges: 'Save',
          unpublish: 'Move to draft',
          aboutToUnpublish:
            'Move this document to draft? This does not change the Live site. Use Include in site releases to exclude it from the next Preview.',
        },
      },
    },
  },
  secret: process.env.PAYLOAD_SECRET,
  // Field-level translations. Every supported language exists in the schema; Site Settings →
  // Additional languages decides which ones editors see and the website publishes.
  localization: {
    locales: supportedLocales.map((l) => ({
      code: l.code,
      label: l.label,
      ...(['ar', 'he'].includes(l.code) ? { rtl: true } : {}),
    })),
    defaultLocale,
    fallback: true,
    filterAvailableLocales: async ({ req, locales }) => {
      const settings = await req.payload
        .findGlobal({ slug: 'site-settings', depth: 0, overrideAccess: true, req })
        .catch(() => null)
      const enabled = enabledLocales(settings as { languages?: unknown })
      return locales.filter((l) => enabled.includes(l.code as never))
    },
  },
  // Optional SMTP delivery for password resets and enquiry notifications. Without it, email is
  // logged to the server console and enquiries remain available under Enquiries in the admin.
  ...(process.env.SMTP_HOST
    ? {
        email: nodemailerAdapter({
          defaultFromAddress: process.env.SMTP_FROM || 'no-reply@localhost',
          defaultFromName: process.env.SMTP_FROM_NAME || 'Website',
          transportOptions: {
            host: process.env.SMTP_HOST,
            port: Number(process.env.SMTP_PORT || 587),
            secure: process.env.SMTP_PORT === '465',
            auth: process.env.SMTP_USER
              ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD }
              : undefined,
          },
        }),
      }
    : {}),
  serverURL: siteOrigin(),
  csrf: [
    ...new Set([
      siteOrigin(),
      ...[process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL]
        .filter(Boolean)
        .map((host) => `https://${host}`),
    ]),
  ],
  admin: {
    user: 'users',
    importMap: { baseDir: dirname },
    meta: { titleSuffix: ' | Design OS' },
    components: {
      // The status bar (Edits → Preview → Live) is on every admin screen.
      header: [
        '/src/components/site/CodePreviewBanner#CodePreviewBanner',
        '/src/editor/StatusBar#StatusBar',
      ],
      beforeDashboard: ['/src/editor/Workspace#WorkspaceHome'],
      beforeLogin: [
        '/src/components/site/CodePreviewBanner#CodePreviewBanner',
        '/src/editor/SignIn#GoogleSignIn',
      ],
      beforeNavLinks: [
        '/src/editor/CommandPalette#MenuPaletteButton',
        // Help for the screen you're on, where phones find it (src/editor/Help.tsx).
        '/src/editor/Help#MenuHelpButton',
        '/src/editor/Workspace#WorkspaceNav',
        // Locked content, Find and replace and Activity, by role.
        '/src/editor/WorkspaceLinks#WorkspaceLinks',
      ],
      // Ctrl+K / ⌘K anywhere in the admin (src/editor/CommandPalette.tsx).
      // Help and the first sign-in tour (src/editor/Help.tsx).
      providers: [
        '/src/editor/CommandPalette#CommandPaletteProvider',
        '/src/editor/Help#HelpProvider',
      ],
      actions: [
        '/src/editor/CommandPalette#HeaderPaletteButton',
        '/src/editor/Help#HeaderHelpButton',
        '/src/editor/Notifications#NotificationBell',
        '/src/editor/Workspace#EnvironmentBadge',
      ],
      views: {
        // Every locked field and section, and unlock requests (src/editor/LockedContent.tsx).
        lockedContent: {
          Component: '/src/editor/LockedContent#LockedContentView',
          path: '/locked',
        },
        // What the AI connection changed, why, in batches, with Undo (src/lib/ai-live/changes.ts).
        aiChanges: {
          Component: '/src/editor/AIChangesView#AIChangesView',
          path: '/ai-changes',
        },
        // Blog posts by the day they show as published (src/lib/content-calendar.ts).
        calendar: {
          Component: '/src/editor/CalendarView#CalendarView',
          path: '/calendar',
        },
        // What people said while checking the Preview (src/lib/preview-comments.ts).
        previewComments: {
          Component: '/src/editor/PreviewCommentsView#PreviewCommentsView',
          path: '/preview-comments',
        },
        // People's changes with before and after (src/lib/activity.ts).
        activity: {
          Component: '/src/editor/ActivityView#ActivityView',
          path: '/activity',
        },
        // Words changed across the site, respecting locks (src/lib/find-replace.ts).
        findReplace: {
          Component: '/src/editor/FindReplaceView#FindReplaceView',
          path: '/find-replace',
        },
      },
      graphics: {
        Logo: '/src/editor/Workspace#WorkspaceLogo',
        Icon: '/src/editor/Workspace#WorkspaceIcon',
      },
    },
  },
  db: postgresAdapter({
    pool: {
      connectionString: process.env.DATABASE_URL,
      // On Vercel many short-lived instances share the database, so each keeps a few connections
      // and lets idle ones go (Neon's DATABASE_URL is already its pooled connection). Waiting is
      // bounded, so an unreachable database fails fast and the public site can fall back to the
      // last good release (src/lib/release-cache.ts). DATABASE_POOL_MAX overrides the size.
      max: Number(process.env.DATABASE_POOL_MAX) || (process.env.VERCEL ? 5 : 10),
      idleTimeoutMillis: process.env.VERCEL ? 5_000 : 30_000,
      connectionTimeoutMillis: 8_000,
    },
    push: process.env.SITE_ENV === 'local' && process.env.DB_PUSH === 'true',
    migrationDir: path.resolve(dirname, 'src/migrations'),
  }),
  editor: lexicalEditor(),
  sharp,
  // Nothing uses GraphQL; the REST API and local API are the only interfaces.
  graphQL: { disable: true },
  collections: [
    Pages,
    Posts,
    Categories,
    Blocks,
    CaseStudies,
    Services,
    TeamMembers,
    Clients,
    Media,
    Fonts,
    ApprovedFacts,
    Redirects,
    Users,
    AIUsage,
    Forms,
    FormSubmissions,
    // The site's own collections (src/site/collections.ts), in the Content group unless they say.
    ...siteCollections.map(withoutReleaseFlag).map((collection) => ({
      ...collection,
      admin: { group: 'Content', ...collection.admin },
    })),
  ]
    // Custom order (drag to arrange, or type a Position) for everything listed on the site.
    .map((collection) =>
      isOrderedCollection(collection.slug) ? orderable(collection.slug, collection) : collection,
    )
    .map((collection) => ({
      ...collection,
      admin: {
        ...collection.admin,
        ...([
          'pages',
          'posts',
          'categories',
          'blocks',
          'case-studies',
          'services',
          'team-members',
          'clients',
        ].includes(collection.slug)
          ? { group: 'Content' }
          : ['media', 'fonts'].includes(collection.slug)
            ? { group: 'Assets' }
            : {}),
      },
    }))
    .map((collection) =>
      ['users', 'ai-usage', 'form-submissions'].includes(collection.slug)
        ? collection
        : protectCollection(collection),
    )
    .concat(Releases, AuditLog, SessionDetails, SiteHealthRuns)
    // Deletions and human sign-offs go in the audit log (src/lib/audit).
    .map(auditRecords)
    // People's changes, with before and after, go in the activity log (src/lib/activity.ts).
    .map(recordCollectionActivity)
    // Previous / Next on edit screens, following the list the editor came from.
    .map((collection) => ({
      ...collection,
      admin: {
        ...collection.admin,
        components: {
          ...collection.admin?.components,
          beforeList: [
            ...(collection.admin?.components?.beforeList || []),
            '/src/editor/RecordNav#ListMemory',
          ],
          edit: {
            ...collection.admin?.components?.edit,
            beforeDocumentControls: [
              ...(collection.admin?.components?.edit?.beforeDocumentControls || []),
              '/src/editor/RecordNav#RecordNav',
            ],
          },
        },
      },
    })),
  globals: [
    ...[
      Navigation,
      SiteSettings,
      Theme,
      SearchProfile,
      // The site's own globals (src/site/globals.ts).
      ...siteGlobals.map(withoutReleaseFlag),
    ]
      .map(protectGlobal)
      .map(recordGlobalActivity),
    Publication,
  ],
  // Media folders: anyone who edits may organise them (src/lib/roles.ts); only administrators and
  // editors delete, and read-only AI connections and code previews change nothing.
  folders: {
    collectionOverrides: [
      ({ collection }) => ({
        ...collection,
        admin: { ...collection.admin, group: 'Assets' },
        access: {
          read: ({ req }) => Boolean(req.user),
          create: ({ req }) => canEdit(req.user) && !readOnlyAI(req.user) && !codePreview(),
          update: ({ req }) => canEdit(req.user) && !readOnlyAI(req.user) && !codePreview(),
          delete: ({ req }) => canPublish(req.user) && !codePreview(),
        },
        hooks: {
          ...collection.hooks,
          beforeOperation: [
            ...(collection.hooks?.beforeOperation || []),
            ({ args, operation, req }) => {
              if (['create', 'update', 'delete'].includes(operation)) requireAIBridge(req)
              return args
            },
          ],
        },
      }),
    ],
  },
  jobs: {
    // Whole-site scheduled publishing (src/lib/scheduled-publish.ts) and refreshing Live when a
    // scheduled section starts or stops showing (src/lib/schedule-refresh.ts), and the daily Site
    // health check (src/lib/health-runs.ts), and the nightly backup (src/lib/backup/run.ts).
    tasks: [publishSiteTask, refreshLiveTask, healthCheckTask, backupSiteTask],
    access: {
      run: ({ req }) =>
        req.user?.role === 'admin' ||
        Boolean(
          process.env.CRON_SECRET &&
          req.headers.get('authorization') === `Bearer ${process.env.CRON_SECRET}`,
        ),
    },
    ...(process.env.SITE_ENV === 'local'
      ? { autoRun: [{ cron: '* * * * *', allQueues: true, limit: 20 }] }
      : {}),
  },
  typescript: { outputFile: path.resolve(dirname, 'src/payload-types.ts') },
  plugins: [
    // Lists in the admin name their rows after their content (src/cms/row-labels.ts).
    rowLabels,
    // Without Blob (local development) files are stored in the media/ and font-files/ folders.
    ...(blobToken || blobStoreID
      ? [
          vercelBlobStorage(
            { storeId: blobToken ? blobToken.split('_')[3] : blobStoreID!, token: blobToken },
            ['media', 'fonts'],
          ),
        ]
      : []),
    // Last, to see every collection: test runs note what they exercised (src/cms/test-coverage.ts).
    testCoverage,
  ],
  onInit: async (payload) => {
    restrictAPIKeySignIn(payload)
    requireSecondFactor(payload)
    // A pooled connection the database drops (restart, failover, outage) is replaced on the next
    // query; without a listener it would surface as an uncaught exception.
    ;(payload.db as unknown as { pool?: import('pg').Pool }).pool?.on('error', (error) =>
      payload.logger.warn(`Database connection closed: ${error.message}`),
    )
    if (!process.env.VERCEL) return
    const users = await payload.count({ collection: 'users' })
    if (!users.totalDocs) {
      // Without bootstrap credentials the owner uses /setup (protected by DESIGNOS_SETUP_CODE).
      // Anonymous first-user registration is blocked by the Users collection either way.
      if (
        !process.env.BOOTSTRAP_EMAIL ||
        !process.env.BOOTSTRAP_PASSWORD ||
        process.env.BOOTSTRAP_PASSWORD.length < 16
      )
        return
      try {
        await payload.create({
          collection: 'users',
          data: {
            email: process.env.BOOTSTRAP_EMAIL,
            password: process.env.BOOTSTRAP_PASSWORD,
            name: 'Administrator',
            role: 'admin',
          },
          context: { checkBreachedPassword: true },
        })
      } catch (error) {
        if ((error as Error).message === breachedMessage) {
          // A breached BOOTSTRAP_PASSWORD: no account, and the owner uses /setup instead.
          payload.logger.error(`BOOTSTRAP_PASSWORD was not used. ${breachedMessage}`)
          return
        }
        // Another cold-starting instance may have created the administrator first.
        if (!(await payload.count({ collection: 'users' })).totalDocs) throw error
      }
    }
  },
}).then(lockJobStats)
