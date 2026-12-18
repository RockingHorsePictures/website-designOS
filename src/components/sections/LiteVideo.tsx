'use client'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useText } from '@/components/site/InterfaceText'

// A video that loads its player only when someone plays it. Until then it is a link to the video
// on YouTube or Vimeo, showing the poster chosen in the composer (or a plain panel); nothing is
// fetched from the video service. Without JavaScript the link opens the video there.
export function LiteVideo({
  provider,
  videoId,
  title,
  poster,
  editing,
}: {
  provider: 'youtube' | 'vimeo'
  videoId: string
  title: string
  poster: ReactNode
  editing?: boolean
}) {
  const [playing, setPlaying] = useState(false)
  const t = useText()
  const frame = useRef<HTMLIFrameElement>(null)
  // The player takes focus, so keyboard users can control it straight away.
  useEffect(() => {
    if (playing) frame.current?.focus()
  }, [playing])
  const id = encodeURIComponent(videoId)
  if (playing)
    return (
      <iframe
        ref={frame}
        className="dos-video-player"
        title={title}
        src={
          provider === 'youtube'
            ? `https://www.youtube-nocookie.com/embed/${id}?autoplay=1`
            : `https://player.vimeo.com/video/${id}?dnt=1&autoplay=1`
        }
        allow="autoplay; fullscreen; picture-in-picture"
        allowFullScreen
      />
    )
  return (
    <a
      className={poster ? 'dos-video' : 'dos-video dos-video-plain'}
      href={
        provider === 'youtube' ? `https://www.youtube.com/watch?v=${id}` : `https://vimeo.com/${id}`
      }
      aria-label={t('playVideo', { title })}
      onClick={(event) => {
        event.preventDefault()
        // In the composer a click selects the section instead.
        if (!editing) setPlaying(true)
      }}
    >
      {poster || <span className="dos-video-title">{title}</span>}
      <span className="dos-video-play" aria-hidden="true" />
    </a>
  )
}
