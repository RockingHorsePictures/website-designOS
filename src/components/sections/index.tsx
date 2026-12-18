import { isListingOrder, sortDocs, type OrderedCollection } from '@/lib/ordering'
import Image, { getImageProps } from 'next/image'
import type { CSSProperties, ReactNode } from 'react'
import { SiteLink as Link } from '@/components/site/SiteLink'
import { imageSrc, safeLink } from '@/lib/urls'
import { focalPosition } from '@/lib/focal'
import { appearanceClasses, type Appearance } from '@/lib/appearance'
import { describeSchedule, isScheduled, renderTime, shownAt, type Schedule } from '@/lib/schedule'
import {
  allSections,
  appearance,
  columnSlots,
  slotsOf,
  type AnySection,
  type SectionProps,
} from '@/editor/registry/schema'
import { contactFormFor, type PublicForm } from '@/lib/form-definitions'
import { englishText, type TextKey } from '@/lib/interface-text/english'
import { fill } from '@/lib/interface-text/fill'
import type { PublicFact, PublicSource } from '@/lib/public-facts'
import { Markdown } from './Markdown'
import { SiteForm } from './SiteForm'
import { LiteVideo } from './LiteVideo'
import { siteSections } from '@/site/sections'
import { recordCoverage } from '@/lib/test-coverage'

// Base section renderers. Deliberately neutral: they carry structure, semantics and accessibility,
// not a visual design. A site's bespoke design restyles these (via class names and tokens) or
// registers its own sections; see docs/SECTIONS.md. Components are plain React so the Puck composer
// (client) and the public site (server) render identical output.

export type MediaSummary = {
  id: number
  url?: string | null
  alt?: string | null
  caption?: string | null
  decorative?: boolean | null
  width?: number | null
  height?: number | null
  // The focal point set in Media (0–100); crops keep it in view.
  focalX?: number | null
  focalY?: number | null
  // A tiny blurred copy, shown while the image loads (src/cms/hooks/placeholder.ts).
  placeholder?: string | null
}
export type ProjectSummary = {
  id: number
  title: string
  slug: string
  summary?: string | null
  featured?: boolean | null
}
export type ServiceSummary = { id: number; title: string; slug: string; summary?: string | null }
export type PersonSummary = {
  id: number
  name: string
  role: string
  bio?: string | null
  portrait?: number | null
}
export type ClientSummary = {
  id: number
  name: string
  website?: string | null
  logo?: number | null
}
export type ContactDetails = {
  email?: string | null
  phone?: string | null
  address?: string | null
}
export type PostSummary = {
  id: number
  title: string
  slug: string
  summary?: string | null
  date?: string | null
  _order?: string | null
  featured?: boolean | null
  categories?: number[]
  image?: number | null
}
// Everything a section may reference, resolved from the site release (public) or the workspace
// (composer). Sections select from these lists; they never store copied entity content.
export type SectionData = {
  media: Record<number, MediaSummary>
  projects: ProjectSummary[]
  services: ServiceSummary[]
  team: PersonSummary[]
  clients: ClientSummary[]
  contact: ContactDetails
  posts: PostSummary[]
  forms: Record<number, PublicForm>
  blocks: Record<number, AnySection[]>
  // Approved Facts that can be cited, by id (src/lib/public-facts.ts).
  facts?: Record<number, PublicFact>
  locale?: string
  // Interface phrases in the page language (src/lib/interface-text); read them with say().
  // English when absent (the composer).
  text?: Partial<Record<TextKey, string>>
  turnstileSiteKey?: string | null
  // This request's script nonce (src/lib/csp.ts), for scripts sections load.
  nonce?: string | null
  // What each of the site's own sections loaded (src/site/sections), by section type.
  site?: Record<string, unknown>
  // Rendering the workspace (composer, or a signed-in workspace preview): images may not be
  // released yet, so only a signed-in browser can load them. They skip the image optimizer, which
  // fetches without the person's session.
  privateMedia?: boolean
}
// An interface phrase in the page's language, for Design OS's sections and the site's own.
export const say = (data: SectionData, key: TextKey, values?: Record<string, string | number>) =>
  fill(data.text?.[key] ?? englishText[key].text, values)
