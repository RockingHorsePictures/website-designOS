import { canEdit, canPublish } from '../lib/roles'

// The command palette's commands (src/editor/CommandPalette.tsx), filtered to what each role can
// use. Commands only open screens; publishing, deleting and approving stay on their own screens.
export type PaletteCommand = {
  id: string
  group: 'Go to' | 'Create' | 'Open'
  label: string
  href: string
  keywords?: string
  newTab?: boolean
}
type Someone = { role?: string | null } | null | undefined

export function paletteCommands(user: Someone): PaletteCommand[] {
  const editor = canPublish(user)
  const writer = canEdit(user)
  const admin = user?.role === 'admin'
  const go = (id: string, label: string, href: string, keywords?: string): PaletteCommand => ({
    id: `go-${id}`,
    group: 'Go to',
    label,
    href,
    keywords,
  })
  return [
    go('overview', 'Overview', '/admin', 'dashboard home'),
    go('publishing', 'Publishing and history', '/admin#publishing', 'release preview live history'),
    go('pages', 'Pages', '/admin/collections/pages'),
    go('posts', 'Blog posts', '/admin/collections/posts', 'blog articles news'),
    go('services', 'Services', '/admin/collections/services'),
    go('case-studies', 'Case studies', '/admin/collections/case-studies', 'projects work'),
    go('team', 'Team', '/admin/collections/team-members', 'people staff'),
    go('clients', 'Clients', '/admin/collections/clients', 'logos customers'),
    go('blocks', 'Reusable blocks', '/admin/collections/blocks', 'sections'),
    go('media', 'Media', '/admin/collections/media', 'images uploads files photos'),
    go('forms', 'Forms', '/admin/collections/forms', 'contact'),
    ...(editor
      ? [
          go(
            'enquiries',
            'Enquiries',
            '/admin/collections/form-submissions',
            'submissions messages leads',
          ),
        ]
      : []),
    go('facts', 'Approved facts', '/admin/collections/approved-facts', 'evidence claims'),
    go('categories', 'Blog categories', '/admin/collections/categories'),
    go('redirects', 'Redirects', '/admin/collections/redirects', 'old addresses'),
    go('navigation', 'Navigation', '/admin/globals/navigation', 'menu footer links'),
    go(
      'settings',
      'Site Settings',
      '/admin/globals/site-settings',
      'company contact logo languages',
    ),
    go('theme', 'Theme', '/admin/globals/theme', 'colours fonts brand'),
    go('strategy', 'Search Strategy', '/admin/globals/search-profile', 'seo audience voice'),
    go('locked', 'Locked content', '/admin/locked', 'approvals locks unlock requests'),
    go('calendar', 'Calendar', '/admin/calendar', 'content calendar blog posts schedule dates'),
    go('preview-comments', 'Preview comments', '/admin/preview-comments', 'feedback review notes'),
    ...(writer
      ? [go('find-replace', 'Find and replace', '/admin/find-replace', 'rename change words')]
      : []),
    ...(editor
      ? [
          go('activity', 'Activity', '/admin/activity', 'history changes edits who changed log'),
          go('ai-changes', 'Changes by AI', '/admin/ai-changes', 'ai undo review batch'),
        ]
      : []),
    ...(admin
      ? [
          go('people', 'People', '/admin/collections/users', 'users team invite roles'),
          go('audit', 'Audit log', '/admin/collections/audit-log', 'security sign-ins'),
        ]
      : []),
    ...(writer
      ? ([
          { id: 'new-page', group: 'Create', label: 'New page', href: '/admin?new=page' },
          {
            id: 'new-post',
            group: 'Create',
            label: 'New blog post',
            href: '/admin/collections/posts/create',
          },
          {
            id: 'new-service',
            group: 'Create',
            label: 'New service',
            href: '/admin/collections/services/create',
          },
          {
            id: 'new-case-study',
            group: 'Create',
            label: 'New case study',
            href: '/admin/collections/case-studies/create',
          },
        ] satisfies PaletteCommand[])
      : []),
    { id: 'open-preview', group: 'Open', label: 'View Preview', href: '/preview', newTab: true },
    {
      id: 'open-live',
      group: 'Open',
      label: 'View Live',
      href: '/',
      newTab: true,
      keywords: 'website',
    },
  ]
}

const fold = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
// Commands whose label or keywords contain every word typed, label matches first.
export function matchCommands(commands: PaletteCommand[], query: string) {
  const words = fold(query).split(/\s+/).filter(Boolean)
  if (!words.length) return commands
  return commands
    .map((command) => {
      const label = fold(command.label)
      const all = `${label} ${fold(command.keywords || '')} ${fold(command.group)}`
      if (!words.every((w) => all.includes(w))) return null
      return {
        command,
        rank: words.every((w) => label.includes(w)) ? (label.startsWith(words[0]) ? 0 : 1) : 2,
      }
    })
    .filter((m): m is { command: PaletteCommand; rank: number } => m !== null)
    .sort((a, b) => a.rank - b.rank)
    .map((m) => m.command)
}
