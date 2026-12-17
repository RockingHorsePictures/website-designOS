import { afterEach, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  downloadImage,
  isPublicAddress,
  readLocalImage,
  sniffImage,
} from '../../scripts/fetch-image.mjs'

const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex')
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10])
const webp = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBPVP8 ')])
const avif = Buffer.concat([
  Buffer.from([0, 0, 0, 0x1c]),
  Buffer.from('ftypavif'),
  Buffer.alloc(4),
  Buffer.from('mif1miafMA1B'),
])
const heic = Buffer.concat([
  Buffer.from([0, 0, 0, 0x18]),
  Buffer.from('ftypheic'),
  Buffer.alloc(4),
  Buffer.from('mif1heic'),
])
const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')

const dirs: string[] = []
afterEach(() => dirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true })))
const publicDNS = (async () => [{ address: '93.184.215.14', family: 4 }]) as never
function download(
  address: string,
  responses: Record<string, () => Response>,
  options: Record<string, unknown> = {},
) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'designos-fetch-'))
  dirs.push(dir)
  const asked: string[] = []
  const result = downloadImage(address, {
    dir,
    lookup: publicDNS,
    fetchImpl: (async (url: URL) => {
      asked.push(String(url))
      const make = responses[String(url)]
      if (!make) throw new Error('offline')
      return make()
    }) as never,
    ...options,
  })
  return { result, asked, dir }
}

describe('image import from a URL', () => {
  it('recognises images by their bytes', () => {
    expect([png, jpeg, webp, avif].map(sniffImage)).toEqual(['png', 'jpeg', 'webp', 'avif'])
    expect([heic, svg, Buffer.from('GIF89a')].map(sniffImage)).toEqual([
      undefined,
      undefined,
      undefined,
    ])
  })

  it('tells public addresses from private ones', () => {
    for (const address of ['93.184.215.14', '8.8.8.8', '2606:4700::1111'])
      expect(isPublicAddress(address), address).toBe(true)
    for (const address of [
      '127.0.0.1',
      '10.1.2.3',
      '172.20.0.1',
      '192.168.1.1',
      '169.254.169.254',
      '100.64.0.1',
      '0.0.0.0',
      '224.0.0.1',
      '::1',
      '::',
      'fd00::1',
      'fe80::1',
      '::ffff:127.0.0.1',
      'not an address',
    ])
      expect(isPublicAddress(address), address).toBe(false)
  })

  it('saves the image under a clean name with the type its bytes show', async () => {
    const { result } = download('https://cdn.example.com/photos/Team%20photo%20(1).php?w=800', {
      'https://cdn.example.com/photos/Team%20photo%20(1).php?w=800': () =>
        new Response(png, { headers: { 'content-type': 'text/html' } }),
    })
    const image = await result
    expect(image).toMatchObject({
      name: 'Team-photo-1.png',
      mimetype: 'image/png',
      size: png.length,
    })
    expect(readFileSync(image.file)).toEqual(png)
    rmSync(image.folder, { recursive: true })
  })

  it('follows redirects, checking each address', async () => {
    const ok = download('https://example.com/a.jpg', {
      'https://example.com/a.jpg': () =>
        new Response(null, { status: 302, headers: { location: '/b.jpg' } }),
      'https://example.com/b.jpg': () => new Response(jpeg),
    })
    expect((await ok.result).name).toBe('b.jpg')
    expect(ok.asked).toEqual(['https://example.com/a.jpg', 'https://example.com/b.jpg'])
    const sneaky = download('https://example.com/a.jpg', {
      'https://example.com/a.jpg': () =>
        new Response(null, { status: 301, headers: { location: 'http://169.254.169.254/latest' } }),
    })
    await expect(sneaky.result).rejects.toThrow('https://')
  })

  it('refuses private networks, logins, other schemes and non-addresses', async () => {
    const local = (async () => [{ address: '127.0.0.1', family: 4 }]) as never
    await expect(
      download('https://intranet.test/a.png', {}, { lookup: local }).result,
    ).rejects.toThrow('not from this computer or a private network')
    await expect(download('https://10.0.0.5/a.png', {}).result).rejects.toThrow('private network')
    await expect(download('https://[::1]/a.png', {}).result).rejects.toThrow('private network')
    await expect(download('https://user:pw@example.com/a.png', {}).result).rejects.toThrow('login')
    await expect(download('file:///etc/passwd', {}).result).rejects.toThrow('https://')
    await expect(download('a photo of the team', {}).result).rejects.toThrow('not a web address')
  })

  it('refuses what is not a supported image, and what is too large', async () => {
    const page = download('https://example.com/logo.svg', {
      'https://example.com/logo.svg': () =>
        new Response(svg, { headers: { 'content-type': 'image/svg+xml' } }),
    })
    await expect(page.result).rejects.toThrow('SVG and GIF are not accepted')
    expect(existsSync(path.join(page.dir, 'import'))).toBe(false)
    const big = Buffer.concat([png, Buffer.alloc(2048)])
    await expect(
      download(
        'https://example.com/big.png',
        { 'https://example.com/big.png': () => new Response(big) },
        {
          maxBytes: 1024,
        },
      ).result,
    ).rejects.toThrow('over 0 MB')
    await expect(
      download('https://example.com/gone.png', {
        'https://example.com/gone.png': () => new Response('Not found', { status: 404 }),
      }).result,
    ).rejects.toThrow('answered 404')
    await expect(download('https://example.com/offline.png', {}).result).rejects.toThrow(
      'could not be downloaded from example.com',
    )
  })
})

describe('image upload from a file', () => {
  const folder = () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'designos-local-'))
    dirs.push(dir)
    return dir
  }

  it('reads an image inside the folder, typed and named by its bytes', () => {
    const root = folder()
    writeFileSync(path.join(root, 'photo.jpg'), png)
    const image = readLocalImage('photo.jpg', { root })
    expect(image).toMatchObject({ name: 'photo.png', mimetype: 'image/png', size: png.byteLength })
    expect(Buffer.compare(image.data, png)).toBe(0)
  })

  it('refuses files outside the folder, links out of it, folders and missing files', () => {
    const root = folder()
    const outside = folder()
    writeFileSync(path.join(outside, 'secret.png'), png)
    expect(() => readLocalImage(path.join(outside, 'secret.png'), { root })).toThrow(
      /inside this website folder/,
    )
    expect(() => readLocalImage('../x.png', { root })).toThrow(/inside this website folder/)
    expect(() => readLocalImage('missing.png', { root })).toThrow(/inside this website folder/)
    expect(() => readLocalImage('.', { root })).toThrow(/inside this website folder/)
    try {
      symlinkSync(path.join(outside, 'secret.png'), path.join(root, 'link.png'))
    } catch {
      return // Windows without the right to make links.
    }
    expect(() => readLocalImage('link.png', { root })).toThrow(/inside this website folder/)
  })

  it('refuses what is not a supported image, and what is too large', () => {
    const root = folder()
    writeFileSync(path.join(root, 'logo.png'), svg)
    expect(() => readLocalImage('logo.png', { root })).toThrow(/not a JPEG, PNG, WebP or AVIF/)
    writeFileSync(path.join(root, 'big.png'), Buffer.concat([png, Buffer.alloc(100)]))
    expect(() => readLocalImage('big.png', { root, maxBytes: 50, tooLarge: 'Too big.' })).toThrow(
      'Too big.',
    )
  })
})
