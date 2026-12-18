# Sections: the editable page structure

Pages are composed of **sections** that owners add, reorder, edit and remove in the page composer (`/editor/<page id>`) without code. Each section is a typed, validated content contract plus a React renderer.

## Bespoke first

The base library below exists so owners can keep building pages after launch. **It is not a template and should not steer a site's design.** A site's AI build designs what the brief deserves, then registers each distinctive block as its own section (for example `ServiceMatrix`, `ProcessTimeline`, `ShowreelHero`). It restyles or retires base sections as the design requires. The CMS structure stays the same; the look is the site's own.

## Base library

| Type               | Label                 | Purpose                                                                                                                                                                    |
| ------------------ | --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Hero`             | Hero                  | Opening statement, optional image and two actions; layouts stacked/split/background                                                                                        |
| `Intro`            | Introduction          | Heading and short paragraph (from 0.1)                                                                                                                                     |
| `Text`             | Text                  | Formatted text: paragraphs, subheadings, lists, links                                                                                                                      |
| `TextMedia`        | Text and image        | Text beside an image                                                                                                                                                       |
| `Media`            | Image                 | One image with caption                                                                                                                                                     |
| `Gallery`          | Gallery               | Several images                                                                                                                                                             |
| `Video`            | Video                 | Vimeo/YouTube with transcript and VideoObject data; shows its poster and loads the player only when played                                                                 |
| `Features`         | Feature list          | Items in 2–4 columns with optional link/image                                                                                                                              |
| `Stats`            | Figures               | Key figures, each linked to an Approved Fact                                                                                                                               |
| `Quotes`           | Testimonials          | Attributed quotes, each linked to an Approved Fact                                                                                                                         |
| `Citation`         | Citation              | One Approved Fact, quoted with its public source. Shows only a verified fact a person has marked "Can be cited on the website", and adds `citation` markup                 |
| `Sources`          | Sources               | A numbered list of the public sources behind chosen Approved Facts, with the same rule and markup                                                                          |
| `Logos`            | Client logos          | From Client records                                                                                                                                                        |
| `FAQ`              | Questions and answers | Visible Q&A that can publish FAQPage data (it describes the questions; search engines decide whether to show any rich result)                                              |
| `SelectedProjects` | Selected case studies | Case Study records: latest, featured or chosen (from 0.1)                                                                                                                  |
| `Services`         | Services              | Service records: all or chosen                                                                                                                                             |
| `Team`             | Team                  | Team Member records: all or chosen                                                                                                                                         |
| `CallToAction`     | Call to action        | Prompt with one link (from 0.1)                                                                                                                                            |
| `Contact`          | Contact               | Site Settings contact details and an enquiry form (stored under **Enquiries**)                                                                                             |
| `Steps`            | Steps                 | A numbered process                                                                                                                                                         |
| `KeyAnswer`        | Key answer            | A question answered directly in a few sentences, before the detail, with optional key points. With a question, it joins the page's FAQPage data                            |
| `Summary`          | Summary               | The main points in a short list ("In short")                                                                                                                               |
| `Comparison`       | Comparison table      | Options compared in a table with column and row headers and a caption; a wide table scrolls on small screens                                                               |
| `Pricing`          | Pricing               | Plans with price, features and an action each                                                                                                                              |
| `Posts`            | Blog posts            | Posts: latest, featured, by category or chosen                                                                                                                             |
| `Form`             | Form                  | A form built under Enquiries → Forms                                                                                                                                       |
| `Embed`            | Embed                 | Allowlisted embeds: Google Maps, OpenStreetMap, Calendly, Cal.com, Spotify, SoundCloud, Typeform, Google Forms, Airtable, Loom, Figma, CodePen, Vimeo, YouTube (no-cookie) |
| `GlobalBlock`      | Reusable block        | Sections from a Reusable block, edited once                                                                                                                                |
| `Columns`          | Columns               | Two or three columns, each holding other sections (not Columns directly; see "Containers")                                                                                 |

List sections (`SelectedProjects`, `Services`, `Team`, `Logos`, `Posts`) take an optional `order`: `default` (Site Settings → Listing order), `custom`, `newest`, `oldest`, `az` or `za`. Hand-picked records (`mode: 'manual'`) keep the order they were chosen in, and `latest` means newest. Bespoke list sections should use `pick()` (`@/components/sections`) or, for Design OS's own collections, `sortDocs()` from `src/lib/ordering.ts` rather than sorting by hand, so the owner's order choices keep working.

Every section also accepts an optional `motion` preset (`none`, `fade`, `rise`, `zoom`, `slide`, `stagger`, `scroll`; see "Motion" below). Presets are defined in CSS and disabled for reduced-motion users. Only what starts below the screen animates: the page's opening section never does, and sections already on screen when the page appears stay as they are. An optional `appearance` sets its tone, spacing and screens (`{ tone, spacing, show }`, see "Appearance" below). An optional `schedule` (`{ from, until }`, exact ISO moments, either empty) shows the section only within that window. Live leaves it out otherwise, at any depth, and so do search text and structured data. A job refreshes cached Live pages at each start and end (`src/lib/schedule.ts`, `src/lib/schedule-refresh.ts`). Renderers never see `schedule`. A bespoke component that needs "is this showing?" uses `shownAt(section, now)`. An optional `anchor` name (lower-case letters, digits and hyphens, unique on the page) becomes the section's `id`, so `#name` links go straight to it. Without one, the page's first Contact or Form section is named `contact` (so `/#contact` links work), unless another section already uses that name; no other section gets an `id` by default. A section with no heading text renders no heading element.