export const emptySectionData: SectionData = {
  media: {},
  projects: [],
  services: [],
  team: [],
  clients: [],
  contact: {},
  posts: [],
  forms: {},
  blocks: {},
}
export type SectionContext = {
  data: SectionData
  // The page's h1 comes from the page header unless the composition hides it for a first Hero.
  headingLevel: 1 | 2
  // The page's first section, when nothing above it has a large image: its main image is likely
  // the largest thing on screen when the page opens, so it loads first (MediaImage `preload`).
  aboveFold?: boolean
  editing?: boolean
  pagePath?: string
  // Renders one of a container's slots (Columns' columns, a site section's `slots`): the
  // sections inside publicly, a drop zone in the composer.
  slot?: (name: string) => ReactNode
  // Formats dates in the page language.
  formatDate?: (iso: string) => string
  // When the page is rendered: sections outside their schedule are left out (src/lib/schedule.ts).
  now?: number
  // An anchor name for a section that has none of its own: `contact` for the page's first
  // Contact or Form section, so `/#contact` links reach it (contactAnchor).
  anchor?: string
}

// Which top-level section gets the `contact` anchor: the first Contact or Form section, unless a
// section is already named `contact`. Element IDs must be unique on a page.
export function contactAnchor(sections: AnySection[]): number {
  const named = (s: AnySection) => (s.props as { anchor?: string }).anchor === 'contact'
  if (allSections(sections).some(named)) return -1
  return sections.findIndex((s) => s.type === 'Contact' || s.type === 'Form')
}

// Records chosen by hand keep that order. Otherwise lists arrive in the site's order
// (Site Settings → Listing order); a section may choose its own, and "Latest" means newest.
export function pick<T extends { id: number }>(
  all: T[],
  mode: string,
  ids: number[],
  limit = 100,
  filter?: (item: T) => boolean,
  ordering?: { collection: OrderedCollection; order?: string },
): T[] {
  if (mode === 'manual')
    return ids.flatMap((id) => all.filter((item) => item.id === id)).slice(0, limit)
  let chosen = all.filter((item) => !filter || filter(item))
  const order = isListingOrder(ordering?.order)
    ? ordering.order
    : mode === 'latest'
      ? 'newest'
      : null
  if (ordering && order) chosen = sortDocs(chosen, ordering.collection, order)
  return chosen.slice(0, limit)
}

