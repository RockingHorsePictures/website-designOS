import { lookup as dnsLookup } from 'node:dns/promises'
import { isIP } from 'node:net'
import {
  closeSync,
  fstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { randomBytes } from 'node:crypto'
import path from 'node:path'

// Image import from a URL, for the AI connection (scripts/ai.mjs and the MCP server). The image is
// downloaded here, on this computer, never by the website's server, and then uploaded like a
// file. Only https addresses on the public internet; only real JPEG, PNG, WebP or AVIF images (by
// their bytes, not what the server claims); at most `maxBytes`.
const types = {
  jpeg: ['image/jpeg', 'jpg'],
  png: ['image/png', 'png'],
  webp: ['image/webp', 'webp'],
  avif: ['image/avif', 'avif'],
}

// The image type from its first bytes, or undefined.
export function sniffImage(bytes) {
  const ascii = (from, to) => Buffer.from(bytes.subarray(from, to)).toString('latin1')
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpeg'
  if (ascii(0, 8) === '\x89PNG\r\n\x1a\n') return 'png'
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'webp'
  if (ascii(4, 8) === 'ftyp') {
    const size = Math.min(
      bytes.length,
      (bytes[0] << 24) | (bytes[1] << 16) | (bytes[2] << 8) | bytes[3],
    )
    for (let at = 8; at + 4 <= size; at += 4)
      if (at !== 12 && ['avif', 'avis'].includes(ascii(at, at + 4))) return 'avif'
  }
  return undefined
}

// Whether an IP address is on the public internet (not this computer, a private network,
// link-local, carrier-grade NAT, multicast or reserved).
export function isPublicAddress(address) {
  const version = isIP(address)
  if (version === 4) {
    const [a, b] = address.split('.').map(Number)
    return !(
      a === 0 ||
      a === 10 ||
      a === 127 ||
      a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0 && Number(address.split('.')[2]) === 0) ||
      (a === 198 && (b === 18 || b === 19))
    )
  }
  if (version === 6) {
    const lower = address.toLowerCase()
    const mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/)
    if (mapped) return isPublicAddress(mapped[1])
    if (lower === '::' || lower === '::1') return false
    return !/^(f[c-d]|fe[89ab]|ff|64:ff9b:)/.test(lower)
  }
  return false
}

const refuse = (message) => Object.assign(new Error(message), { safe: true })

async function checkAddress(url, lookup) {
  if (url.protocol !== 'https:') throw refuse('Import images from an https:// address.')
  if (url.username || url.password) throw refuse('Image addresses cannot contain a login.')
  const host = url.hostname.replace(/^\[|\]$/g, '')
  let addresses
  try {
    addresses = isIP(host) ? [{ address: host }] : await lookup(host, { all: true, verbatim: true })
  } catch {
    throw refuse(`${url.hostname} could not be found. Check the address.`)
  }
  if (!addresses.length || !addresses.every(({ address }) => isPublicAddress(address)))
    throw refuse(
      'Images can only be imported from public websites, not from this computer or a private network.',
    )
}

// An image file inside this website folder, for upload: { data, name, mimetype, size }. The real
// path must be inside the folder (a link cannot point outside it), the file is read once from the
// handle it was checked on, and its type comes from its bytes; the name gets the matching
// extension.
/** @param {unknown} file @param {{ root?: string, maxBytes?: number, tooLarge?: string }} [options] */
export function readLocalImage(
  file,
  { root = process.cwd(), maxBytes = 20 * 1024 * 1024, tooLarge } = {},
) {
  const notHere = () =>
    refuse('Provide a JSON request file whose "file" is an image inside this website folder.')
  let real
  try {
    real = realpathSync(path.resolve(root, String(file || '')))
  } catch {
    throw notHere()
  }
  if (!real.startsWith(realpathSync(root) + path.sep)) throw notHere()
  const fd = openSync(real, 'r')
  let data
  try {
    const info = fstatSync(fd)
    if (!info.isFile()) throw notHere()
    if (info.size > maxBytes)
      throw refuse(
        tooLarge ??
          `The image is over ${Math.round(maxBytes / 1024 / 1024)} MB. Use a smaller version.`,
      )
    data = readFileSync(fd)
  } finally {
    closeSync(fd)
  }
  const type = sniffImage(data)
  if (!type)
    throw refuse(
      'That file is not a JPEG, PNG, WebP or AVIF image (SVG and GIF are not accepted). Export it as PNG or WebP first.',
    )
  const [mimetype, extension] = types[type]
  const base = path.basename(real).replace(/\.[^.]*$/, '') || 'image'
  return { data, name: `${base}.${extension}`, mimetype, size: data.byteLength }
}