`npm run sections -- catalog` prints every section's props as JSON schema. That output, not this table, is authoritative, and it includes bespoke sections once they are registered.

A page can hide its default header (title and summary) with the composer's **Page header → Hide** option; the first section must then be an opening section (a Hero, or a site section that declares `opening`; see "Opening a page"), whose heading becomes the page's `h1`.

## The contract

A section is defined in four places that a unit test (`tests/unit/registry.test.ts`) keeps in step:

1. `src/editor/registry/schema.ts`: `sectionSchemas.<Type>` (zod, strict) and `sectionMeta.<Type>` (label, category, description, empty defaults).
2. `src/editor/registry/config.tsx`: composer fields for every prop.
3. `src/components/sections/index.tsx` (or a file it imports): `sectionRenderers.<Type>`, plain React shared by the composer and the public site.
4. Data: sections that reference records read them from `SectionData`, which is resolved from the immutable site release by `src/components/site/Sections.tsx` and from the workspace by the editor page (`src/app/(composer)/editor/[id]/page.tsx`).

Compositions are translatable: each language can have its own sections (untranslated languages fall back to the main one). Columns store nested sections in their `first`, `second` and `third` props, and a site's containers in their declared `slots`; `allSections()` walks them at every depth.

Rules:

- Props carry content and meaningful options only. No raw CSS, colours, pixel sizes or HTML.
- Copy and images are props. Records (case studies, services, people, clients) are referenced by ID, never copied. Name reference props after their collection, `<singular>Id` or `<singular>Ids` (`projectIds`, `serviceIds`, `memberIds`, `clientIds`, `postIds`, `categoryId`, `formId`, or `awardIds` for a bespoke `awards` collection). Content transfer (`npm run content:export` → Import content) then reconnects them to the right records on another site. Other names are reported for checking by hand.
- Links use `linkRef` (validated). Images use `mediaRef` (media ID, per-use alt, decorative, and optionally a per-use `focal` point and a `phoneImage`). Long text uses the Markdown subset: blank line for a paragraph, `## ` subheading, `- ` list, `**bold**`, `*italic*` or `_italic_`, `[label](/path)`. Marks must hug the words they format, so `2 * 3` and `snake_case` stay as written; a backslash keeps a mark literal (`\*`); link addresses may contain balanced brackets and a quoted title. One parser (`parseInline` in `src/lib/markdown.ts`) serves rendering, plain text and link audits. It renders to React only, never raw HTML.
- Figures and testimonials link to Approved Facts. Structured data comes only from visible content.
- Defaults are empty. Validation rejects unknown sections and unknown props, so stored data stays trustworthy.

## Changing sections safely

Pages, page versions and published releases already store section props. Additive, optional props are safe. Use `/designos-new-section` in Claude Code, or follow its checklist in `.claude/skills/designos-new-section/SKILL.md`.

