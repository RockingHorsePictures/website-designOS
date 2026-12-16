import { siteSections } from '../site/sections'
import type { SiteLoadContext } from '../editor/registry/define-section'

// Runs the loaders of the site's own sections (src/site/sections): only the types on the page,
// or every one (the composer). A loader that fails is logged and its sections get no data, so
// the rest of the page still shows.
export async function loadSiteSections(
  types: Set<string> | null,
  context: SiteLoadContext,
): Promise<Record<string, unknown>> {
  const out: Record<string, unknown> = {}
  await Promise.all(
    siteSections
      .filter((definition) => definition.load && (!types || types.has(definition.type)))
      .map(async (definition) => {
        try {
          out[definition.type] = await definition.load!(context)
        } catch (error) {
          console.error(
            `[designos] Site section ${definition.type}: its loader failed (${error instanceof Error ? error.message : String(error)}).`,
          )
        }
      }),
  )
  return out
}