// Downloads the image into its own folder under `dir`; returns { file, folder, name, mimetype,
// size }. Remove `folder` when done.
export async function downloadImage(
  address,
  {
    dir = '.designos/tmp',
    maxBytes = 20 * 1024 * 1024,
    timeout = 30_000,
    lookup = dnsLookup,
    fetchImpl = fetch,
  } = {},
) {
  let url
  try {
    url = new URL(String(address))
  } catch {
    throw refuse('That is not a web address. Give the full https:// address of the image.')
  }
  const signal = AbortSignal.timeout(timeout)
  let response
  for (let hop = 0; ; hop++) {
    await checkAddress(url, lookup)
    try {
      response = await fetchImpl(url, {
        redirect: 'manual',
        signal,
        headers: { accept: 'image/avif,image/webp,image/png,image/jpeg;q=0.9' },
      })
    } catch (error) {
      throw refuse(
        error?.name === 'TimeoutError'
          ? `The image took longer than ${Math.round(timeout / 1000)} seconds to download.`
          : `The image could not be downloaded from ${url.hostname}.`,
      )
    }
    if (![301, 302, 303, 307, 308].includes(response.status)) break
    if (hop >= 5) throw refuse('The image address redirects too many times.')
    const next = response.headers.get('location')
    if (!next) throw refuse('The image address redirects nowhere.')
    url = new URL(next, url)
  }
  if (!response.ok)
    throw refuse(`The image could not be downloaded (${url.hostname} answered ${response.status}).`)
  const tooLarge = () =>
    refuse(`The image is over ${Math.round(maxBytes / 1024 / 1024)} MB. Use a smaller version.`)
  if (Number(response.headers.get('content-length')) > maxBytes) throw tooLarge()
  const chunks = []
  let size = 0
  try {
    for await (const chunk of response.body ?? []) {
      size += chunk.byteLength
      if (size > maxBytes) throw tooLarge()
      chunks.push(chunk)
    }
  } catch (error) {
    if (error?.safe) throw error
    throw refuse(`The image could not be downloaded from ${url.hostname}.`)
  }
  const bytes = Buffer.concat(chunks)
  const type = sniffImage(bytes)
  if (!type)
    throw refuse(
      'That address is not a JPEG, PNG, WebP or AVIF image (SVG and GIF are not accepted). Use the address of the image itself, not the page it is on.',
    )
  const [mimetype, extension] = types[type]
  const base =
    path
      .basename(decodeURIComponent(url.pathname))
      .replace(/\.[^.]*$/, '')
      .replace(/[^\w.-]+/g, '-')
      .replace(/^[-.]+|[-.]+$/g, '')
      .slice(0, 80) || 'image'
  const folder = path.join(dir, `import-${randomBytes(6).toString('hex')}`)
  mkdirSync(folder, { recursive: true })
  const file = path.join(folder, `${base}.${extension}`)
  try {
    writeFileSync(file, bytes, { mode: 0o600 })
  } catch (error) {
    rmSync(folder, { recursive: true, force: true })
    throw error
  }
  return {
    file: file.split(path.sep).join('/'),
    folder,
    name: path.basename(file),
    mimetype,
    size: bytes.byteLength,
  }
}
