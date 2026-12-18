import { canEdit, canPublish } from './roles'

// Contextual help (src/editor/Help.tsx) and the first sign-in tour. Plain data, so it is tested
// without the admin: every screen an owner can reach says what it is for and what to do next.
export type Help = { title: string; points: string[] }
type Someone = { role?: string | null }

const save =
  'Save keeps changes in your workspace. Nothing reaches visitors until you choose Save to Preview, then Publish to Live, in the bar at the top.'
const locks =
  'Approvals & locks, at the bottom of a saved record, approves or locks fields so nobody (people or AI) changes them by mistake.'
const order = 'Drag rows by the handle to set the order they appear in on the site.'

const screens: Record<string, Help> = {
  '': {
    title: 'Overview',
    points: [
      'Where your site stands, your pages and posts, new enquiries and a Getting started checklist.',
      'New page opens a blank page, a starter or one of your templates in the composer.',
      'Site health lists what to fix before you publish, each linked to the fix.',
      'Release history keeps every Preview you saved; restore one to undo a publish.',
    ],
  },
  'collections/pages': {
    title: 'Pages',
    points: [
      'Open a page to edit its title, address and search details; Open page composer edits its sections.',
      'The Live column says whether a page changed since Live or is not on Live yet.',
      order,
      'Tick Page template on a page to make it a starting point for new pages.',
    ],
  },
  'collections/pages/:id': {
    title: 'Editing a page',
    points: [
      'Open page composer to add, reorder and edit sections; this screen holds the page’s settings.',
      'Search & quality checks the page and shows how it may look in search results.',
      save,
      locks,
    ],
  },
  'collections/posts': {
    title: 'Blog posts',
    points: [
      'Posts appear at /blog, with a page per category and an RSS feed.',
      'Add a Blog posts section to any page to show the latest ones.',
      order,
    ],
  },
  'collections/media': {
    title: 'Images and files',
    points: [
      'Upload images here or from any image field. Large photos are made smaller in your browser before upload.',
      'Describe each image for people who can’t see it; Site health lists any without a description.',
      'Folders keep images tidy; moving an image doesn’t change where it is used.',
    ],
  },
  'collections/form-submissions': {
    title: 'Enquiries',
    points: [
      'Messages visitors sent through your forms, newest first. They contain personal data, so delete what you no longer need.',
      'Mark them replied or archived; Download as a spreadsheet saves those shown.',
      'Delete a person’s enquiries removes everything from one address when someone asks.',
    ],
  },
  'collections/forms': {
    title: 'Forms',
    points: [
      'Build a form from fields; each needs only a label. Place it on a page with the Form section.',
      'Administrators choose where submissions go under Delivery.',
    ],
  },
  'collections/approved-facts': {
    title: 'Approved Facts & Evidence',
    points: [
      'Figures and claims your site may state, each with its source. Link figures and testimonials in sections to a fact.',
      'A fact the AI changes goes back to Pending until a person verifies it again.',
    ],
  },
  'collections/redirects': {
    title: 'Redirects',
    points: [
      'Send an old address to a new one so links keep working. Renaming a page’s address adds one for you.',
    ],
  },
  'collections/users': {
    title: 'People',
    points: [
      'Everyone who can sign in, and their role: Administrator, Editor, Contributor or Reviewer.',
      'Invite a teammate from Overview. Everyone signs in with a password and an authenticator code.',
    ],
  },
  'collections/blocks': {
    title: 'Reusable blocks',
    points: [
      'Groups of sections you manage once and show on many pages with the Reusable block section.',
    ],
  },
  'collections/audit-log': {
    title: 'Audit log',
    points: [
      'Security events: sign-ins, people and access changes, publishing and downloads of personal data. Administrators only.',
      'For who changed which words, see Activity.',
    ],
  },
  'globals/navigation': {
    title: 'Navigation',
    points: [
      'The main menu and footer links. Choose a page… fills in a link’s address.',
      'A main-menu link can open a dropdown, or a mega menu of titled columns.',
      save,
    ],
  },
  'globals/site-settings': {
    title: 'Site Settings',
    points: [
      'Your company details, languages, listing order, enquiry retention and who can unlock content.',
      save,
      locks,
    ],
  },
  'globals/theme': {
    title: 'Theme',
    points: [
      'Your brand colours, fonts and logos, used across the whole site.',
      'Lock a colour or font to keep it while leaving the rest editable.',
      save,
    ],
  },
  'globals/search-profile': {
    title: 'Search Strategy',
    points: [
      'Your business, clients, goals, voice and claims never to make. People and your AI plan pages from it; none of it is shown on the site.',
      'Choose which search engines and AI crawlers may read the site.',
    ],
  },
  locked: {
    title: 'Locked content',
    points: [
      'Every locked field and section on the site, who locked it and when, and unlock requests still waiting.',
    ],
  },
  'find-replace': {
    title: 'Find and replace',
    points: [
      'Change a word or phrase everywhere at once. Find shows each change before you replace it.',
      'Locked fields, addresses, links and enquiries are never changed.',
    ],
  },
  activity: {
    title: 'Activity',
    points: [
      'Every change people made, newest first, with what each field said before and after.',
      'To put a record back as it was, open it and use Versions.',
    ],
  },
  calendar: {
    title: 'Calendar',
    points: [
      'Blog posts on the day each shows as published, and the next scheduled publish of the site.',
      'Move changes a post’s Publication date shown; it reaches the site with your next publish.',
      'Each post says whether it is on Live, changed since Live or not on Live yet.',
    ],
  },
  'preview-comments': {
    title: 'Preview comments',
    points: [
      'What people said while checking the Preview, with the words they quoted and the Preview version.',
      'To comment, open a page in Preview and choose Comments in the bar at the bottom; select words first to quote them.',
      'Resolve a comment once it’s dealt with. Only people signed in to the admin see comments.',
    ],
  },
  'ai-changes': {
    title: 'Changes by AI',
    points: [
      'Everything your AI connection changed, grouped by task, with its reason and before and after values.',
      'Undo keeps anything a person changed since. Undoing something the AI added removes it, so you’re asked first.',
    ],
  },
}