// No heading element at all when there is no heading text: an empty one is announced by screen
// readers and breaks the page outline.
function Heading({ level, children }: { level: 1 | 2 | 3; children: ReactNode }) {
  if (!children || (typeof children === 'string' && !children.trim())) return null
  const Tag = `h${level}` as 'h2'
  return <Tag>{children}</Tag>
}
// An image chosen in the composer (a mediaRef or ID), for Design OS's sections and site sections.
// It keeps the image's shape; `cover` fills its box instead (give the box a size or aspect-ratio),
// cropping around the focal point: the one chosen for this use, or else the one set in Media.
// A use with a phone image shows that image on screens up to 767px wide (art direction).
// `preload` (the image most likely to be the largest on screen when the page opens) loads it
// first; leave it off everywhere else, so other images load as they scroll into view.
export const phoneQuery = '(max-width: 767px)'
type MediaUse = {
  image: number | null
  alt?: string
  decorative?: boolean
  focal?: { x: number; y: number } | null
  phoneImage?: number | null
}
export function MediaImage({
  value,
  data,
  sizes = '(max-width: 768px) 100vw, 800px',
  preload,
  priority,
  cover,
}: {
  value?: MediaUse | number | null
  data: SectionData
  sizes?: string
  preload?: boolean
  /** The earlier name for `preload`. */
  priority?: boolean
  cover?: boolean
}) {
  const first = Boolean(preload || priority)
  const use: MediaUse | null | undefined = typeof value === 'number' ? { image: value } : value
  const media = use?.image ? data.media[use.image] : null
  if (!media?.url) return null
  // Same rule as ContentImage: decorative → empty alt; a per-use description beats the asset's.
  const alt = use?.decorative || media.decorative ? '' : use?.alt || media.alt || ''
  const focal = use?.focal ? { focalX: use.focal.x, focalY: use.focal.y } : media
  const phone = use?.phoneImage ? data.media[use.phoneImage] : null
  const fit = cover
    ? { width: '100%', height: '100%', objectFit: 'cover' as const }
    : { maxWidth: '100%', height: 'auto' }
  const blur = blurProps(media)
  if (!phone?.url)
    return (
      <Image
        src={imageSrc(media.url)}
        alt={alt}
        width={media.width || 1200}
        height={media.height || 800}
        sizes={sizes}
        preload={first}
        fetchPriority={first ? 'high' : undefined}
        unoptimized={data.privateMedia}
        {...blur}
        style={{ ...fit, objectPosition: focalPosition(focal) }}
      />
    )
  const main = getImageProps({
    src: imageSrc(media.url),
    alt,
    width: media.width || 1200,
    height: media.height || 800,
    sizes,
    // Phones show the other image, so neither is preloaded; both load at once instead.
    loading: first ? 'eager' : undefined,
    fetchPriority: first ? 'high' : undefined,
    unoptimized: data.privateMedia,
    ...blur,
  }).props
  const small = getImageProps({
    src: imageSrc(phone.url),
    alt,
    width: phone.width || 800,
    height: phone.height || 1000,
    sizes: '100vw',
    loading: first ? 'eager' : undefined,
    fetchPriority: first ? 'high' : undefined,
    unoptimized: data.privateMedia,
  }).props
  return (
    <picture
      className="dos-art"
      style={
        {
          '--dos-focal-main': focalPosition(focal),
          '--dos-focal-phone': focalPosition(phone),
        } as CSSProperties
      }
    >
      <source
        media={phoneQuery}
        // Unoptimized images have a single address and no srcSet.
        srcSet={small.srcSet ?? small.src}
        sizes={small.sizes}
        width={small.width}
        height={small.height}
      />
      <img
        {...main}
        alt={alt}
        style={{ ...main.style, ...fit, objectPosition: 'var(--dos-focal)' }}
      />
    </picture>
  )
}

// next/image's blur-up for an image with a stored placeholder; nothing for one without.
export function blurProps(media: { placeholder?: string | null }) {
  return media.placeholder?.startsWith('data:image/')
    ? { placeholder: 'blur' as const, blurDataURL: media.placeholder }
    : {}
}

// A box of a fixed shape (`ratio`, e.g. "16 / 9" or "1") that an image fills, cropped around its
// focal point: the one chosen for this use, or else the one set in Media. The primitive for
// bespoke sections that need images of one shape (cards, banners, portraits) whatever was
// uploaded; a phone image, when chosen, replaces it on phones. Style the box with `className`.
export function ImageBox({
  ratio,
  className,
  ...image
}: Omit<Parameters<typeof MediaImage>[0], 'cover'> & { ratio: string; className?: string }) {
  return (
    <div
      className={['dos-imagebox', className].filter(Boolean).join(' ')}
      style={{ aspectRatio: ratio }}
    >
      <MediaImage {...image} cover />
    </div>
  )
}
function Action({ link, primary }: { link: { label: string; href: string }; primary?: boolean }) {
  if (!link.label || !link.href || !safeLink(link.href)) return null
  return (
    <Link className={primary ? 'action action-primary' : 'action'} href={link.href}>
      {link.label}
    </Link>
  )
}

export function Intro({ heading, body, style = 'plain' }: SectionProps<'Intro'>) {
  return (
    <section className={`proof-section section-intro ${style}`}>
      <Heading level={2}>{heading}</Heading>
      {body && <p>{body}</p>}
    </section>
  )
}
export function CallToAction({ heading, body, label, href }: SectionProps<'CallToAction'>) {
  return (
    <section className="proof-section section-cta">
      <Heading level={2}>{heading}</Heading>
      {body && <p>{body}</p>}
      {label && href && <Link href={href}>{label}</Link>}
    </section>
  )
}
export function SelectedProjects({
  heading,
  projects,
  emptyText = englishText.noCaseStudies.text,
}: {
  heading: string
  projects: ProjectSummary[]
  emptyText?: string
}) {
  return (
    <section className="proof-section section-projects">
      <Heading level={2}>{heading}</Heading>
      <ul>
        {projects.map((p) => (
          <li key={p.id}>
            <Link href={`/case-studies/${p.slug}`}>{p.title}</Link>
            <p>{p.summary}</p>
          </li>
        ))}
      </ul>
      {!projects.length && <p>{emptyText}</p>}
    </section>
  )
}

