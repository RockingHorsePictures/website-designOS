// Makes the key pair for nightly backups (docs/OPERATIONS.md#backups). The public key goes in the
// site's DESIGNOS_BACKUP_PUBLIC_KEY; the private key is written to a file only you can read and is
// never printed. Keep it offline (a password manager or an encrypted drive): without it no backup
// can be restored, and with it every backup can be read.
import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { backupKeyPair } from '../src/lib/backup/crypto'

const file = path.resolve(process.argv[2] || 'designos-backup-private-key.txt')
const keys = backupKeyPair()
try {
  // 'wx' never overwrites: an existing key file is left as it is.
  writeFileSync(file, `${keys.privateKey}\n`, { mode: 0o600, flag: 'wx' })
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
  console.error(`${file} already exists. Choose another file name, or move the old key away first.`)
  process.exit(1)
}
console.log(`Private key written to ${file}. Move it somewhere safe and offline now.`)
console.log('')
console.log('Set this in the site’s hosting (Production) as DESIGNOS_BACKUP_PUBLIC_KEY:')
console.log(keys.publicKey)
