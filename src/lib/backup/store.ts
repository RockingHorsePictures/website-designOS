import { createReadStream, createWriteStream } from 'node:fs'
import { copyFile, mkdir, readdir, rm, stat } from 'node:fs/promises'
import path from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'

// Where backups go (owner decision 2026-12-17): a private Vercel Blob store kept apart from the
// site's own, reached only with DESIGNOS_BACKUP_BLOB_TOKEN. DESIGNOS_BACKUP_DIR (a folder) is for
// local development, tests and restore drills from downloaded copies.

export type StoredFile = { pathname: string; size: number; uploadedAt: Date }

export type BackupStore = {
  kind: 'blob' | 'folder'
  put(pathname: string, body: Readable, contentType?: string): Promise<{ size: number }>
  get(pathname: string): Promise<Readable | null>
  copy(from: string, to: string): Promise<void>
  list(prefix: string): Promise<StoredFile[]>
  remove(pathnames: string[]): Promise<void>
}

export function backupStore(env: Record<string, string | undefined> = process.env) {
  if (env.DESIGNOS_BACKUP_BLOB_TOKEN) return blobStore(env.DESIGNOS_BACKUP_BLOB_TOKEN)
  if (env.DESIGNOS_BACKUP_DIR) return folderStore(env.DESIGNOS_BACKUP_DIR)
  return null
}

const clean = (pathname: string) => {
  const parts = pathname.split('/').filter(Boolean)
  if (!parts.length || parts.some((p) => p === '.' || p === '..' || p.includes('\\')))
    throw new Error(`Invalid backup path: ${pathname}`)
  return parts.join('/')
}

export function folderStore(root: string): BackupStore {
  const full = (pathname: string) => path.join(root, ...clean(pathname).split('/'))
  return {
    kind: 'folder',
    async put(pathname, body) {
      const file = full(pathname)
      await mkdir(path.dirname(file), { recursive: true })
      const part = `${file}.part`
      await pipeline(body, createWriteStream(part, { mode: 0o600 }))
      await copyFile(part, file)
      await rm(part, { force: true })
      return { size: (await stat(file)).size }
    },
    async get(pathname) {
      const file = full(pathname)
      return (await stat(file).catch(() => null)) ? createReadStream(file) : null
    },
    async copy(from, to) {
      await mkdir(path.dirname(full(to)), { recursive: true })
      await copyFile(full(from), full(to))
    },
    async list(prefix) {
      const files: StoredFile[] = []
      const walk = async (dir: string, rel: string) => {
        for (const entry of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
          const name = rel ? `${rel}/${entry.name}` : entry.name
          if (entry.isDirectory()) await walk(path.join(dir, entry.name), name)
          else if (!name.endsWith('.part') && name.startsWith(prefix)) {
            const info = await stat(path.join(dir, entry.name))
            files.push({ pathname: name, size: info.size, uploadedAt: info.mtime })
          }
        }
      }
      await walk(root, '')
      return files.sort((a, b) => a.pathname.localeCompare(b.pathname))
    },
    async remove(pathnames) {
      for (const pathname of pathnames) await rm(full(pathname), { force: true })
    },
  }
}

export function blobStore(token: string): BackupStore {
  const blob = () => import('@vercel/blob')
  return {
    kind: 'blob',
    async put(pathname, body, contentType = 'application/octet-stream') {
      const { put, head } = await blob()
      await put(clean(pathname), body, {
        access: 'private',
        token,
        contentType,
        addRandomSuffix: false,
        allowOverwrite: true,
        multipart: true,
      })
      return { size: (await head(clean(pathname), { token })).size }
    },
    async get(pathname) {
      const { get } = await blob()
      const result = await get(clean(pathname), { access: 'private', token, useCache: false })
      if (!result || result.statusCode !== 200) return null
      return Readable.fromWeb(result.stream as import('node:stream/web').ReadableStream)
    },
    async copy(from, to) {
      const { copy } = await blob()
      await copy(clean(from), clean(to), {
        access: 'private',
        token,
        addRandomSuffix: false,
        allowOverwrite: true,
      })
    },
    async list(prefix) {
      const { list } = await blob()
      const files: StoredFile[] = []
      let cursor: string | undefined
      do {
        const page = await list({ prefix, token, cursor, limit: 1000 })
        for (const b of page.blobs)
          files.push({ pathname: b.pathname, size: b.size, uploadedAt: new Date(b.uploadedAt) })
        cursor = page.hasMore ? page.cursor : undefined
      } while (cursor)
      return files.sort((a, b) => a.pathname.localeCompare(b.pathname))
    },
    async remove(pathnames) {
      const { del } = await blob()
      for (let i = 0; i < pathnames.length; i += 100)
        await del(pathnames.slice(i, i + 100).map(clean), { token })
    },
  }
}