const generic = (screen: string): Help => {
  const [kind, , id] = screen.split('/')
  if (kind === 'collections' && id)
    return {
      title: 'Editing a record',
      points: [save, locks, 'Versions restores earlier content into your workspace.'],
    }
  if (kind === 'collections')
    return {
      title: 'A list',
      points: ['Open a record to edit it, or Create new to add one.', order],
    }
  if (kind === 'globals') return { title: 'Settings', points: [save, locks] }
  return { title: 'Help', points: [save] }
}

// The admin path after /admin, with record IDs and "create" folded into ":id".
export function screenOf(pathname: string) {
  const parts = pathname
    .replace(/^\/admin\/?/, '')
    .replace(/\/$/, '')
    .split('/')
    .filter(Boolean)
  if (parts[0] === 'collections' && parts.length > 2) return `collections/${parts[1]}/:id`
  return parts.slice(0, 2).join('/')
}

export function helpFor(pathname: string): Help {
  const screen = screenOf(pathname)
  return screens[screen] || generic(screen)
}

export type TourStep = { id: string; title: string; text: string; target?: string }

// The first sign-in tour: a minute, skippable, replayable from Help. Targets are highlighted when
// they are on screen (phones keep some in the menu, so those steps just explain).
export function tourSteps(someone: Someone): TourStep[] {
  const publishes = canPublish(someone)
  const edits = canEdit(someone)
  return [
    {
      id: 'welcome',
      title: 'Welcome to your website workspace',
      text: 'A one-minute tour of how your site is edited and published. Skip it any time; Help at the top brings it back.',
    },
    {
      id: 'status',
      title: 'Edits, Preview, Live',
      target: '.dos-statusbar',
      text: publishes
        ? 'Edits stay private in your workspace. Save to Preview captures the whole site as a version to check and share; Publish to Live puts exactly that version on your site.'
        : edits
          ? 'Edits stay private in your workspace. An editor saves them to Preview and publishes them, so nothing you save reaches visitors on its own.'
          : 'This bar shows what is waiting in the workspace, in Preview and on Live. Open View Preview to check pages before an editor publishes them.',
    },
    {
      id: 'menu',
      title: 'Your content',
      target: '.nav-toggler, .app-header__mobile-nav-toggler',
      text: edits
        ? 'The menu lists pages, posts, services, team, images, navigation and settings. Open a page and choose Open page composer to arrange its sections.'
        : 'The menu lists pages, posts, images and settings. You can read everything and approve fields; editing is for editors and contributors.',
    },
    {
      id: 'search',
      title: 'Search and go to',
      target: '.dos-palette-button',
      text: 'Press Ctrl K (⌘K on a Mac), or Search, to find any words on your site or go to any screen.',
    },
    {
      id: 'bell',
      title: 'What happened while you were away',
      target: '.dos-bell__button',
      text: 'The bell lists new enquiries, unlock requests, changes by AI and other people’s publishing, from the last 30 days.',
    },
    {
      id: 'locks',
      title: 'Approve and lock',
      text: 'Approvals & locks, at the bottom of a saved record, marks a field as approved or locks it so nobody, people or AI, changes it by mistake.',
    },
    {
      id: 'help',
      title: 'Help on every screen',
      target: '.dos-help__button',
      text: 'Help explains the screen you’re on, and starts this tour again.',
    },
  ]
}
