// The fixed phrases visitors see on every Design OS site (buttons, labels, messages), in English,
// grouped as Site Settings → Interface text shows them. Built-in translations for every supported
// language live in ./translations/<code>.json; owners can replace any phrase per language
// (src/lib/interface-text/index.ts). `{name}` marks a value filled in where the phrase is used.
// Adding a phrase: add it here and to every translation (tests/unit/interface-text.test.ts).
export const interfaceTextGroups = {
  chrome: 'Header, footer and navigation',
  lists: 'Listings and the blog',
  content: 'Pages, posts and media',
  search: 'Search, missing pages and errors',
  password: 'Password-protected pages',
  forms: 'Forms',
  cookies: 'Cookie choices',
} as const

type Phrase = { text: string; group: keyof typeof interfaceTextGroups; note?: string }

export const englishText = {
  skipToContent: { text: 'Skip to content', group: 'chrome', note: 'Shown to keyboard users.' },
  mainNavigation: { text: 'Main navigation', group: 'chrome', note: 'Read by screen readers.' },
  menu: { text: 'Menu', group: 'chrome', note: 'The button that opens the menu on phones.' },
  footerNavigation: { text: 'Footer navigation', group: 'chrome', note: 'Read by screen readers.' },
  languageSwitcher: { text: 'Language', group: 'chrome', note: 'Read by screen readers.' },
  announcement: { text: 'Announcement', group: 'chrome', note: 'Read by screen readers.' },
  dismissAnnouncement: { text: 'Dismiss announcement', group: 'chrome' },
  breadcrumb: { text: 'Breadcrumb', group: 'chrome', note: 'Read by screen readers.' },
  home: { text: 'Home', group: 'chrome' },
  darkMode: {
    text: 'Dark mode',
    group: 'chrome',
    note: 'The switch between light and dark colours.',
  },

  services: { text: 'Services', group: 'lists' },
  caseStudies: { text: 'Case studies', group: 'lists' },
  blog: { text: 'Blog', group: 'lists' },
  team: { text: 'Team', group: 'lists' },
  categories: { text: 'Categories', group: 'lists', note: 'Read by screen readers.' },
  allPosts: { text: 'All', group: 'lists', note: 'The first blog category link.' },
  noPosts: { text: 'No posts yet.', group: 'lists' },
  noContent: { text: 'No published content yet.', group: 'lists' },
  noCaseStudies: { text: 'No matching published case studies.', group: 'lists' },
  pagination: { text: 'Pagination', group: 'lists', note: 'Read by screen readers.' },
  newerPosts: { text: 'Newer posts', group: 'lists' },
  olderPosts: { text: 'Older posts', group: 'lists' },
  pageOf: { text: 'Page {page} of {pages}', group: 'lists' },

  relatedPosts: { text: 'Related posts', group: 'content' },
  readingTime: { text: '{minutes} min read', group: 'content', note: 'On blog posts.' },
  newerPost: { text: 'Newer post', group: 'content' },
  olderPost: { text: 'Older post', group: 'content' },
  morePosts: { text: 'More posts', group: 'content', note: 'Read by screen readers.' },
  postsBy: { text: 'Posts by {name}', group: 'content', note: 'On a team member’s page.' },
  lastUpdated: {
    text: 'Last updated {date}',
    group: 'content',
    note: 'On posts, services, case studies and pages that show it.',
  },
  reviewedBy: {
    text: 'Reviewed by {name} on {date}',
    group: 'content',
    note: 'When a person has signed off a review of the page.',
  },
  aboutAuthor: { text: 'About the author', group: 'content', note: 'After a blog post.' },
  aboutAuthors: {
    text: 'About the authors',
    group: 'content',
    note: 'After a blog post with more than one author.',
  },
  relatedServices: { text: 'Related services', group: 'content' },
  relatedCaseStudies: { text: 'Related case studies', group: 'content' },
  capabilities: { text: 'Capabilities', group: 'content', note: 'On service pages.' },
  results: { text: 'Results', group: 'content', note: 'On case study pages.' },
  video: { text: 'Video', group: 'content' },
  playVideo: { text: 'Play video: {title}', group: 'content', note: 'Read by screen readers.' },
  transcript: { text: 'Transcript', group: 'content' },
  embeddedContent: { text: 'Embedded content', group: 'content', note: 'Read by screen readers.' },
  download: { text: 'Download', group: 'content' },
  kindPage: { text: 'Page', group: 'content', note: 'Above a search result.' },
  kindService: { text: 'Service', group: 'content', note: 'Above a search result.' },
  kindCaseStudy: { text: 'Case study', group: 'content', note: 'Above a search result.' },
  kindPost: { text: 'Post', group: 'content', note: 'Above a search result.' },

  search: { text: 'Search', group: 'search' },
  searchThisSite: { text: 'Search this site', group: 'search' },
  searchResults: { text: 'Results for “{query}”: {count}', group: 'search' },
  noResults: { text: 'No results for “{query}”.', group: 'search' },
  pageNotFound: { text: 'Page not found', group: 'search' },
  pageNotFoundMessage: {
    text: 'The page you were looking for has moved or no longer exists.',
    group: 'search',
  },
  suggestedPages: { text: 'Suggested pages', group: 'search', note: 'Read by screen readers.' },
  errorHeading: { text: 'Something went wrong', group: 'search' },
  errorMessage: {
    text: 'This page couldn’t be shown. Please try again in a moment.',
    group: 'search',
  },
  goHome: { text: 'Go to the home page', group: 'search' },
  tryAgain: { text: 'Try again', group: 'search', note: 'On the error page.' },
  errorReference: {
    text: 'Reference: {code}',
    group: 'search',
    note: 'On the error page, for reporting the problem.',
  },
  comingSoon: { text: 'Coming soon', group: 'search', note: 'Before the site is first published.' },
  comingSoonMessage: {
    text: 'We’re preparing something new. Please check back soon.',
    group: 'search',
    note: 'Before the site is first published.',
  },

  protectedPage: {
    text: 'This page is protected. Enter the password to continue.',
    group: 'password',
  },
  password: { text: 'Password', group: 'password' },
  continue: { text: 'Continue', group: 'password' },

  send: { text: 'Send', group: 'forms', note: 'When a form has no button label of its own.' },
  sending: { text: 'Sending…', group: 'forms' },
  optional: { text: '(optional)', group: 'forms', note: 'After the label of an optional field.' },
  choose: { text: 'Choose…', group: 'forms', note: 'The empty choice in a drop-down.' },
  trapLabel: {
    text: 'Leave this empty',
    group: 'forms',
    note: 'A hidden spam trap; only some assistive tools read it.',
  },
  name: { text: 'Name', group: 'forms', note: 'The contact form.' },
  email: { text: 'Email', group: 'forms', note: 'The contact form.' },
  message: { text: 'Message', group: 'forms', note: 'The contact form.' },
  contactThanks: { text: 'Thank you. We will reply soon.', group: 'forms' },
  thanks: { text: 'Thank you.', group: 'forms', note: 'When a form has no message of its own.' },
  notSent: { text: 'Your message could not be sent.', group: 'forms' },
  formUnavailable: { text: 'This form is not available.', group: 'forms' },
  spamCheck: { text: 'Please complete the spam check.', group: 'forms' },
  tooManyMessages: { text: 'Too many messages. Please try again later.', group: 'forms' },
  fieldRequired: { text: '{field} is required.', group: 'forms' },
  fieldTooLong: { text: '{field} is too long.', group: 'forms' },
  fieldEmail: { text: '{field} must be an email address.', group: 'forms' },
  fieldNumber: { text: '{field} must be a number.', group: 'forms' },
  fieldDate: { text: '{field} must be a date.', group: 'forms' },
  fieldURL: { text: '{field} must be a web address.', group: 'forms' },
  fieldOption: { text: 'Choose an option for {field}.', group: 'forms' },

  cookieChoices: { text: 'Cookie choices', group: 'cookies', note: 'Read by screen readers.' },
  acceptAll: { text: 'Accept all', group: 'cookies' },
  rejectAll: { text: 'Reject all', group: 'cookies' },
  chooseCookies: { text: 'Choose', group: 'cookies' },
  saveChoices: { text: 'Save choices', group: 'cookies' },
  necessary: { text: 'Necessary', group: 'cookies' },
  necessaryHelp: { text: 'Needed for the site to work. Always on.', group: 'cookies' },
  analytics: { text: 'Analytics', group: 'cookies' },
  analyticsHelp: { text: 'Helps us understand how visitors use the site.', group: 'cookies' },
  marketing: { text: 'Marketing', group: 'cookies' },
  marketingHelp: { text: 'Used to measure and personalise advertising.', group: 'cookies' },
  privacyPolicy: { text: 'Privacy policy', group: 'cookies' },
  cookieSettings: { text: 'Cookie settings', group: 'cookies', note: 'In the footer.' },
} satisfies Record<string, Phrase>

export type TextKey = keyof typeof englishText

// The phrases client components need (forms, cookie choices, video, announcements, the error
// page): the site layout sends only these to the browser (src/components/site/InterfaceText.tsx).
export const clientTextKeys = (Object.keys(englishText) as TextKey[]).filter(
  (key) =>
    englishText[key].group === 'forms' ||
    englishText[key].group === 'cookies' ||
    [
      'playVideo',
      'dismissAnnouncement',
      'darkMode',
      'menu',
      'announcement',
      'errorHeading',
      'errorMessage',
      'goHome',
      'tryAgain',
      'errorReference',
    ].includes(key),
)
