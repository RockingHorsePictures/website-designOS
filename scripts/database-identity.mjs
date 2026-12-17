// The preview database check lives with the app (src/lib/database-identity.mjs), which also runs
// it when a preview starts. Build scripts import it from here.
export * from '../src/lib/database-identity.mjs'