### Changing a section's props

For any other change (renaming, removing or retyping a prop, or changing what one means), version the section in `src/editor/registry/versions.ts` instead of rewriting stored data:

1. Raise the section's `version` (every section starts at 1).
2. Give it `migrate(props, from)`, which returns the current props from props saved at version `from`. It must handle every earlier version, and may throw if it can't (the section is then left as saved).
3. Change the schema, defaults, fields and renderer to the new shape.
4. Test the upcast on real props saved by each earlier version (see `tests/unit/section-versions.test.ts`).

Sections are upcast whenever they are read: the composer, previews, the public site from releases, quality checks, the AI bridge's validation and `npm run check:content`. Nothing is rewritten in the database. A save stores the current shape and stamps the version as `props._v`. Saved sections with no `_v` count as version 1, unless they already fit the current rules. So a change to what a prop means needs a renamed prop: a change with no change of shape can't be told apart.

### When a section can't be shown

A page shows every section that fits its rules. A section that doesn't (an unknown type, an invalid setting, a repeated ID) is left out and reported in the server log as `[designos] pages #<id>: skipped …`; the rest of the page still shows. Open the page in the composer to repair or remove it. Releases work the same way: one in an older format is upcast (`releaseUpcasters` in `src/lib/release-format.ts`), and one that can't be read shows no published content rather than an error. Every release records the Design OS version that made it (`designosVersion`).

## A site's own sections

A site's bespoke sections live in `src/site/sections/`, not in Design OS's registry, so updates never touch them. Each is declared twice, in the same order (a unit test checks they agree):

- **`src/site/sections/schemas.ts`** lists its stored shape with `defineSectionSchema`. This file stays pure, because the CMS configuration and the command-line tools load it.
- **`src/site/sections/index.ts`** adds the composer fields, the renderer and an optional loader with `defineSection`.

**Start one with `npm run section:new -- <Type>`** (options: `--label`, `--category Layout|Text|Media|Records|Proof|Actions`, `--description`, `--island`). It writes `src/site/sections/<Type>/`, then lists the section in both registries, ready for the composer. The folder holds:

- `schema.ts`: the shape, empty defaults and an `example`;
- `index.tsx`: fields and renderer;
- a CSS module;
- a test beside it, run by `npm test`;
- with `--island`, an interactive part (below).

It refuses a name that isn't PascalCase or is already used, and then changes nothing. Replace the starter `heading` and `body` props with the section's own.

```ts
// src/site/sections/Awards/schema.ts
import { defineSectionSchema, idList, short } from '../../../editor/registry/define'
export const awardsSchema = defineSectionSchema({
  type: 'Awards',
  version: 1,
  label: 'Awards',
  category: 'Proof',
  description: 'Awards the company has won.',
  schema: { heading: short, awardIds: idList() },
  defaults: { heading: '', awardIds: [] },
})

// src/site/sections/Awards/index.tsx
import { defineSection } from '../../../editor/registry/define-section'
import { idPicker } from '../../../editor/registry/fields'
import { awardsSchema } from './schema'
type Award = { id: number; name: string }
export const Awards = defineSection({
  ...awardsSchema,
  fields: (data) => ({
    heading: { type: 'text', label: 'Heading' },
    awardIds: idPicker('Awards', ((data.site.Awards as Award[]) || []).map((a) => ({ id: a.id, label: a.name }))),
  }),
  load: async ({ find }) =>
    (await find({ collection: 'awards' })).docs.map((d) => ({ id: Number(d.id), name: String(d.name) })),
  render: ({ props, data }) => <section className="site-awards">…</section>,
})
```

How the pieces fit:

