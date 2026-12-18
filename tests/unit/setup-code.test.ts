import { describe, expect, it } from 'vitest'
import { randomBytes } from 'node:crypto'
import { setupCodeStrong } from '../../src/lib/setup-code'

describe('setup code', () => {
  it('needs 16 or more varied characters', () => {
    expect(setupCodeStrong(randomBytes(18).toString('base64url'))).toBe(true)
    expect(setupCodeStrong('correct-horse-battery')).toBe(true)
    expect(setupCodeStrong('short-phrase')).toBe(false)
    expect(setupCodeStrong('aaaaaaaaaaaaaaaaaaaa')).toBe(false)
    expect(setupCodeStrong('abababababababababab')).toBe(false)
    expect(setupCodeStrong('')).toBe(false)
  })
})
