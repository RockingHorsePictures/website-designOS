import { siteOrigin } from '../urls'

// IndexNow (https://www.indexnow.org/documentation): search engines confirm a key by fetching
// it from the site. A key file authorises only addresses in its own folder and below, so it is
// served at the root, as /<key>.txt (src/proxy.ts), never under /api, which robots.txt also
// blocks. Keys are 8 to 128 letters, digits and dashes; any other value is ignored.
export function indexNowKey(value = process.env.INDEXNOW_KEY) {
  return value && /^[A-Za-z0-9-]{8,128}$/.test(value) ? value : null
}
export const indexNowKeyPath = (key: string) => `/${key}.txt`

export async function notifyIndexNow(paths: string[], logger: { warn: (message: string) => void }) {
  if (process.env.SITE_ENV !== 'production' || !process.env.INDEXNOW_KEY) return
  const key = indexNowKey()
  if (!key) {
    logger.warn('INDEXNOW_KEY must be 8 to 128 letters, digits or dashes; IndexNow skipped.')
    return
  }
  const origin = siteOrigin()
  try {
    const result = await fetch('https://api.indexnow.org/indexnow', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(4000),
      body: JSON.stringify({
        host: new URL(origin).host,
        key,
        keyLocation: `${origin}${indexNowKeyPath(key)}`,
        urlList: paths.map((path) => new URL(path, origin).href),
      }),
    })
    if (!result.ok)
      logger.warn(`IndexNow returned ${result.status}; publishing remains successful.`)
  } catch {
    logger.warn('IndexNow unavailable; publishing remains successful.')
  }
}