- **Same rules as Design OS's sections.** They are stored, validated, listed for AI tools (`npm run sections -- catalog`), audited and versioned in the same way. `id`, `motion`, `anchor`, `appearance`, `schedule` and `_v` are added for you. Give it a `description` (shown in the add panel) and, optionally, a `thumbnail`: a picture under `/public` (without one, the panel draws a plain outline). Every composer field, nested ones included, needs a human `label` ("Image position", not `mediaPosition`); `tests/unit/field-labels.test.ts` checks this for site sections too. A section's `type` must be PascalCase and unused. Its defaults must fit its schema.
- **Changing a site section's props.** Raise `version` and give `migrate(props, from)`, as for Design OS's sections (above).
- **Props.** `define.ts` re-exports `z` and the prop helpers Design OS uses: `text`, `short`, `href`, `mediaRef`, `linkRef`, `idList`.
  - **References.** Name ID props after their collection, `<singular>Id` or `<singular>Ids` (`awardIds` for `awards`), and store numbers. Content transfer remaps them by that name, and locking a page locks the records it shows through them.
  - **Links are checked by name.** Site health and the content checks find a link that is a `linkRef` (`{ label, href }`) or a prop named `href`, and Markdown links in a prop named `body`, `intro`, `answer`, `description`, `transcript` or `quote`. Under other names (`ctaUrl`, `blurb`) unsafe or broken links go unnoticed, so use these names.
  - **Languages.** A page keeps one composition per language, so section props are translated with the page and need nothing extra. A collection or global of the site's own that sections show marks its translatable fields `localized: true` (AI_SITE_CONTRACT.md, rule 13). `load` receives the page's `locale`.
- **Fields.** `fields(data)` gets the composer's data, including what each site section's loader returned (`data.site.<Type>`). `src/editor/registry/fields.tsx` has Design OS's field helpers (`idPicker`, `selectRecord`, `mediaField`, `link`, `linkDestination`, `body`, `dateField`). Their widgets come through `#field-widgets` (package.json `imports`), which resolves to empty stand-ins in server components: a section's fields sit beside its renderer, and the public site renders it on the server, so the composer's code stays out of visitors' downloads. Import the helpers, never the widget components themselves.
- **Loading data.** `load({ find, findGlobal, locale, editing })` reads records through the `find` it is given:
  - On the public site, `find` reads the release being shown.
  - In the composer, `find` reads the workspace.
  - It runs only when the section is on the page.
  - A loader that fails is logged, and the section renders without data.
- **Rendering.** `render({ props, data, ctx })` runs in the composer (browser) and on the public site. Keep it free of server-only code; anything it needs comes through `load`.
- **Images.** Render a `mediaRef` with `MediaImage` from `@/components/sections` (`<MediaImage value={props.image} data={ctx.data} sizes="…" />`): it applies the description rules (per-use alt, decorative) and the focal point: the one chosen for this use, or else the one set in Media. Add `cover` to fill a box you give a size or `aspect-ratio`; the crop then keeps the focal point in view. When the editor chose an image for phones, `MediaImage` renders a `<picture>` that shows it up to 767px wide (`phoneQuery`), with that image's own focal point. Your design decides the shapes, for example a tall `aspect-ratio` on phones. For an image you render yourself, use `focalPosition(media)` from `@/lib/focal` as its `object-position`.
  - **Fixed shapes.** For images that must share one shape whatever was uploaded (cards, banners, portraits), use `ImageBox` from the same module: `<ImageBox value={props.image} data={ctx.data} ratio="4 / 3" sizes="…" className="card-image" />`. It is a box of that `aspect-ratio` that the image fills, cropped around the focal point.
  - **Loading.** Images load lazily and blur up from a tiny copy stored with each upload. Pass `preload={ctx.aboveFold}` only for the image that is likely the largest thing on screen when the page opens, as Hero does. `ctx.aboveFold` is true only for the page's first section, and only when the page header above it has no image. Preloading more than one image slows the page.
- **Fixed words.** Words a section always shows, whatever the editor typed (a button with no label set, "Transcript", an empty-list message), come from the interface-text dictionary, so they read in the page's language: `say(ctx.data, 'transcript')` from `@/components/sections`. A placeholder fills like this: `say(ctx.data, 'playVideo', { title })`. In a client component, use `useText()` from `@/components/site/InterfaceText`; only the phrases in `clientTextKeys` reach the browser. A new phrase goes in `src/lib/interface-text/english.ts` and in every language file under `translations/` (the unit test fails until it does). Words the editor types belong in props, not here.

