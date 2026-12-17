import { Fragment, type ReactNode } from 'react'
import { SiteLink } from '@/components/site/SiteLink'
import { safeLink } from '@/lib/urls'
import { parseBlocks, parseInline, type InlinePiece } from '@/lib/markdown'

function Pieces({ pieces }: { pieces: InlinePiece[] }): ReactNode {
  return pieces.map((piece, key) => {
    switch (piece.kind) {
      case 'text':
        return <Fragment key={key}>{piece.text}</Fragment>
      case 'break':
        return <br key={key} />
      case 'strong':
        return (
          <strong key={key}>
            <Pieces pieces={piece.children} />
          </strong>
        )
      case 'em':
        return (
          <em key={key}>
            <Pieces pieces={piece.children} />
          </em>
        )
      case 'link':
        // An unsafe address keeps its label as plain text.
        return safeLink(piece.href) ? (
          <SiteLink key={key} href={piece.href}>
            <Pieces pieces={piece.children} />
          </SiteLink>
        ) : (
          <Pieces key={key} pieces={piece.children} />
        )
    }
  })
}
// One line or paragraph of editor text with its inline formatting (parseInline in
// src/lib/markdown.ts).
export function Inline({ text }: { text: string }): ReactNode {
  return <Pieces pieces={parseInline(text)} />
}

// `level` is the heading level of the surrounding section; subheadings nest beneath it.
export function Markdown({ source, level = 2 }: { source: string; level?: number }) {
  const H = `h${Math.min(level + 1, 6)}` as 'h3'
  const H2 = `h${Math.min(level + 2, 6)}` as 'h4'
  return (
    <>
      {parseBlocks(source || '').map((block, i) => (
        <Fragment key={i}>
          {block.kind === 'p' && (
            <p>
              <Inline text={block.text} />
            </p>
          )}
          {block.kind === 'h' && (
            <H>
              <Inline text={block.text} />
            </H>
          )}
          {block.kind === 'h2' && (
            <H2>
              <Inline text={block.text} />
            </H2>
          )}
          {block.kind === 'quote' && (
            <blockquote>
              <Inline text={block.text} />
            </blockquote>
          )}
          {(block.kind === 'ul' || block.kind === 'ol') &&
            (() => {
              const List = block.kind
              return (
                <List>
                  {block.items.map((item, j) => (
                    <li key={j}>
                      <Inline text={item} />
                    </li>
                  ))}
                </List>
              )
            })()}
        </Fragment>
      ))}
    </>
  )
}
