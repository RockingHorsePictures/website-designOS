// The parts of fontkit 2 (no bundled types) that src/lib/font-metrics.ts uses.
declare module 'fontkit' {
  export interface Glyph {
    advanceWidth: number
    codePoints: number[]
  }
  export interface Font {
    unitsPerEm: number
    ascent: number
    descent: number
    lineGap: number
    'OS/2'?: { panose?: number[] }
    glyphsForString(text: string): Glyph[]
    hasGlyphForCodePoint(codePoint: number): boolean
  }
  export interface FontCollection {
    fonts: Font[]
  }
  export function create(data: Buffer | Uint8Array): Font | FontCollection
}
