import { describe, expect, it } from 'vitest'
import {
  fitBytes,
  fitUpload,
  megabytes,
  tooLargeMessage,
  uploadLimitNote,
} from '../../src/lib/fit-upload'

// Shrinking itself runs in the browser (tests/e2e/large-uploads.spec.ts); these are the rules
// for files that are sent unchanged.
describe('fitting uploads under the limit', () => {
  it('sends files that already fit, or are not images, unchanged', async () => {
    const small = new File([new Uint8Array(1000)], 'small.jpg', { type: 'image/jpeg' })
    expect(await fitUpload(small)).toBe(small)
    const pdf = new File([new Uint8Array(fitBytes + 1)], 'big.pdf', { type: 'application/pdf' })
    expect(await fitUpload(pdf)).toBe(pdf)
  })
  it('states the limit in megabytes', () => {
    expect(megabytes(14_812_345)).toBe('14.8 MB')
    // Untouched up to 4 MB: the rest of the request must fit under the host's 4.5 MB.
    expect(uploadLimitNote).toContain('Images up to 4 MB upload as they are')
    expect(tooLargeMessage).toContain('4.5 MB')
    expect(uploadLimitNote).toContain('4096px')
  })
})
