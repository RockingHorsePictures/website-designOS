import { describe, expect, it } from 'vitest'
import { releaseFiles } from '../../src/lib/release-cache'
import type { Snapshot, SnapshotBody } from '../../src/lib/releases'

const image = {
  id: 7,
  filename: 'a b.png',
  _objectKey: 'k'.repeat(32),
  url: 'http://site.test/api/media/file/a%20b.png',
  sizes: {
    card: { filename: 'a b-640x400.png', url: 'http://site.test/api/media/file/a%20b-640x400.png' },
    social: { filename: null, url: null },
  },
}
const body = (media: unknown[]) =>
  ({
    collections: { media, fonts: [{ id: 1, filename: 'f.woff2', _objectKey: null }] },
    globals: {},
  }) as unknown as SnapshotBody
const snapshot = {
  version: 1,
  locale: 'en',
  ...body([image]),
  translations: { fr: body([image]) },
} as unknown as Snapshot

describe('release file addresses', () => {
  it('pin every file to the release, through the site, without the storage folder', () => {
    const out = releaseFiles(snapshot, 12)
    for (const doc of [out.collections.media[0], out.translations!.fr!.collections.media[0]]) {
      expect(doc).not.toHaveProperty('_objectKey')
      expect(doc.url).toBe('/api/release-files/12/media/a%20b.png')
      expect((doc.sizes as Record<string, { url: unknown }>).card.url).toBe(
        '/api/release-files/12/media/a%20b-640x400.png',
      )
      // A size the image has not got stays empty.
      expect((doc.sizes as Record<string, { url: unknown }>).social.url).toBeNull()
    }
    expect(out.collections.fonts[0].url).toBe('/api/release-files/12/fonts/f.woff2')
    // The stored release is left as it was.
    expect(snapshot.collections.media[0]._objectKey).toBe('k'.repeat(32))
  })

  it('address the release’s own folder in Blob for Live images, and fonts through the site', () => {
    const blob = 'https://store.public.blob.vercel-storage.com'
    const out = releaseFiles(snapshot, 12, blob)
    expect(out.collections.media[0].url).toBe(`${blob}/${'k'.repeat(32)}/a%20b.png`)
    expect(out.collections.media[0]).not.toHaveProperty('_objectKey')
    // Fonts from another origin need CORS headers, which Blob does not promise.
    expect(out.collections.fonts[0].url).toBe('/api/release-files/12/fonts/f.woff2')
    // Files stored before random folders have none.
    const old = releaseFiles(
      {
        ...snapshot,
        collections: { ...snapshot.collections, media: [{ id: 9, filename: 'o.png' }] },
      },
      12,
      blob,
    )
    expect(old.collections.media[0].url).toBe(`${blob}/o.png`)
  })
})
