import { llmsIndex } from '@/lib/llms'
import { llmsData, llmsResponse } from '@/lib/llms-data'

export const dynamic = 'force-dynamic'

// llms.txt (https://llmstxt.org): a plain-language map of the public site for AI answer engines,
// in each published language (/fr/llms.txt; src/proxy.ts). Built from the same release as the
// website, so it only lists what visitors can see.
export async function GET() {
  const data = await llmsData()
  if (!data) return new Response('Not found', { status: 404 })
  return llmsResponse(llmsIndex(data.site, data.sections), data.production)
}
