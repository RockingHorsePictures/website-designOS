// One deployment migrates a database at a time. Two builds of the same site (a quick second push,
// a redeploy) would otherwise run the same migrations at once. The lock is held on its own
// connection (unpooled: a session lock needs one) for as long as the migration command runs.
const migrationLock = 742193810

export async function withMigrationLock(
  client,
  task,
  { timeoutMs = 15 * 60_000, pollMs = 3000, log = console.log } = {},
) {
  const started = Date.now()
  let told = false
  for (;;) {
    const { rows } = await client.query('SELECT pg_try_advisory_lock($1) AS ok', [migrationLock])
    if (rows[0].ok) break
    if (Date.now() - started > timeoutMs)
      throw new Error(
        'Another deployment has been applying database migrations for too long. Check it in Vercel, then redeploy.',
      )
    if (!told) log('Another deployment is applying database migrations. Waiting for it to finish…')
    told = true
    await new Promise((resolve) => setTimeout(resolve, pollMs))
  }
  try {
    return await task()
  } finally {
    await client.query('SELECT pg_advisory_unlock($1)', [migrationLock])
  }
}