- **Example and variants.** `example` holds filled-in sample props: never shown to visitors, but used by the section's test, the contract fixture page and AI tools (`npm run sections -- catalog` lists it). `variants` adds more samples for the fixture page, one per layout or option that looks different. Each must fit the schema. A site section without an `example` fails the fixture test.
- **Opening a page.** A site's own hero-like section can open a page as Design OS's Hero does. Name the props holding its main heading and, optionally, its lead image (a `mediaRef`) and main action (a `linkRef`): `opening: { heading: 'heading', image: 'picture', action: 'primary' }`. When it is the first section and the page header is hidden (Page settings → Page header → Hide), it renders with `ctx.headingLevel` 1, so render its heading at that level. Its image leads the page's structured data and share card, and its action counts as the page's call to action in the page check. Without `opening`, a first section gets an `h2` under the page header.
- **Containers.** A section that holds other sections (tabs, an accordion of panels, a split layout) declares `slots` (see "Containers" below) and renders each with `ctx.slot('<name>')`.
- **Interactive parts (client islands).** A renderer is plain React. For behaviour in the browser, use a `'use client'` component. The public site sends a client component's code only to pages that show it. Code that is large, or only needed further down the page, should wait until the section nears the screen: wrap it in `WhenVisible` from `@/components/sections/WhenVisible` with a `React.lazy` import, as `--island` writes. The server-rendered content shows (and works without JavaScript) until the code has arrived, so nothing shifts. Keep heavy libraries (carousels, 3D, animation) imported only inside the lazy file.

Scripts follow the nonce rule (AI_SITE_CONTRACT.md, rule 17).

## The contract fixture page

`contractFixture()` (`src/editor/registry/fixture.ts`) builds one page holding every registered section with its variants:

- Design OS's sections are listed in that file.
- A site's own come from each definition's `example` and `variants`, so `npm run section:new` puts a new section on it.

Contract tests (`tests/contract/contract.spec.ts`, `npm run test:contract`) open the fixture on Live as a visitor, at 390 and 1440px:

- every section appears, and nothing runs off the side of a phone;
- axe reports no WCAG 2.2 AA violations;
- the keyboard reaches every link and control in reading order, focus is always on screen and visible, and Tab leaves the page at the end;
- with reduced motion, nothing animates, no video plays and every section is fully shown.

The test makes everything the fixture shows (`tests/support/fixture-site.ts`): the image, form, reusable block and fact, and one client, service, project, team member and post, which the fixture's lists show alone. So it passes on any site, whatever its content ([TESTING.md](TESTING.md)).

Visual regression tests (`tests/e2e/visual.spec.ts`) photograph the fixture on Live, and one service, case study, post and team member, at 390, 768 and 1440px. Each photo is compared with the reviewed one in `tests/e2e/visual.spec.ts-snapshots/`.

- **Fixed content:** the test makes its own records with fixed words, and the fixture's lists show only those records. Dates, embedded frames and a post's links to its neighbours are left out of the comparison.
- **Linux only:** fonts and anti-aliasing differ between systems, so the reviewed photos are made on Linux, where CI runs the browser tests, and the test runs only there.
- **On a site:** the reviewed photos show Design OS's own look, so they never reach a site. Until a site has its own, the test is skipped. Once its design is in place, run `npx playwright test tests/e2e/visual.spec.ts --update-snapshots` on Linux (or take the photos from a CI run's evidence), look at them and commit them.
- **After an intended visual change:** CI fails. Its test evidence holds the new photo (`*-actual.png`) beside the old one and the difference. Look at them, then copy the new photo over the reviewed one. A section, variant or template with no reviewed photo yet fails the same way; its new photo is in the evidence's `tests/e2e/visual.spec.ts-snapshots/` folder.
- **On Linux,** `npx playwright test tests/e2e/visual.spec.ts --update-snapshots` rewrites the reviewed photos.

A unit test (`tests/unit/fixture.test.ts`) fails when a registered section is missing, so a section can't ship untested. A site keeps these contract tests even if it deletes the starter's demo tests.

## Containers

A container is a section that holds other sections: Columns, and any site section that declares `slots`. Each slot is a prop holding a list of sections, edited in the composer as a drop zone.

