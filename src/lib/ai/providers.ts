export type Evidence = {
  id: number
  statement: string
  sourceNote: string
  sourceURL?: string
  verifiedAt?: string
}
export type Recommendation = {
  issue: string
  urls: string[]
  reason: string
  evidenceIDs: number[]
  suggestedAction: string
  objective: string
  confidence: 'low' | 'medium' | 'high'
  priority: 'high' | 'medium' | 'low'
  status: 'open' | 'accepted' | 'dismissed' | 'completed'
}
export type AltTextInput = {
  image: { base64: string; mimeType: string }
  context: string
  approvedFacts: Evidence[]
}
// What a call used: the model that answered, its cost in millionths of a dollar, and tokens.
export type AIUsage = { model: string; cost: number; tokens: number }
export type AltTextResult = {
  text: string
  needsReview: boolean
  reason?: string
  usage?: AIUsage
}
// A failed call. `charged` says whether it may still have been billed; `usage`, when known.
export class AIProviderError extends Error {
  constructor(
    message: string,
    readonly charged: boolean,
    readonly usage?: AIUsage,
  ) {
    super(message)
  }
}
// One request for suggestions (src/lib/ai/suggest.ts): the instructions for this kind, the record
// and its context as text, and the JSON schema the answer must follow.
export type SuggestRequest = {
  kind: string
  instructions: string
  context: string
  schema: Record<string, unknown>
  maxOutput: number
  effort: 'low' | 'medium'
}
// `data` is the answer as parsed JSON (checked by the caller); `refused` when the AI declined.
export type SuggestResult = { data: unknown; refused?: boolean; usage?: AIUsage }
export interface AIProvider {
  // The most one image description can cost (millionths of a dollar); 0 when the provider
  // doesn't report spend, so only the call limit applies.
  readonly altTextCost?: number
  // The most one request for suggestions can cost, for its size (millionths of a dollar).
  suggestCost?(request: Pick<SuggestRequest, 'instructions' | 'context' | 'maxOutput'>): number
  suggestAltText(input: AltTextInput): Promise<AltTextResult>
  // Suggestions for a record; absent when the provider has none (AI off).
  suggest?(request: SuggestRequest): Promise<SuggestResult>
  recommend(input: {
    title: string
    content: string
    strategy: string
    approvedFacts: Evidence[]
  }): Promise<Recommendation[]>
}
export interface SearchPerformanceProvider {
  fetchPages(range: {
    from: string
    to: string
  }): Promise<{ url: string; clicks: number; impressions: number; position: number }[]>
}
export interface CrawlProvider {
  inventory(url: string): Promise<{ url: string; title: string; status: number; links: string[] }[]>
}
export interface TopicResearchProvider {
  research(topics: string[]): Promise<{ topic: string; evidenceURL: string; note: string }[]>
}
export interface WebResearchProvider {
  search(query: string): Promise<{ title: string; url: string; excerpt: string }[]>
}
export interface PagePerformanceProvider {
  measure(url: string): Promise<{ url: string; lcpMs: number; cls: number; inpMs?: number }>
}

// Runtime AI suggestions are a replaceable integration; this interface cannot publish content.
export class DisabledAIProvider implements AIProvider {
  async suggestAltText(): Promise<AltTextResult> {
    return {
      text: '',
      needsReview: true,
      reason: 'Automatic descriptions are not configured. Add an image description manually.',
    }
  }
  async recommend(): Promise<Recommendation[]> {
    return []
  }
}
