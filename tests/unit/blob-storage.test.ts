import { describe, it, expect, vi, beforeEach } from 'vitest'

const del = vi.fn()
vi.mock('@vercel/blob', () => ({
  del: (...args: unknown[]) => del(...args),
  put: vi.fn(),
  head: vi.fn(),
  BlobNotFoundError: class extends Error {},
}))
const released = new Set(['kept.png', 'kept-400x300.png'])
vi.mock('../../src/lib/release-assets', () => ({
  fileInAnyRelease: async (_payload: unknown, _collection: string, filename: string) =>
    released.has(filename),
}))

describe('Vercel Blob storage', () => {
  beforeEach(() => del.mockReset())

  it('never deletes a file a site release uses, and deletes everything else', async () => {
    const { vercelBlobStorage, blobStoreBaseURL } =
      await import('../../src/cms/storage/vercel-blob-oidc')
    expect(blobStoreBaseURL('store_AbC123')).toBe('https://abc123.public.blob.vercel-storage.com')
    const config = await vercelBlobStorage({ storeId: 'store_abc', token: 'secret' }, ['media'])({
      collections: [{ slug: 'media', upload: true, fields: [] }],
    } as never)
    const media = config.collections!.find((c) => c.slug === 'media')!
    const afterDelete = media.hooks!.afterDelete!
    const req = { payload: {}, context: {} }
    const doc = {
      filename: 'kept.png',
      sizes: { card: { filename: 'kept-400x300.png' }, thumb: { filename: 'gone-100x100.png' } },
    }
    for (const hook of afterDelete) await hook({ doc, req, collection: media } as never)
    expect(del).toHaveBeenCalledTimes(1)
    expect(del.mock.calls[0][0]).toBe('https://abc.public.blob.vercel-storage.com/gone-100x100.png')
    expect(del.mock.calls[0][1]).toEqual({ token: 'secret' })
  })

  it('deletes files in their random folder', async () => {
    const { vercelBlobStorage } = await import('../../src/cms/storage/vercel-blob-oidc')
    const config = await vercelBlobStorage({ storeId: 'store_abc', token: 'secret' }, ['media'])({
      collections: [{ slug: 'media', upload: true, fields: [] }],
    } as never)
    const media = config.collections!.find((c) => c.slug === 'media')!
    const req = { payload: {}, context: {} }
    const doc = { filename: 'gone.png', _objectKey: '0123abcd' }
    for (const hook of media.hooks!.afterDelete!)
      await hook({ doc, req, collection: media } as never)
    expect(del.mock.calls[0][0]).toBe(
      'https://abc.public.blob.vercel-storage.com/0123abcd/gone.png',
    )
    // Visitors may read released records, but never their folder.
    const field = media.fields.find((f) => 'name' in f && f.name === '_objectKey') as {
      access?: { read?: (args: object) => unknown }
    }
    expect(field.access?.read?.({ req: { user: null } })).toBe(false)
    expect(field.access?.read?.({ req: { user: { id: 1 } } })).toBe(true)
  })
})

describe('upload folders', () => {
  const run = async (env: Record<string, string | undefined>, args: object) => {
    const saved = { ...process.env }
    Object.assign(process.env, env)
    for (const [k, v] of Object.entries(env)) if (v === undefined) delete process.env[k]
    try {
      const { assignObjectKey } = await import('../../src/cms/fields/storage')
      return (await assignObjectKey(args as never)) as { _objectKey?: string | null }
    } finally {
      process.env = saved
    }
  }
  const blob = { BLOB_READ_WRITE_TOKEN: 'vercel_blob_rw_abc_x', BLOB_STORE_ID: undefined }

  it('gives each new or replaced file a fresh random folder the client cannot choose', async () => {
    const a = await run(blob, { data: { _objectKey: 'mine' }, operation: 'create', req: {} })
    const b = await run(blob, { data: {}, operation: 'create', req: {} })
    expect(a._objectKey).toMatch(/^[0-9a-f]{32}$/)
    expect(b._objectKey).not.toBe(a._objectKey)
    const replaced = await run(blob, {
      data: { _objectKey: 'mine' },
      operation: 'update',
      originalDoc: { _objectKey: 'old' },
      req: { file: { name: 'new.png' } },
    })
    expect(replaced._objectKey).toMatch(/^[0-9a-f]{32}$/)
  })

  it('keeps the folder on edits, and uses none without Blob', async () => {
    const edit = await run(blob, {
      data: { _objectKey: 'elsewhere' },
      operation: 'update',
      originalDoc: { _objectKey: 'old' },
      req: {},
    })
    expect(edit._objectKey).toBe('old')
    const local = { BLOB_READ_WRITE_TOKEN: undefined, BLOB_STORE_ID: undefined }
    expect(
      (await run(local, { data: { _objectKey: 'x' }, operation: 'create', req: {} }))._objectKey,
    ).toBeNull()
  })

  it('builds addresses from the prefix and folder', async () => {
    const { objectFolder, blobFileURL } = await import('../../src/cms/storage/exists')
    expect(objectFolder({})).toBe('')
    expect(objectFolder({ _objectKey: 'k' })).toBe('k')
    expect(objectFolder({ prefix: 'p', _objectKey: 'k' })).toBe('p/k')
    expect(blobFileURL('https://s', 'k', 'a b.png')).toBe('https://s/k/a%20b.png')
    expect(blobFileURL('https://s', '', 'a.png')).toBe('https://s/a.png')
  })
})
