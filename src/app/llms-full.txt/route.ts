import { llmsFull } from '@/lib/llms'
import { llmsData, llmsResponse } from '@/lib/llms-data'

export const dynamic = 'force-dynamic'

// llms-full.txt: the substance of the site in one file (services, questions and answers, and
// verified facts that can be cited), in each published language (/fr/llms-full.txt).
export async function GET() {
  const data = await llmsData()
  if (!data) return new Response('Not found', { status: 404 })
  return llmsResponse(llmsFull(data.site, data), data.production)
}
