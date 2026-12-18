import { afterEach, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { findMissing, removeOldReads, saveIfLarge } from '../../scripts/mcp-results.mjs'

const dirs: string[] = []
const temp = () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'designos-mcp-'))
  dirs.push(dir)
  return dir
}
afterEach(() => dirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true })))

describe('MCP large reads', () => {
  it('returns a small read as it is', () => {
    const text = JSON.stringify({ live: { docs: [{ id: 1 }] } })
    expect(saveIfLarge('live', text, { dir: temp() })).toBe(text)
  })

  it('saves a large read to a file and summarises it', () => {
    const dir = temp()
    const docs = Array.from({ length: 3 }, (_, i) => ({
      id: i + 1,
      title: `Page ${i + 1}`,
      updatedAt: '2026-12-17T00:00:00.000Z',
      body: 'x'.repeat(100),
    }))
    const result = { docs, totalDocs: 250, page: 1, totalPages: 3, hasNextPage: true }
    const summary = JSON.parse(
      saveIfLarge('live', JSON.stringify({ live: result }), { dir, limit: 50 }),
    )
    expect(summary).toMatchObject({ totalDocs: 250, page: 1, totalPages: 3, hasNextPage: true })
    expect(summary.records).toEqual(
      docs.map(({ id, title, updatedAt }) => ({ id, title, updatedAt })),
    )
    expect(summary.file.startsWith(`${dir}/read-`)).toBe(true)
    expect(JSON.parse(readFileSync(summary.file, 'utf8'))).toEqual(result)
  })

  it('summarises one large record', () => {
    const summary = JSON.parse(
      saveIfLarge(
        'local',
        JSON.stringify({ local: { id: 7, name: 'Acme', body: 'x'.repeat(99) } }),
        {
          dir: temp(),
          limit: 10,
        },
      ),
    )
    expect(summary.records).toEqual([{ id: 7, title: 'Acme' }])
    expect(summary.totalDocs).toBeUndefined()
  })

  it('removes saved reads older than a day, and nothing else', () => {
    const dir = temp()
    const old = path.join(dir, 'read-old.json')
    const fresh = path.join(dir, 'read-new.json')
    const other = path.join(dir, 'request-old.json')
    for (const file of [old, fresh, other]) writeFileSync(file, '{}')
    const twoDaysAgo = (Date.now() - 2 * 86_400_000) / 1000
    utimesSync(old, twoDaysAgo, twoDaysAgo)
    utimesSync(other, twoDaysAgo, twoDaysAgo)
    removeOldReads({ dir })
    expect([existsSync(old), existsSync(fresh), existsSync(other)]).toEqual([false, true, true])
    expect(() => removeOldReads({ dir: path.join(dir, 'none') })).not.toThrow()
  })
})

describe('MCP missing records', () => {
  it('lists the ids not found, in pages of 100', async () => {
    const asked: number[][] = []
    const ids = Array.from({ length: 150 }, (_, i) => i + 1)
    const missing = await findMissing(
      { services: ids, media: [5] },
      async (collection: string, chunk: number[]) => {
        if (collection === 'services') asked.push(chunk)
        const gone = collection === 'services' ? 120 : 5
        return chunk.filter((id) => id !== gone).map((id) => ({ id }))
      },
    )
    expect(asked.map((chunk) => chunk.length)).toEqual([100, 50])
    expect(missing).toEqual({ services: [120], media: [5] })
  })

  it('says which collections could not be checked', async () => {
    const missing = await findMissing({ forms: [1, 2] }, async () => {
      throw new Error('No connection.')
    })
    expect(missing).toEqual({ forms: [1, 2], unchecked: ['forms: No connection.'] })
  })
})