```ts
// src/site/sections/schemas.ts
defineSectionSchema({
  type: 'Tabs',
  version: 1,
  label: 'Tabs',
  category: 'Layout',
  schema: { heading: short },
  defaults: { heading: '' },
  slots: { panels: 'Panels' }, // prop name → composer label
})

// src/site/sections/index.ts: render the slot where the sections belong
render: ({ props, ctx }) => (
  <section className="site-tabs">
    <h2>{props.heading}</h2>
    <div className="site-tabs-panels">{ctx.slot?.('panels')}</div>
  </section>
),
```

The rules:

- **What a slot holds.** Design OS adds each slot as a list of up to 12 sections, empty by default, with any kind of section allowed. Don't put slot names in `schema`. A slot name is camelCase, can't be a prop or a reserved name, and needs a label.
- **Depth.** Containers nest at most three deep (`maxNesting`), for example Tabs › Columns › Introduction. Columns can't sit directly in Columns, because each column would be too narrow; with another container between them, the design decides. A page also has at most 200 sections in all.
- **Where the rules are checked.** Saving checks every level. Pages show what fits and skip the rest. The repair screen names a section nested too deep, which only moving or removing fixes.
- **Everything else works at any depth:** versions and upcasting, repair, locks (locking a container locks everything inside it), activity, quality checks, search text, media references and the AI catalog, which lists each container's `slots`.
- **Headings.** A nested section renders with heading level 2, like any section. A container that gives each panel a heading of its own should account for that.

## Tokens

A design's measurements live in code as CSS custom properties, so sections and site CSS share one scale:

| Group      | Properties                                    | Design OS's defaults                    |
| ---------- | --------------------------------------------- | --------------------------------------- |
| Type scale | `--text-xs` … `--text-4xl`                    | 0.75rem to a fluid `clamp()` up to 4rem |
| Spacing    | `--space-1` … `--space-9`                     | 0.25rem to 6rem                         |
| Radius     | `--radius-none`, `-sm`, `-md`, `-lg`, `-full` | 0 to 9999px                             |
| Shadow     | `--shadow-none`, `-sm`, `-md`, `-lg`          | neutral greys                           |
| Duration   | `--duration-fast`, `-normal`, `-slow`         | 120ms, 240ms, 700ms                     |
| Easing     | `--ease-standard`, `-enter`, `-exit`          | cubic-bezier curves                     |

Change or add steps in `src/site/tokens.ts`; names and values are checked (plain CSS values only):

```ts
export const siteTokens: SiteTokens = {
  scale: {
    text: { '4xl': 'clamp(3rem, 2rem + 5vw, 6rem)', '5xl': 'clamp(4rem, 3rem + 6vw, 8rem)' },
    radius: { md: '0' },
    ease: { enter: 'cubic-bezier(0.16, 1, 0.3, 1)' },
  },
  // The colours Theme → Colours starts from on a new site (editors can change them).
  colors: { light: { accent: '#1d4ed8' }, dark: { canvas: '#0b1020' } },
}
```

Rules:

- **Colours:**
  - stay the eight semantic `--color-*` tokens that editors set in Theme → Colours, checked for contrast;
  - when Theme → Colour modes is "Light and dark", the dark set applies under `prefers-color-scheme: dark`, or when the visitor's switch chooses it (`html[data-color-mode]`);
  - render `ColorModeToggle` from `@/components/site/ColorModeToggle` in a bespoke header when its `darkMode` prop is true;
  - never hard-code a colour that has to change with the mode.
- **Layers:**
  - Design OS's public CSS is in `@layer designos.tokens, designos.base`;
  - `src/site/styles.css` and section CSS modules stay unlayered, so they win over Design OS's styles whatever their specificity;
  - don't put site CSS in a Design OS layer.
- **Motion:** entrance presets use `--duration-slow` and `--ease-enter`, so changing those retimes them.

## Motion

Motion stays in code, follows the motion tokens (`--duration-*`, `--ease-*`) and always respects reduced motion.

- **Entrance presets.** Editors pick one per section (`motion`): Fade, Rise, Zoom and Slide; "One part after another" (`stagger`); and "Rise with scrolling" (`scroll`).
  - `stagger` keeps the section in place and brings its parts in turn. The parts are the children of the section's outer element, or the elements the renderer marks with `data-motion-item` (cards, list items), up to nine steps 90ms apart.
  - `scroll` ties the rise to the section's position on screen with a scroll-driven animation (`animation-timeline: view()`). Browsers without scroll-driven animations get an ordinary rise as it arrives.