// One renderer per section type. `props` excludes the section ID.
export const sectionRenderers: {
  [T in AnySection['type']]: (args: { props: SectionProps<T>; ctx: SectionContext }) => ReactNode
} = {
  Intro: ({ props }) => <Intro {...props} />,
  CallToAction: ({ props }) => <CallToAction {...props} />,
  SelectedProjects: ({ props, ctx }) => (
    <SelectedProjects
      heading={props.heading}
      emptyText={say(ctx.data, 'noCaseStudies')}
      projects={pick(
        ctx.data.projects,
        props.mode,
        props.projectIds,
        props.limit,
        props.mode === 'featured' ? (p) => Boolean(p.featured) : undefined,
        { collection: 'case-studies', order: props.order },
      )}
    />
  ),
  Hero: ({ props, ctx }) => (
    <section className={`section section-hero layout-${props.layout}`}>
      <div className="section-body">
        {props.eyebrow && <p className="eyebrow">{props.eyebrow}</p>}
        <Heading level={ctx.headingLevel}>{props.heading}</Heading>
        <Markdown source={props.body} level={ctx.headingLevel} />
        {(props.primary.label || props.secondary.label) && (
          <p className="actions">
            <Action link={props.primary} primary />
            <Action link={props.secondary} />
          </p>
        )}
      </div>
      <MediaImage value={props.media} data={ctx.data} sizes="100vw" preload={ctx.aboveFold} />
    </section>
  ),
  Text: ({ props }) => (
    <section className={`section section-text width-${props.width}`}>
      <Heading level={2}>{props.heading}</Heading>
      <Markdown source={props.body} />
    </section>
  ),
  TextMedia: ({ props, ctx }) => (
    <section className={`section section-text-media media-${props.mediaPosition}`}>
      <div className="section-body">
        <Heading level={2}>{props.heading}</Heading>
        <Markdown source={props.body} />
        <Action link={props.link} />
      </div>
      <MediaImage value={props.media} data={ctx.data} />
    </section>
  ),
  Media: ({ props, ctx }) => (
    <figure className={`section section-media size-${props.size}`}>
      <MediaImage
        value={props.media}
        data={ctx.data}
        sizes={props.size === 'content' ? '(max-width: 768px) 100vw, 800px' : '100vw'}
      />
      {props.caption && <figcaption>{props.caption}</figcaption>}
    </figure>
  ),
  Gallery: ({ props, ctx }) => (
    <section className="section section-gallery">
      <Heading level={2}>{props.heading}</Heading>
      <ul className="grid">
        {props.items.map((item, i) => (
          <li key={i}>
            <figure>
              <MediaImage
                value={item.media}
                data={ctx.data}
                sizes="(max-width: 768px) 50vw, 33vw"
              />
              {item.caption && <figcaption>{item.caption}</figcaption>}
            </figure>
          </li>
        ))}
      </ul>
    </section>
  ),
  Video: ({ props, ctx }) => (
    <section className="section section-video">
      <Heading level={2}>{props.heading}</Heading>
      {props.videoId ? (
        <LiteVideo
          provider={props.provider}
          videoId={props.videoId}
          // In the composer an inline-editable heading is an element, not text.
          title={
            props.title ||
            (typeof props.heading === 'string' && props.heading) ||
            say(ctx.data, 'video')
          }
          editing={ctx.editing}
          // The link names the video, so the poster itself is decorative.
          poster={
            props.poster?.image ? (
              <MediaImage value={{ ...props.poster, decorative: true }} data={ctx.data} cover />
            ) : null
          }
        />
      ) : null}
      {props.description && <Markdown source={props.description} />}
      {props.transcript && (
        <details>
          <summary>{say(ctx.data, 'transcript')}</summary>
          <Markdown source={props.transcript} />
        </details>
      )}
    </section>
  ),
  Features: ({ props, ctx }) => (
    <section className="section section-features">
      <Heading level={2}>{props.heading}</Heading>
      {props.intro && <Markdown source={props.intro} />}
      <ul className={`grid columns-${props.columns}`}>
        {props.items.map((item, i) => (
          <li key={i}>
            <MediaImage value={item.media} data={ctx.data} sizes="(max-width: 768px) 100vw, 33vw" />
            <Heading level={3}>{item.title}</Heading>
            <Markdown source={item.body} level={3} />
            <Action link={item.link} />
          </li>
        ))}
      </ul>
    </section>
  ),
  Stats: ({ props }) => (
    <section className="section section-stats">
      <Heading level={2}>{props.heading}</Heading>
      <dl className="grid">
        {props.items.map((item, i) => (
          <div key={i}>
            <dt>{item.label}</dt>
            <dd>{item.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  ),
  Quotes: ({ props }) => (
    <section className="section section-quotes">
      <Heading level={2}>{props.heading}</Heading>
      {props.items.map((item, i) => (
        <figure key={i}>
          <blockquote>
            <Markdown source={item.quote} />
          </blockquote>
          <figcaption>
            {[item.name, item.role, item.organisation].filter(Boolean).join(', ')}
          </figcaption>
        </figure>
      ))}
    </section>
  ),
  Citation: ({ props, ctx }) => {
    const fact = props.factId ? ctx.data.facts?.[props.factId] : null
    if (!fact)
      return ctx.editing ? (
        <p className="section-hint">Choose a verified fact that can be cited.</p>
      ) : null
    return (
      <figure className="section section-citation">
        <blockquote>
          <p>{fact.statement}</p>
        </blockquote>
        <figcaption>
          <SourceLine source={fact.source} ctx={ctx} />
        </figcaption>
      </figure>
    )
  },
  Sources: ({ props, ctx }) => {
    const facts = props.items
      .map((item) => (item.factId ? ctx.data.facts?.[item.factId] : null))
      .filter((fact): fact is PublicFact => !!fact)
    if (!facts.length)
      return ctx.editing ? (
        <p className="section-hint">Add verified facts that can be cited.</p>
      ) : null
    return (
      <section className="section section-sources">
        <Heading level={2}>{props.heading}</Heading>
        <ol>
          {facts.map((fact) => (
            <li key={fact.id}>
              <SourceLine source={fact.source} ctx={ctx} />
            </li>
          ))}
        </ol>
      </section>
    )
  },
  Logos: ({ props, ctx }) => (
    <section className="section section-logos">
      <Heading level={2}>{props.heading}</Heading>
      <ul className="grid">
        {pick(ctx.data.clients, props.mode, props.clientIds, 100, undefined, {
          collection: 'clients',
          order: props.order,
        }).map((client) => {
          const logo = client.logo ? ctx.data.media[client.logo] : null
          const mark = logo?.url ? (
            <Image
              src={imageSrc(logo.url)}
              alt={client.name}
              width={logo.width || 240}
              height={logo.height || 120}
              unoptimized={ctx.data.privateMedia}
              style={{ maxWidth: '100%', height: 'auto' }}
            />
          ) : (
            client.name
          )
          return (
            <li key={client.id}>
              {client.website && /^https:\/\//.test(client.website) ? (
                <a href={client.website} rel="noopener">
                  {mark}
                </a>
              ) : (
                mark
              )}
            </li>
          )
        })}
      </ul>
    </section>
  ),
  FAQ: ({ props }) => (
    <section className="section section-faq">
      <Heading level={2}>{props.heading}</Heading>
      {props.items.map((item, i) => (
        <details key={i}>
          <summary>{item.question}</summary>
          <Markdown source={item.answer} level={3} />
        </details>
      ))}
    </section>
  ),
  Services: ({ props, ctx }) => (
    <section className="section section-services">
      <Heading level={2}>{props.heading}</Heading>
      <ul className="grid">
        {pick(ctx.data.services, props.mode, props.serviceIds, props.limit, undefined, {
          collection: 'services',
          order: props.order,
        }).map((s) => (
          <li key={s.id}>
            <h3>
              <Link href={`/services/${s.slug}`}>{s.title}</Link>
            </h3>
            <p>{s.summary}</p>
          </li>
        ))}
      </ul>
    </section>
  ),
  Team: ({ props, ctx }) => (
    <section className="section section-team">
      <Heading level={2}>{props.heading}</Heading>
      <ul className="grid">
        {pick(ctx.data.team, props.mode, props.memberIds, props.limit, undefined, {
          collection: 'team-members',
          order: props.order,
        }).map((p) => (
          <li key={p.id}>
            <MediaImage value={p.portrait} data={ctx.data} sizes="(max-width: 768px) 50vw, 25vw" />
            <h3>{p.name}</h3>
            <p>{p.role}</p>
            {p.bio && <p>{p.bio}</p>}
          </li>
        ))}
      </ul>
    </section>
  ),
  Contact: ({ props, ctx }) => (
    <section className="section section-contact">
      <Heading level={2}>{props.heading}</Heading>
      <Markdown source={props.body} />
      {props.showDetails && (
        <address>
          {ctx.data.contact.email && (
            <p>
              <a href={`mailto:${ctx.data.contact.email}`}>{ctx.data.contact.email}</a>
            </p>
          )}
          {ctx.data.contact.phone && (
            <p>
              <a href={`tel:${ctx.data.contact.phone.replace(/[^+\d]/g, '')}`}>
                {ctx.data.contact.phone}
              </a>
            </p>
          )}
          {ctx.data.contact.address && (
            <p style={{ whiteSpace: 'pre-line' }}>{ctx.data.contact.address}</p>
          )}
        </address>
      )}
      {props.form && (
        <SiteForm
          form={{
            ...contactFormFor((key) => say(ctx.data, key)),
            ...(props.submitLabel && { submitLabel: props.submitLabel }),
            ...(props.successMessage && { successMessage: props.successMessage }),
          }}
          disabled={ctx.editing}
          pagePath={ctx.pagePath}
          locale={ctx.data.locale}
          turnstileSiteKey={ctx.data.turnstileSiteKey}
          nonce={ctx.data.nonce}
        />
      )}
    </section>
  ),
  Steps: ({ props }) => (
    <section className="section section-steps">
      <Heading level={2}>{props.heading}</Heading>
      {props.intro && <Markdown source={props.intro} />}
      <ol className="steps">
        {props.items.map((item, i) => (
          <li key={i}>
            <Heading level={3}>{item.title}</Heading>
            <Markdown source={item.body} level={3} />
          </li>
        ))}
      </ol>
    </section>
  ),
  KeyAnswer: ({ props }) => (
    <section className="section section-key-answer">
      <Heading level={2}>{props.question}</Heading>
      <p className="key-answer">{props.answer}</p>
      {props.points.some((p) => p.text.trim()) && (
        <ul>
          {props.points
            .filter((p) => p.text.trim())
            .map((p, i) => (
              <li key={i}>{p.text}</li>
            ))}
        </ul>
      )}
    </section>
  ),
  Summary: ({ props }) => (
    <section className="section section-summary">
      <Heading level={2}>{props.heading}</Heading>
      <ul>
        {props.points
          .filter((p) => p.text.trim())
          .map((p, i) => (
            <li key={i}>{p.text}</li>
          ))}
      </ul>
    </section>
  ),
  Comparison: ({ props }) => {
    const label = props.caption || props.heading
    return (
      <section className="section section-comparison">
        <Heading level={2}>{props.heading}</Heading>
        {props.intro && <Markdown source={props.intro} />}
        {/* A wide table scrolls on its own on small screens; keyboard users can scroll it too. */}
        <div
          className="table-scroll"
          {...(label ? { role: 'region', 'aria-label': label, tabIndex: 0 } : {})}
        >
          <table>
            {props.caption && <caption>{props.caption}</caption>}
            <thead>
              <tr>
                <td />
                {props.columns.map((column, i) => (
                  <th key={i} scope="col">
                    {column.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {props.rows.map((row, r) => (
                <tr key={r}>
                  <th scope="row">{row.label}</th>
                  {props.columns.map((_, c) => (
                    <td key={c}>{row.cells[c]?.value ?? ''}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    )
  },
  Pricing: ({ props }) => (
    <section className="section section-pricing">
      <Heading level={2}>{props.heading}</Heading>
      {props.intro && <Markdown source={props.intro} />}
      <ul className="grid plans">
        {props.plans.map((plan, i) => (
          <li key={i} className={plan.highlighted ? 'plan highlighted' : 'plan'}>
            <Heading level={3}>{plan.name}</Heading>
            <p className="price">
              <strong>{plan.price}</strong> {plan.period && <span>{plan.period}</span>}
            </p>
            {plan.description && <Markdown source={plan.description} level={3} />}
            {plan.features.trim() && (
              <ul className="features">
                {plan.features
                  .split(/\r?\n/)
                  .filter((f) => f.trim())
                  .map((f, j) => (
                    <li key={j}>{f.replace(/^[-*]\s*/, '')}</li>
                  ))}
              </ul>
            )}
            <Action link={plan.link} primary={plan.highlighted} />
          </li>
        ))}
      </ul>
      {props.note && <Markdown source={props.note} />}
    </section>
  ),
  Posts: ({ props, ctx }) => {
    const posts = pick(
      ctx.data.posts,
      props.mode,
      props.postIds,
      props.limit,
      props.mode === 'featured'
        ? (p) => Boolean(p.featured)
        : props.mode === 'category'
          ? (p) => Boolean(props.categoryId && p.categories?.includes(props.categoryId))
          : undefined,
      { collection: 'posts', order: props.order },
    )
    return (
      <section className="section section-posts">
        <Heading level={2}>{props.heading}</Heading>
        <ul className="grid">
          {posts.map((post) => (
            <li key={post.id}>
              <MediaImage
                value={post.image}
                data={ctx.data}
                sizes="(max-width: 768px) 100vw, 33vw"
              />
              <h3>
                <Link href={`/blog/${post.slug}`}>{post.title}</Link>
              </h3>
              {post.date && (
                <p className="meta">
                  <time dateTime={post.date}>
                    {ctx.formatDate ? ctx.formatDate(post.date) : post.date.slice(0, 10)}
                  </time>
                </p>
              )}
              {post.summary && <p>{post.summary}</p>}
            </li>
          ))}
        </ul>
        {!posts.length && <p>{say(ctx.data, 'noPosts')}</p>}
      </section>
    )
  },
  Form: ({ props, ctx }) => {
    const form = props.formId ? ctx.data.forms[props.formId] : null
    return (
      <section className="section section-form">
        <Heading level={2}>{props.heading}</Heading>
        {props.body && <Markdown source={props.body} />}
        {form ? (
          <SiteForm
            form={form}
            disabled={ctx.editing}
            pagePath={ctx.pagePath}
            locale={ctx.data.locale}
            turnstileSiteKey={ctx.data.turnstileSiteKey}
            nonce={ctx.data.nonce}
          />
        ) : (
          ctx.editing && <p>Choose a form, or create one under Enquiries → Forms.</p>
        )}
      </section>
    )
  },
  Embed: ({ props, ctx }) =>
    props.url ? (
      <figure className={`section section-embed aspect-${props.aspect.replace(':', '-')}`}>
        <iframe
          src={props.url}
          title={props.title || say(ctx.data, 'embeddedContent')}
          loading="lazy"
          referrerPolicy="strict-origin-when-cross-origin"
          sandbox="allow-scripts allow-same-origin allow-popups allow-forms allow-presentation"
          allow="fullscreen; clipboard-write; encrypted-media"
        />
        {props.caption && <figcaption>{props.caption}</figcaption>}
      </figure>
    ) : null,
  GlobalBlock: ({ props, ctx }) => {
    const sections = props.blockId ? ctx.data.blocks[props.blockId] : null
    if (!sections) return ctx.editing ? <p>Choose a reusable block.</p> : null
    return (
      <>
        {sections.map((child, index) => (
          <SectionView
            key={child.props.id}
            section={child}
            ctx={{ ...ctx, headingLevel: 2, aboveFold: ctx.aboveFold && index === 0 }}
          />
        ))}
      </>
    )
  },
  Columns: ({ props, ctx }) => {
    const count = props.layout === '1-1-1' ? 3 : 2
    return (
      <div className={`section section-columns layout-${props.layout} align-${props.align}`}>
        {columnSlots.slice(0, count).map((name) => (
          <div className="column" key={name}>
            {ctx.slot?.(name)}
          </div>
        ))}
      </div>
    )
  },
}

type Render = (args: { props: unknown; ctx: SectionContext }) => ReactNode
// The site's own sections render with what their loader returned.
const siteRenderers: Record<string, Render> = Object.fromEntries(
  siteSections.map((definition) => [
    definition.type,
    ({ props, ctx }: { props: unknown; ctx: SectionContext }) =>
      definition.render({
        props: props as never,
        data: ctx.data.site?.[definition.type] as never,
        ctx,
      }),
  ]),
)
// The renderer for a section type: Design OS's, or the site's own.
export function rendererFor(type: string): Render | null {
  return (
    (Object.hasOwn(sectionRenderers, type)
      ? (sectionRenderers[type as keyof typeof sectionRenderers] as Render)
      : siteRenderers[type]) ?? null
  )
}
// A public source as readers expect it: the work, then who published it and when.
function SourceLine({ source, ctx }: { source: PublicSource; ctx: SectionContext }) {
  const date = source.date ? (ctx.formatDate?.(source.date) ?? source.date) : null
  return (
    <>
      <cite>
        {source.url ? (
          <a href={source.url} rel="external noopener">
            {source.title}
          </a>
        ) : (
          source.title
        )}
      </cite>
      {[source.publisher, date]
        .filter(Boolean)
        .map((part) => `, ${part}`)
        .join('')}
    </>
  )
}
export function SectionView({ section, ctx }: { section: AnySection; ctx: SectionContext }) {
  const render = rendererFor(section.type)
  if (!render) return null
  recordCoverage('section', section.type)
  // Outside its schedule a section isn't shown, wherever it sits (in a container or a block).
  if (!ctx.editing && !shownAt(section, ctx.now ?? renderTime())) return null
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { id, motion, anchor, appearance, schedule, ...props } =
    section.props as typeof section.props & { appearance?: Appearance; schedule?: Schedule }
  const slots = slotsOf(section.type).length ? (section.props as Record<string, unknown>) : null
  // A default anchor is for this section only, not those inside it.
  const inside = { ...ctx, anchor: undefined }
  const inner = render({
    props,
    ctx: slots
      ? {
          ...inside,
          headingLevel: 2,
          slot: (name) =>
            ((slots[name] || []) as AnySection[]).map((child) => (
              <SectionView
                key={child.props.id}
                section={child}
                ctx={{ ...inside, headingLevel: 2, aboveFold: false }}
              />
            )),
        }
      : inside,
  })
  // The opening section is on screen as the page appears, so it never animates in.
  return (
    <MotionWrap
      motion={ctx.aboveFold ? undefined : motion}
      anchor={anchor || ctx.anchor}
      appearance={appearance}
      schedule={schedule}
      editing={ctx.editing}
    >
      {inner}
    </MotionWrap>
  )
}
// Entrance animations are code-defined presets; see src/styles/proof.css and MotionObserver in
// src/components/site/SiteChrome.tsx. A section's anchor name becomes the wrapper's id, so
// `#name` links scroll to it.
// Its appearance (tone, spacing, screens) becomes classes styled in CSS (src/lib/appearance.ts).
// In the composer a section shown only on some screens stays visible, marked, so it can be edited.
// In the composer a scheduled section is shown with a note saying when visitors see it.
export function MotionWrap({
  motion,
  anchor,
  appearance: chosen,
  schedule,
  editing,
  children,
}: {
  motion?: string
  anchor?: string
  appearance?: Appearance
  schedule?: Schedule
  editing?: boolean
  children: ReactNode
}) {
  const animated = Boolean(motion && motion !== 'none')
  const looks = appearanceClasses(chosen, appearance).map((c) =>
    editing && c.startsWith('show-') ? `editing-${c}` : c,
  )
  const scheduled = editing && isScheduled(schedule)
  if (scheduled) looks.push('editing-scheduled')
  if (!animated && !anchor && !looks.length) return <>{children}</>
  return (
    <div
      className={[animated && 'motion', 'section-anchor', ...looks].filter(Boolean).join(' ')}
      data-motion={animated ? motion : undefined}
      id={anchor || undefined}
    >
      {scheduled && (
        <p className="editing-schedule-note">{describeSchedule(schedule, renderTime())}</p>
      )}
      {children}
    </div>
  )
}
