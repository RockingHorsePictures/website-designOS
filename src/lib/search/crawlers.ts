// User agents grouped by purpose, as robots.txt names them (src/app/robots.ts). Vendors add and
// rename crawlers, so the lists are reviewed for every Design OS release: see crawlerReview.
//
// Answer engines fetch pages to answer a person's question and usually cite/link the source.
// User-triggered fetchers (ChatGPT-User, Claude-User, Perplexity-User, Amzn-User,
// meta-externalfetcher) may not follow robots.txt; they are listed so the policy is stated.
export const answerEngineAgents = [
  'OAI-SearchBot',
  'ChatGPT-User',
  'Claude-SearchBot',
  'Claude-User',
  'PerplexityBot',
  'Perplexity-User',
  'DuckAssistBot',
  'MistralAI-User',
  'MistralAI-Index',
  'Amzn-SearchBot',
  'Amzn-User',
  'meta-webindexer',
  'meta-externalfetcher',
  'YouBot',
]
// Training crawlers collect content for model training and do not send visitors. Google-Extended
// and Applebot-Extended are control tokens only: Googlebot and Applebot still crawl for search.
// Amazonbot improves Amazon's products and may train its models, so it counts as training.
export const trainingAgents = [
  'GPTBot',
  'ClaudeBot',
  'anthropic-ai', // older Anthropic token, no longer documented; kept so old opt-outs still hold
  'Google-Extended',
  'Applebot-Extended',
  'Amazonbot',
  'MistralAI-Training',
  'CCBot',
  'meta-externalagent',
  'Bytespider',
  'cohere-training-data-crawler',
  'AI2Bot',
]
// The last review of the lists above: the Design OS version it was for, when, and against what.
// tests/unit/crawlers.test.ts fails once package.json has a newer version, so every release
// starts by checking the vendors' pages again (docs/OPERATIONS.md, "Preparing a Design OS
// release"), then updating this record.
export const crawlerReview = {
  version: '1.0.1',
  date: '2026-12-20',
  sources: [
    'https://developers.openai.com/api/docs/bots',
    'https://support.claude.com/en/articles/8896518',
    'https://developers.google.com/search/docs/crawling-indexing/google-common-crawlers',
    'https://support.apple.com/en-us/119829',
    'https://developer.amazon.com/amazonbot',
    'https://docs.perplexity.ai/guides/bots',
    'https://developers.facebook.com/docs/sharing/webmasters/web-crawlers',
    'https://docs.mistral.ai/robots',
    'https://duckduckgo.com/duckduckgo-help-pages/results/duckassistbot',
  ],
}
export const privatePaths = ['/admin', '/api', '/editor', '/preview', '/workspace-preview']
