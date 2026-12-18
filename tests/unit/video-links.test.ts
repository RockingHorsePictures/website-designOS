import { describe, expect, it } from 'vitest'
import { parseVideo } from '../../src/lib/urls'

describe('pasted video addresses', () => {
  it('finds the YouTube or Vimeo ID in the usual address forms', () => {
    const yt = { provider: 'youtube', id: 'dQw4w9WgXcQ' }
    for (const url of [
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      'https://youtube.com/watch?v=dQw4w9WgXcQ&t=42s',
      'https://m.youtube.com/watch?v=dQw4w9WgXcQ',
      'https://youtu.be/dQw4w9WgXcQ?si=abc',
      'https://www.youtube.com/embed/dQw4w9WgXcQ',
      'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
      'https://www.youtube.com/shorts/dQw4w9WgXcQ',
      ' https://youtu.be/dQw4w9WgXcQ ',
    ])
      expect(parseVideo(url), url).toEqual(yt)
    const vimeo = { provider: 'vimeo', id: '76979871' }
    for (const url of [
      'https://vimeo.com/76979871',
      'https://player.vimeo.com/video/76979871?h=abc',
      'https://vimeo.com/channels/staffpicks/76979871',
    ])
      expect(parseVideo(url), url).toEqual(vimeo)
  })
  it('leaves IDs and other addresses alone', () => {
    for (const value of [
      'dQw4w9WgXcQ',
      '76979871',
      '',
      'https://example.com/watch?v=dQw4w9WgXcQ',
      'javascript:alert(1)',
      'https://www.youtube.com/watch?v=<script>',
    ])
      expect(parseVideo(value), value).toBeNull()
  })
})