- **`useReducedMotion()`** (`@/lib/use-reduced-motion`): in a client component, check it before starting anything CSS can't turn off by itself, such as a timeline, a 3D scene, smooth scrolling or autoplaying video. It answers `true` on the server and during hydration, so nothing moves before the visitor's setting is known.
- **Page transitions.** Set `pageTransition` in `src/site/layout.tsx` to `'fade'` or `'rise'`, or to your own class name, styled in `styles.css`:

  ```css
  ::view-transition-old(.slide-left) {
    animation: var(--duration-fast) var(--ease-exit) both my-slide-out;
  }
  ::view-transition-new(.slide-left) {
    animation: var(--duration-normal) var(--ease-enter) both my-slide-in;
  }
  ```

  The main content changes with a view transition when a visitor follows a link; the header and footer stay put. Browsers without view transitions simply change the page, and reduced motion turns them off. Page transitions are off by default. For an element that should move between pages (a thumbnail that becomes a hero image), wrap both in React's `<ViewTransition name="…">`. See `node_modules/next/dist/docs/app/guides/view-transitions.md`.

- **Animation, 3D and scroll libraries** (GSAP, Motion, Three.js and React Three Fiber, Lenis, Lottie). These stay off the critical path:
  - Import them only in a lazily loaded file: an island's `Interactive.tsx` (`npm run section:new -- <Type> --island`) or a `*.lazy.tsx` file, shown through `WhenVisible`. A lint rule refuses them anywhere else.
  - The server-rendered section is the fallback: complete, readable and the same size. So the page is usable before the library arrives, and nothing shifts when it does.
  - Check `useReducedMotion()` first. When it's true, show the still version and don't load the library at all.
  - Animate only `transform` and `opacity` (and WebGL), never layout properties. Pause work off screen, for example with a timeline's scroll trigger or by stopping a 3D render loop when the section leaves the screen.
  - **Budget:** each lazy chunk under about 80 kB compressed, no change to the page's first-load JavaScript (the Lighthouse budgets in Phase 10 check under 150 kB a page), and no layout shift.

  ```tsx
  // src/site/sections/Showcase/Island.tsx
  'use client'
  import { lazy, type ReactNode } from 'react'
  import { WhenVisible } from '@/components/sections/WhenVisible'
  import { useReducedMotion } from '@/lib/use-reduced-motion'
  const Interactive = lazy(() => import('./Interactive')) // the only file importing gsap
  export function ShowcaseIsland({ children }: { children: ReactNode }) {
    const still = useReducedMotion()
    if (still) return children
    return (
      <WhenVisible fallback={children}>
        <Interactive>{children}</Interactive>
      </WhenVisible>
    )
  }
  ```

## Appearance

Every section has an optional `appearance`:

- `tone`: its background, with the theme's colours remapped inside it;
- `spacing`;
- `show`: `all`, `small` (phones, up to 767px) or `large`.

Editors choose tones and spacing from lists in code:

- Design OS's, in `src/lib/appearance.ts`: tones `default`, `subtle`, `contrast` and `accent`; spacing `default`, `compact` and `spacious`;
- or the site's own, in `src/site/appearance.ts`, which replace them list by list.

```ts
// src/site/appearance.ts
export const siteAppearance: Partial<AppearanceLists> = {
  tones: [
    { value: 'default', label: 'Page background' },
    { value: 'dusk', label: 'Dusk gradient' },
  ],
}
```

Each value becomes a class on the section's wrapper (`.tone-dusk`, `.spacing-compact`, `.show-small`), styled in `src/site/styles.css`.

- **Contrast.** A tone should remap the theme's tokens inside it, as `src/styles/proof.css` does for its own tones, so text, links, buttons and borders keep pairs that Theme → Colours checks.
- **Stored values** only need to be safe names (`^[a-z][a-z0-9-]{0,31}$`). A value later removed from the list leaves saved pages valid and renders as the default.
- **In the composer**, a section limited to some screens stays visible, with a dashed outline.
- **Prop names.** `appearance` is reserved: a site section can't use it as a prop name.

## A site's own collections, globals, layout and styles

