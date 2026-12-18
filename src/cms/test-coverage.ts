import type { CollectionConfig, Config, GlobalConfig } from 'payload'
import { coverageFile, recordCoverage } from '../lib/test-coverage'

// While tests record their coverage (src/lib/test-coverage.ts), every collection and global
// notes each operation run on it: through the REST API, the admin, the AI bridge or the local
// API alike. Otherwise the config is unchanged.
export const testCoverage = (config: Config): Config =>
  coverageFile()
    ? {
        ...config,
        collections: (config.collections || []).map(recordCollection),
        globals: (config.globals || []).map(recordGlobal),
      }
    : config

function recordCollection(collection: CollectionConfig): CollectionConfig {
  return {
    ...collection,
    hooks: {
      ...collection.hooks,
      afterOperation: [
        ...(collection.hooks?.afterOperation || []),
        ({ operation, result }) => {
          recordCoverage('collection', `${collection.slug}:${operation}`)
          return result
        },
      ],
    },
  }
}

function recordGlobal(global: GlobalConfig): GlobalConfig {
  return {
    ...global,
    hooks: {
      ...global.hooks,
      afterRead: [
        ...(global.hooks?.afterRead || []),
        ({ doc }) => {
          recordCoverage('global', `${global.slug}:read`)
          return doc
        },
      ],
      afterChange: [
        ...(global.hooks?.afterChange || []),
        ({ doc }) => {
          recordCoverage('global', `${global.slug}:update`)
          return doc
        },
      ],
    },
  }
}
