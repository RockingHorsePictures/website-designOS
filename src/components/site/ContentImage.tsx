import Image from 'next/image'
import type { Media } from '@/payload-types'
import { imageSrc } from '@/lib/urls'
import { focalPosition } from '@/lib/focal'
import { previewUser } from '@/lib/cms'
import { blurProps } from '@/components/sections'

// A server component: in a signed-in workspace view the image may not be released yet, so it
// skips the image optimizer (see SectionData.privateMedia).
// `preload` for the page header's image: it is the largest thing on screen when the page opens.
export async function ContentImage({
  asset,
  preload,
}: {
  asset?: {
    image?: number | Media | null
    altOverride?: string | null
    decorative?: boolean | null
  } | null
  preload?: boolean
}) {
  const media = asset?.image
  if (!media || typeof media !== 'object' || !media.url) return null
  const privateMedia = Boolean(await previewUser())
  return (
    <figure>
      <Image
        src={imageSrc(media.url)}
        alt={asset?.decorative || media.decorative ? '' : asset?.altOverride || media.alt || ''}
        width={media.width || 800}
        height={media.height || 600}
        sizes="(max-width: 768px) 100vw, 800px"
        preload={preload}
        fetchPriority={preload ? 'high' : undefined}
        unoptimized={privateMedia}
        {...blurProps(media)}
        style={{ maxWidth: '100%', height: 'auto', objectPosition: focalPosition(media) }}
      />
      {media.caption && <figcaption>{media.caption}</figcaption>}
    </figure>
  )
}