- **`src/site/collections.ts` and `globals.ts`** add CMS collections and globals. They get the same protection as Design OS's: field approvals and locks, the audit log and AI-bridge access (custom drag ordering covers Design OS's own collections only). Collections go in the Content group unless they say otherwise.
  - Set `release: true` on anything the public site shows. It is then frozen into each site release, and loaders read it from there.
  - After adding or changing one, run `npm run generate:types` and create a migration (`npx payload migrate:create <name>`).
- **`src/site/layout.tsx`** can replace the header and footer, and add regions before or after every page's main content (`beforeMain`, `afterMain`). Each one receives the site settings, the navigation, the language and the language links. Anything left out uses Design OS's own (`src/components/site/SiteFrame.tsx`).
  - **Menus.** A main-menu item is a plain link, a dropdown of links, or a mega menu of titled columns of links. Any link can have a one-line description and open in a new tab. Design the header with `menuOf(item)` and `linkTarget(link)` from `src/lib/navigation.ts`. These show only the links of the kind of menu chosen; links kept from an earlier choice stay stored but hidden. The default header opens menus as `<details>` disclosures, which work without JavaScript.
  - **Where the visitor is.** The chrome gets `path`, the page's address without a language or Preview prefix. `linkState(url, path)` says whether a link is the page itself (`'page'`: give it `aria-current="page"`) or a page above it (`'section'`). `itemActive(item, path)` says whether a main-menu item, or anything in its dropdown or mega menu, leads here.
  - **Parts to compose.** `SiteFrame.tsx` exports the parts its header and footer are built from: `SiteLogo`, `MainMenu`, `LanguageSwitcher` and `FooterNavigation`, each taking the chrome props. A site's header can arrange those parts in its own markup, or design every piece itself.
  - **Phones.** `ResponsiveMenu` (`@/components/site/ResponsiveMenu`) folds its children behind a button (the translated "Menu", or your own `label`) up to 767px, and shows them on larger screens. It reports `aria-expanded`, closes on Escape (focus returns to the button) and when a link is followed. Wherever scripts run it is folded from the first paint, so the page doesn't shift when they load; without JavaScript everything inside stays visible. Style it with `.responsive-menu`, `__toggle` and `__panel`, or pass your own `className`; `[data-open]` marks it open.
- **`src/site/styles.css`** is loaded after Design OS's styles. Use the theme tokens (`var(--color-*)`) so editors' colour and font choices still apply.

## Where site code lives

A website's own code stays out of Design OS's files, so updates apply without conflicts.

- **`src/site/`** belongs to the site. Updates never change or delete anything there. They only create a registry file a site doesn't have yet, when a newer release adds one.
- **Customisation roots.** `customisationRoots` in `designos-release.json` lists the core places a site may change. Changes there are merged by updates, and a conflict keeps both versions for review. A later release narrows them to `src/site` and `.claude`; [MOVING_TO_SRC_SITE.md](MOVING_TO_SRC_SITE.md) says where each kind of change goes.
- **`designos-overrides.json`** declares any other core file the site has taken over or removed, each with a reason. Updates leave those files as they are, and the update pull request lists upstream changes to them to compare by hand:

  ```json
  {
    "owned": [
      { "path": "src/components/site/SiteChrome.tsx", "reason": "Bespoke header and footer" }
    ],
    "deleted": [{ "path": "tests/e2e/demo.spec.ts", "reason": "Starter demo tests" }]
  }
  ```

  A path ending in `/` covers a folder. A malformed file stops the update before anything changes.

- **Other core files.** An update pull request names any other core file the site changed without declaring it. Move the change into `src/site/` or a customisation root, or declare the file.
- **Migrations.** Site migrations stay in `src/migrations/`, beside Design OS's own. Payload diffs each new migration against the newest schema snapshot in that one folder. Updates rebuild the migration index and carry the release's schema change into the site's newer snapshots, so site migrations never conflict.
- **Product-only files.** Design OS's own status, roadmap and history (`IMPLEMENTATION_STATUS.md`, `site-workspace.json`, `docs/ROADMAP_1.0.md`, `docs/history/`), and its reviewed screenshots (`tests/e2e/visual.spec.ts-snapshots/`), never reach a site through exports or updates. A site keeps its own `IMPLEMENTATION_STATUS.md`.
