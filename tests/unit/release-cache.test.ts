import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  channelRelease,
  clearReleaseCache,
  findInRelease,
  preparedRelease,
} from '@/lib/release-cache'
import type { SnapshotBody } from '@/lib/releases'

const stored = (id: number) => ({
  id,
  formatVersion: 1,
  snapshot: {
    version: 1,
    locale: 'en',
    collections: {
      pages: [{ id: 1, title: `Home ${id}` }],
      media: [{ id: 7, alt: 'Logo', _objectKey: 'media/abc' }],
      fonts: [],
    },
    globals: { 'site-settings': { companyName: 'Studio' } },
  },
})

function fakePayload(state: { live: number | null; preview?: number | null }) {
  return {
    findGlobal: vi.fn(async () => ({
      liveRelease: state.live,
      previewRelease: state.preview ?? null,
    })),
    findByID: vi.fn(async ({ id }: { id: number }) => stored(id)),
  }
}

describe('release cache', () => {
  beforeEach(() => clearReleaseCache())

  it('reads each release once, and shares one read between concurrent requests', async () => {
    const payload = fakePayload({ live: 5 })
    const [a, b] = await Promise.all([
      channelRelease(payload as never, 'live'),
      channelRelease(payload as never, 'live'),
    ])
    await channelRelease(payload as never, 'live')
    expect(a).toBe(b)
    expect(payload.findByID).toHaveBeenCalledTimes(1)
    // The pointer is read every time, so publishing takes effect on the next request.
    expect(payload.findGlobal).toHaveBeenCalledTimes(3)
  })

  it('follows the pointer to a newly published release', async () => {
    const state = { live: 5 as number | null }
    const payload = fakePayload(state)
    expect((await channelRelease(payload as never, 'live'))?.id).toBe(5)
    state.live = 6
    expect((await channelRelease(payload as never, 'live'))?.id).toBe(6)
    state.live = null
    expect(await channelRelease(payload as never, 'live')).toBeNull()
  })

  it('keeps storage folders away from pages, and nothing can change a shared release', async () => {
    const release = (await preparedRelease(fakePayload({ live: 5 }) as never, 5))!
    expect(release.snapshot.collections.media[0]._objectKey).toBe('media/abc')
    expect(release.public.collections.media[0]._objectKey).toBeUndefined()
    expect(release.public.collections.media[0].alt).toBe('Logo')
    expect(() => {
      ;(release.public.collections.pages[0] as Record<string, unknown>).title = 'Changed'
    }).toThrow(TypeError)
  })

  it('serves the last good release while the database is unavailable', async () => {
    const payload = fakePayload({ live: 5 })
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    await channelRelease(payload as never, 'live')
    payload.findGlobal.mockRejectedValue(new Error('connect ECONNREFUSED'))
    expect((await channelRelease(payload as never, 'live'))?.id).toBe(5)
    expect(error).toHaveBeenCalledTimes(1)
    // With nothing read before, the error stands (an error page, not blank content).
    await expect(channelRelease(payload as never, 'preview')).rejects.toThrow('ECONNREFUSED')
    error.mockRestore()
  })

  it('does not keep a failed read, and keeps only the most recent releases', async () => {
    const payload = fakePayload({ live: 5 })
    payload.findByID.mockRejectedValueOnce(new Error('timeout'))
    await expect(preparedRelease(payload as never, 5)).rejects.toThrow('timeout')
    expect((await preparedRelease(payload as never, 5))?.id).toBe(5)
    for (const id of [6, 7, 8]) await preparedRelease(payload as never, id)
    payload.findByID.mockClear()
    await preparedRelease(payload as never, 5)
    expect(payload.findByID).toHaveBeenCalledTimes(1)
  })

  it('finds records by ID per language body', () => {
    const body = {
      collections: {
        pages: [
          { id: 1, title: 'A' },
          { id: 2, title: 'B' },
        ],
      },
      globals: {},
    } as unknown as SnapshotBody
    expect(findInRelease(body, 'pages', 2)?.title).toBe('B')
    expect(findInRelease(body, 'pages', 3)).toBeUndefined()
    expect(findInRelease(body, 'media', 1)).toBeUndefined()
  })
})
