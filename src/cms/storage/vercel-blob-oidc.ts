import { cloudStoragePlugin } from '@payloadcms/plugin-cloud-storage'
import type { Adapter } from '@payloadcms/plugin-cloud-storage/types'
import { getFileKey } from '@payloadcms/plugin-cloud-storage/utilities'
import { BlobNotFoundError, del, head, put } from '@vercel/blob'
import type { Config, Plugin } from 'payload'
import { fileInAnyRelease, publicAssetFilenames, storedFolder } from '../../lib/release-assets'
import { objectKeyRead } from '../fields/storage'
import { blobFileURL, blobStoreBaseURL, objectFolder } from './exists'

// Vercel Blob storage for uploads (public files at <store>.public.blob.vercel-storage.com). It
// authenticates with a BLOB_READ_WRITE_TOKEN or, for stores connected by the Deploy Button, with
// BLOB_STORE_ID and the deployment's OIDC identity.
//
// Files a site release still uses are never deleted: replacing an image keeps its old file for the
// releases that show it (see src/lib/release-assets.ts). Each upload's files sit in a random
// folder (src/cms/fields/storage.ts), so nobody can guess the address of an unreleased file.
const cacheControlMaxAge = 60 * 60 * 24 * 365

export { blobStoreBaseURL }

function adapter(baseURL: string, token?: string): Adapter {
  const auth = token ? { token } : {}
  const key = (filename: string, docPrefix = '', collectionPrefix = '') =>
    getFileKey({ collectionPrefix, docPrefix, filename }).fileKey
  const url = (fileKey: string) => {
    const parts = fileKey.split('/')
    return blobFileURL(baseURL, parts.slice(0, -1).join('/'), parts.at(-1) || '')
  }
  return ({ collection, prefix = '' }) => ({
    name: 'vercel-blob',
    generateURL: ({ filename, prefix: docPrefix = '' }) => url(key(filename, docPrefix, prefix)),
    handleUpload: async ({ data, file }) => {
      await put(key(file.filename, data.prefix, prefix), file.buffer, {
        ...auth,
        access: 'public',
        addRandomSuffix: false,
        allowOverwrite: true,
        cacheControlMaxAge,
        contentType: file.mimeType,
      })
      return data
    },
    handleDelete: async ({ doc, filename, req, storageFilePath }) => {
      if (
        (collection.slug === 'media' || collection.slug === 'fonts') &&
        (await fileInAnyRelease(req.payload, collection.slug, filename))
      )
        return
      // The plugin passes the full location (random folder included).
      await del(url(storageFilePath || key(filename, objectFolder(doc), prefix)), auth)
    },
    // Payload checks read access (released files only, for visitors) before calling this. The
    // folder comes from the stored record or the releases, never from the request.
    staticHandler: async (req, { params: { filename } }) => {
      const folder =
        collection.slug === 'media' || collection.slug === 'fonts'
          ? await storedFolder(req.payload, collection.slug, filename)
          : ''
      const fileURL = url(key(filename, folder, prefix))
      try {
        const meta = await head(fileURL, auth)
        const response = await fetch(`${fileURL}?${meta.uploadedAt.toISOString()}`, {
          headers: { 'Cache-Control': 'no-store' },
        })
        if (!response.ok || !response.body) return new Response(null, { status: 404 })
        // Only Live files may be cached anywhere: Preview-only and unreleased files are private
        // (Preview can be made private or its share links revoked at any time).
        const live =
          (collection.slug === 'media' || collection.slug === 'fonts') &&
          (await publicAssetFilenames(req.payload, collection.slug, false)).has(filename)
        return new Response(response.body, {
          headers: {
            'Cache-Control': live ? `public, max-age=${cacheControlMaxAge}` : 'private, no-store',
            'Content-Type': meta.contentType,
            'Content-Disposition': meta.contentDisposition,
            'Last-Modified': meta.uploadedAt.toUTCString(),
          },
        })
      } catch (error) {
        if (error instanceof BlobNotFoundError) return new Response(null, { status: 404 })
        req.payload.logger.error({ err: error, msg: 'Blob file could not be served' })
        return new Response('Internal Server Error', { status: 500 })
      }
    },
  })
}

export function vercelBlobStorage(
  options: { storeId: string; token?: string },
  collections: string[],
): Plugin {
  const generated = adapter(blobStoreBaseURL(options.storeId), options.token)
  return async (config: Config) =>
    withObjectKeyRead(
      await cloudStoragePlugin({
        collections: Object.fromEntries(collections.map((slug) => [slug, { adapter: generated }])),
      })({
        ...config,
        collections: (config.collections || []).map((collection) =>
          collections.includes(collection.slug)
            ? {
                ...collection,
                upload: {
                  ...(typeof collection.upload === 'object' ? collection.upload : {}),
                  disableLocalStorage: true,
                },
              }
            : collection,
        ),
      }),
    )
}

// The plugin replaces the `_objectKey` field with its own, readable by anyone who may read the
// record. Visitors may read released records, but a record's folder is only for staff: the folder
// of a file it has not released yet must stay unguessable.
function withObjectKeyRead(config: Config): Config {
  return {
    ...config,
    collections: (config.collections || []).map((collection) => ({
      ...collection,
      fields: collection.fields.map((field) =>
        'name' in field && field.name === '_objectKey' && field.type === 'text'
          ? { ...field, access: { ...field.access, read: objectKeyRead } }
          : field,
      ),
    })),
  }
}
