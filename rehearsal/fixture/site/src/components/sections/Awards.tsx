import type { SectionProps } from '@/editor/registry/schema'

// Upgrade rehearsal fixture: a bespoke section that references records of the site's own
// collection by ID (`awardIds`, named as docs/SECTIONS.md asks).
export function Awards({ heading, awardIds }: SectionProps<'Awards'>) {
  return (
    <section className="section" data-rehearsal="awards">
      {heading ? <h2>{heading}</h2> : null}
      {awardIds.length ? (
        <ul>
          {awardIds.map((id) => (
            <li key={id} data-award={id}>
              Award {id}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  )
}
