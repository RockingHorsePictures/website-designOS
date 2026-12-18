import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { sanitizePrefix } from '@payloadcms/plugin-cloud-storage/utilities'
import { BlobNotFoundError, head } from '@vercel/blob'
import type { Payload } from 'payload'

type StoredDoc = object & { filename?: unknown; prefix?: unknown; _objectKey?: unknown }

// Where an upload's files live: its prefix (if any) and its random folder (`_objectKey`, see
// src/cms/fields/storage.ts). Files stored before random folders have neither.
export const objectFolder = (doc: StoredDoc) =>
  [doc.prefix, doc._objectKey]
    .map((part) => (typeof part === 'string' ? sanitizePrefix(part) : ''))
    .filter(Boolean)
    .join('/')

export const blobStoreBaseURL = (storeId: string) =>
  `https://${storeId.replace(/^store_/, '').toLowerCase()}.public.blob.vercel-storage.com`

// The site's Vercel Blob store (with a token or OIDC), or null when files are stored locally.
export function blobStore() {
  const token = process.env.BLOB_READ_WRITE_TOKEN
  const storeID = token ? token.split('_')[3] : process.env.BLOB_STORE_ID
  return storeID
    ? { baseURL: blobStoreBaseURL(storeID), auth: token ? { token } : undefined }
    : null
}
export const blobFileURL = (baseURL: string, folder: string, filename: string) =>
  `${baseURL}/${[...folder.split('/').filter(Boolean), filename].map(encodeURIComponent).join('/')}`

const localPath = (payload: Payload, collection: string, folder: string, filename: string) => {
  const upload = payload.collections[collection as 'media']?.config.upload
  const dir = typeof upload === 'object' && upload.staticDir ? upload.staticDir : collection
  // Resolved against the working directory at run time. Never write process.cwd() here: Vercel's
  // file tracing would then copy the whole project into the function (the folder name is config,
  // so tracing cannot expand it). The folder and filename come from stored records; still, never
  // read outside the upload folder.
  const root = path.resolve(dir)
  const file = path.resolve(root, folder, path.basename(filename))
  if (!file.startsWith(root + path.sep)) throw new Error('Invalid file location.')
  return file
}

// Whether an upload's file is really in storage (Vercel Blob with a token or OIDC, or the local
// folder). Used by content imports to confirm each file arrived and to repair missing ones.
export async function storedFileExists(
  payload: Payload,
  collection: string,
  doc: StoredDoc,
): Promise<boolean> {
  const filename = String(doc.filename)
  const store = blobStore()
  if (store) {
    try {
      await head(blobFileURL(store.baseURL, objectFolder(doc), filename), store.auth)
      return true
    } catch (error) {
      if (error instanceof BlobNotFoundError) return false
      throw error
    }
  }
  return existsSync(localPath(payload, collection, objectFolder(doc), filename))
}

// An upload's original file, read straight from storage (not through the public file address,
// which serves released files only).
export async function readStoredFile(
  payload: Payload,
  collection: string,
  doc: StoredDoc,
): Promise<Buffer> {
  return readStoredFileIn(payload, collection, objectFolder(doc), String(doc.filename))
}
// A stored file in a given folder (see objectFolder): an original or one of its sizes.
export async function readStoredFileIn(
  payload: Payload,
  collection: string,
  folder: string,
  filename: string,
): Promise<Buffer> {
  const store = blobStore()
  if (!store) return readFile(localPath(payload, collection, folder, filename))
  const response = await fetch(blobFileURL(store.baseURL, folder, filename), {
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
  })
  if (!response.ok) throw new Error(`The file “${filename}” is not in storage.`)
  return Buffer.from(await response.arrayBuffer())
}
